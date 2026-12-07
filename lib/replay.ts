// Deterministic hourly replay engine over real STON.fi V2 pools and real hourly OHLCV/volume candles.
// Computes per-pool Net-vs-Hold (fees + farms + STON/USDt ILP offset - IL - move costs) and runs
// Probably's discounted Gaussian belief + Monte Carlo probability-of-best + 6-check safety gate.

import { beliefMean, beliefStderr, emptyBelief, probBest, updateBelief, type Belief } from "./beliefs";
import {
  curveImpermanentLoss,
  effectiveIlpCapUsd,
  estimateMoveCostUsd,
  hourlyFarmUsd,
  hourlyFeeUsd,
} from "./stonfi-math";
import { describePolicy } from "./rule";
import type {
  CheckResult,
  DecisionRow,
  PeakTuple,
  Policy,
  PoolBreakdown,
  ReplayResult,
  StonSnapshot,
} from "./types";

const WARMUP_HOURS = 72; // 3 days to calibrate initial discounted beliefs; remaining ~12 days evaluated out-of-sample.

type AlignedHour = {
  t: number;
  gramMovePct: number;
  poolHour: Record<
    string,
    {
      open: number;
      close: number;
      volumeUsd: number;
      hourReturnRatio: number;
    }
  >;
};

function alignCandles(snapshot: StonSnapshot): AlignedHour[] {
  // Use USDt/GRAM (flagship pool) timestamps as canonical hourly timeline
  const anchor = snapshot.pools.find((p) => p.id === "usdt-gram") || snapshot.pools[0];
  const byPoolMap = new Map<string, Map<number, [number, number, number, number, number, number]>>();
  for (const p of snapshot.pools) {
    const m = new Map<number, [number, number, number, number, number, number]>();
    for (const c of p.candles) m.set(c[0], c);
    byPoolMap.set(p.id, m);
  }

  const lastPrice = new Map<string, number>();
  for (const p of snapshot.pools) {
    if (p.candles.length > 0) lastPrice.set(p.id, p.candles[0][4]);
  }

  const hours: AlignedHour[] = [];
  for (const c of anchor.candles) {
    const t = c[0];
    const poolHour: AlignedHour["poolHour"] = {};
    for (const p of snapshot.pools) {
      const m = byPoolMap.get(p.id)!;
      const found = m.get(t);
      const prev = lastPrice.get(p.id) || (found ? found[1] : 1);
      if (found) {
        const open = found[1] > 0 ? found[1] : prev;
        const close = found[4] > 0 ? found[4] : open;
        const vol = Math.max(0, found[5] || 0);
        poolHour[p.id] = {
          open,
          close,
          volumeUsd: vol,
          hourReturnRatio: prev > 0 ? close / prev : 1,
        };
        lastPrice.set(p.id, close);
      } else {
        poolHour[p.id] = { open: prev, close: prev, volumeUsd: 0, hourReturnRatio: 1 };
      }
    }
    const g = poolHour[anchor.id];
    const gramMovePct = Math.abs((g.hourReturnRatio - 1) * 100);
    hours.push({ t, gramMovePct, poolHour });
  }
  return hours;
}

export function runReplay(
  snapshot: StonSnapshot,
  policy: Policy,
  understood?: string,
  ignored: string[] = [],
): ReplayResult {
  const hours = alignCandles(snapshot);
  const pools = snapshot.pools;
  const poolById = Object.fromEntries(pools.map((p) => [p.id, p]));
  const capital = policy.capitalUsd;

  const eligibleIds = pools
    .filter(
      (p) =>
        policy.allowedPoolIds.includes(p.id) &&
        policy.allowedCurves.includes(p.curve) &&
        p.tvlUsd >= policy.minTvlUsd,
    )
    .map((p) => p.id);

  // Move costs per pool for this capital size
  const moveCosts: Record<string, number> = Object.fromEntries(
    pools.map((p) => [p.id, estimateMoveCostUsd(p, capital, snapshot.measuredMoveGasUsd)]),
  );

  // Track static buy-and-hold-LP performance from warmup end (t[WARMUP_HOURS]) to end
  const evalStart = Math.min(WARMUP_HOURS, Math.max(0, hours.length - 24));
  const staticStartPrice: Record<string, number> = {};
  const staticFees: Record<string, number> = {};
  const staticFarms: Record<string, number> = {};
  const staticMaxMove: Record<string, number> = {};
  const staticSeries: Record<string, number[]> = {};
  for (const p of pools) {
    staticStartPrice[p.id] = hours[evalStart]?.poolHour[p.id]?.open || 1;
    staticFees[p.id] = 0;
    staticFarms[p.id] = 0;
    staticMaxMove[p.id] = 0;
    staticSeries[p.id] = [];
  }

  // Discounted beliefs updated on every hour (starting from hour 0 through end).
  // Uses local 24h rolling-anchor IL per pool so beliefs never hallucinate "positive IL" rebounds.
  const beliefs: Record<string, Belief> = Object.fromEntries(pools.map((p) => [p.id, emptyBelief()]));
  const priceWindow: Record<string, number[]> = Object.fromEntries(pools.map((p) => [p.id, []]));

  // Agent state during evaluation period
  let currentArm = "out";
  let armEntryPrice = 1;
  let armPrevIlUsd = 0;
  let armIlpUsedUsd = 0;
  let agentCumUsd = 0;
  let moves = 0;
  let hoursOut = 0;
  const moveTimestamps: number[] = [];
  const hoursByArm: Record<string, number> = { out: 0, ...Object.fromEntries(pools.map((p) => [p.id, 0])) };
  const seriesT: number[] = [];
  const seriesAgent: number[] = [];
  const rows: DecisionRow[] = [];

  for (let i = 0; i < hours.length; i++) {
    const h = hours[i];

    // 1. Update beliefs with honest hourly edge: fees + farms + local hourly IL (plus ILP cushion if STON/USDt)
    for (const p of pools) {
      const ph = h.poolHour[p.id];
      const fee = hourlyFeeUsd(ph.volumeUsd, p.lpFeeBps, p.tvlUsd, capital);
      const farm = hourlyFarmUsd(p.farmApy, capital, policy.includeFarms);

      // Measure both 1-hour shock IL and amortized 24h drift IL so sudden crashes & steady trends both penalize beliefs
      const win = priceWindow[p.id];
      win.push(ph.close);
      if (win.length > 24) win.shift();
      const r1h = ph.hourReturnRatio;
      const r24h = win[0] > 0 ? ph.close / win[0] : 1;
      const il1hUsd = capital * curveImpermanentLoss(r1h, p.curve, p.w0);
      const il24hAmortUsd = (capital * curveImpermanentLoss(r24h, p.curve, p.w0)) / Math.max(1, win.length);
      const localIlUsd = Math.min(il1hUsd, il24hAmortUsd);

      const ilpCap = effectiveIlpCapUsd(p.hasIlp, capital).maxUsd;
      const ilpHourlyOffset = Math.min(ilpCap / (30 * 24) * 8, Math.max(0, -localIlUsd));
      const hourlyEdge = fee + farm + localIlUsd + ilpHourlyOffset;
      beliefs[p.id] = updateBelief(beliefs[p.id], hourlyEdge);
    }

    if (i < evalStart) continue;

    // 2. Update static pool benchmarks for evaluation window
    for (const p of pools) {
      const ph = h.poolHour[p.id];
      const movePct = Math.abs((ph.hourReturnRatio - 1) * 100);
      if (movePct > staticMaxMove[p.id]) staticMaxMove[p.id] = movePct;
      staticFees[p.id] += hourlyFeeUsd(ph.volumeUsd, p.lpFeeBps, p.tvlUsd, capital);
      staticFarms[p.id] += hourlyFarmUsd(p.farmApy, capital, policy.includeFarms);

      const r = staticStartPrice[p.id] > 0 ? ph.close / staticStartPrice[p.id] : 1;
      const rawIlUsd = capital * curveImpermanentLoss(r, p.curve, p.w0);
      const ilpCap = effectiveIlpCapUsd(p.hasIlp, capital).maxUsd;
      const ilpOffsetUsd = Math.min(ilpCap, Math.max(0, -rawIlUsd));
      const net = staticFees[p.id] + staticFarms[p.id] + rawIlUsd + ilpOffsetUsd - moveCosts[p.id];
      staticSeries[p.id].push(Number(net.toFixed(2)));
    }

    // 3. Score probability-of-best across eligible pools + "out" (fixed edge = 0 unless stayIn forced)
    const eligibleBeliefs: Record<string, Belief> = Object.fromEntries(
      eligibleIds.map((id) => [id, beliefs[id]]),
    );
    const fixedArms: Record<string, number> = policy.stayIn && eligibleIds.length > 0 ? {} : { out: 0 };
    const probs =
      Object.keys(eligibleBeliefs).length > 0 || Object.keys(fixedArms).length > 0
        ? probBest(eligibleBeliefs, fixedArms, capital, 4000, 17 + i)
        : { out: 1 };

    let bestArm = "out";
    let bestProb = -1;
    for (const [arm, pr] of Object.entries(probs)) {
      if (pr > bestProb) {
        bestProb = pr;
        bestArm = arm;
      }
    }

    // 4. Evaluate 6-check safety gate before changing position
    const movesLast24h = moveTimestamps.filter((ts) => h.t - ts < 86400).length;
    const activeCheckPool = bestArm !== "out" ? bestArm : currentArm !== "out" ? currentArm : null;
    const activePoolMovePct = activeCheckPool
      ? Math.abs((h.poolHour[activeCheckPool].hourReturnRatio - 1) * 100)
      : 0;
    const relevantMovePct = Math.max(h.gramMovePct, activePoolMovePct);
    const brakeTripped =
      policy.sitOutIfHourMovePct !== null && relevantMovePct > policy.sitOutIfHourMovePct;
    const bestMeanHourly = bestArm === "out" ? 0 : beliefMean(beliefs[bestArm]);
    const currentMeanHourly = currentArm === "out" ? 0 : beliefMean(beliefs[currentArm]);
    const edgeGainHourly = bestMeanHourly - currentMeanHourly;
    const switchCost = bestArm === currentArm ? 0 : bestArm === "out" ? snapshot.measuredMoveGasUsd : moveCosts[bestArm];
    const paybackHours = edgeGainHourly > 0 ? switchCost / edgeGainHourly : Infinity;

    const checks: CheckResult[] = [
      {
        name: "Rule allows pool",
        passed: bestArm === "out" || eligibleIds.includes(bestArm),
        detail: bestArm === "out" ? "Sitting out is allowed" : `${poolById[bestArm].label} matches your pool & TVL rules`,
      },
      {
        name: "Volatility brake",
        passed: !brakeTripped,
        detail:
          policy.sitOutIfHourMovePct === null
            ? "No hourly move limit set"
            : `Pair/GRAM moved ${relevantMovePct.toFixed(2)}% in 1h (limit ${policy.sitOutIfHourMovePct}%)`,
      },
      {
        name: "Confidence gate",
        passed: bestArm === "out" || bestProb >= policy.confidenceMin || policy.stayIn,
        detail: `${Math.round(bestProb * 100)}% sure (threshold ${Math.round(policy.confidenceMin * 100)}%)`,
      },
      {
        name: "Positive edge vs hold",
        passed: bestArm === "out" || bestMeanHourly > 0 || policy.stayIn,
        detail:
          bestArm === "out"
            ? "Holding tokens = $0.00/hr vs hold"
            : `${bestMeanHourly >= 0 ? "+" : ""}$${bestMeanHourly.toFixed(3)}/hr expected edge`,
      },
      {
        name: `Cost payback ≤ ${Math.round(policy.paybackMaxHours / 24)}d`,
        passed: bestArm === currentArm || bestArm === "out" || paybackHours <= policy.paybackMaxHours || policy.stayIn,
        detail:
          bestArm === currentArm
            ? "Already in target position"
            : Number.isFinite(paybackHours)
              ? `$${switchCost.toFixed(2)} entry pays back in ${paybackHours.toFixed(1)}h`
              : "Does not pay back switch cost",
      },
      {
        name: "Daily move cap",
        passed: movesLast24h < policy.maxMovesPerDay || brakeTripped,
        detail: `${movesLast24h}/${policy.maxMovesPerDay} moves in last 24h`,
      },
    ];

    let action: DecisionRow["action"] = "hold";
    let reason = "";
    let moveCostNow = 0;

    if (eligibleIds.length === 0) {
      if (currentArm !== "out") {
        action = "sit_out";
        moveCostNow = snapshot.measuredMoveGasUsd;
        currentArm = "out";
        armPrevIlUsd = 0;
        armIlpUsedUsd = 0;
        moves++;
        moveTimestamps.push(h.t);
        reason = "No pools pass your rule; stepped out to hold tokens.";
      } else {
        reason = "Staying out — no pools match your current rule.";
      }
    } else if (brakeTripped && !policy.stayIn) {
      if (currentArm !== "out") {
        action = "sit_out";
        moveCostNow = snapshot.measuredMoveGasUsd;
        currentArm = "out";
        armPrevIlUsd = 0;
        armIlpUsedUsd = 0;
        moves++;
        moveTimestamps.push(h.t);
        reason = `Pair/GRAM moved ${relevantMovePct.toFixed(2)}% in an hour (above your ${policy.sitOutIfHourMovePct}% brake); exited to sit out.`;
      } else {
        reason = `Sitting out — pair/GRAM moved ${relevantMovePct.toFixed(2)}% (brake ${policy.sitOutIfHourMovePct}%).`;
      }
    } else if (bestArm === "out" && !policy.stayIn) {
      if (currentArm !== "out" && bestProb >= policy.confidenceMin && movesLast24h < policy.maxMovesPerDay) {
        action = "sit_out";
        moveCostNow = snapshot.measuredMoveGasUsd;
        currentArm = "out";
        armPrevIlUsd = 0;
        armIlpUsedUsd = 0;
        moves++;
        moveTimestamps.push(h.t);
        reason = `${Math.round(bestProb * 100)}% sure sitting out beats every allowed pool; stepped out.`;
      } else if (currentArm === "out") {
        reason = `Sitting out (${Math.round(bestProb * 100)}% sure holding beats all allowed pools).`;
      } else {
        reason = `Held ${poolById[currentArm].label} — not sure enough (${Math.round(bestProb * 100)}%) to pay exit costs yet.`;
      }
    } else if (bestArm !== currentArm) {
      const canSwitch =
        movesLast24h < policy.maxMovesPerDay &&
        (policy.stayIn ||
          (bestProb >= policy.confidenceMin &&
            bestMeanHourly > 0 &&
            paybackHours <= policy.paybackMaxHours));
      if (canSwitch && bestArm !== "out") {
        action = "move";
        moveCostNow = moveCosts[bestArm];
        currentArm = bestArm;
        armEntryPrice = h.poolHour[bestArm].open || 1;
        armPrevIlUsd = 0;
        armIlpUsedUsd = 0;
        moves++;
        moveTimestamps.push(h.t);
        reason = `Moved into ${poolById[bestArm].label} (${Math.round(bestProb * 100)}% sure, pays back $${moveCostNow.toFixed(2)} entry in ${Number.isFinite(paybackHours) ? `${paybackHours.toFixed(1)}h` : "forced by rule"}).`;
      } else {
        const failed = checks.filter((c) => !c.passed).map((c) => c.name);
        reason =
          currentArm === "out"
            ? `Stayed out — ${poolById[bestArm]?.label || bestArm} missed ${failed.join(", ")}.`
            : `Stayed in ${poolById[currentArm].label} — switching to ${poolById[bestArm]?.label || bestArm} missed ${failed.join(", ")}.`;
      }
    } else {
      reason =
        currentArm === "out"
          ? `Sitting out (${Math.round(bestProb * 100)}% sure).`
          : `Stayed in ${poolById[currentArm].label} (${Math.round(bestProb * 100)}% sure, +$${bestMeanHourly.toFixed(3)}/hr est.).`;
    }

    // 5. Realize agent's actual PnL vs holding for this hour
    let hourEdgeUsd = -moveCostNow;
    if (currentArm !== "out") {
      const p = poolById[currentArm];
      const ph = h.poolHour[currentArm];
      const fee = hourlyFeeUsd(ph.volumeUsd, p.lpFeeBps, p.tvlUsd, capital);
      const farm = hourlyFarmUsd(p.farmApy, capital, policy.includeFarms);
      const r = armEntryPrice > 0 ? ph.close / armEntryPrice : 1;
      const cumIl = capital * curveImpermanentLoss(r, p.curve, p.w0);
      const deltaIl = cumIl - armPrevIlUsd;
      armPrevIlUsd = cumIl;

      const ilpCap = effectiveIlpCapUsd(p.hasIlp, capital).maxUsd;
      const newIlpUsed = Math.min(ilpCap, Math.max(0, -cumIl));
      const deltaIlp = newIlpUsed - armIlpUsedUsd;
      armIlpUsedUsd = newIlpUsed;

      hourEdgeUsd += fee + farm + deltaIl + deltaIlp;
    } else {
      hoursOut++;
    }

    hoursByArm[currentArm] = (hoursByArm[currentArm] || 0) + 1;
    agentCumUsd += hourEdgeUsd;
    seriesT.push(h.t);
    seriesAgent.push(Number(agentCumUsd.toFixed(2)));

    const top: PeakTuple[] = Object.entries(probs)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([id, pr]) => [
        id,
        Number(pr.toFixed(4)),
        id === "out" ? 0 : Number(beliefMean(beliefs[id]).toFixed(4)),
        id === "out" ? 0 : Number(beliefStderr(beliefs[id], capital).toFixed(4)),
      ]);

    rows.push({
      t: h.t,
      arm: currentArm,
      action,
      bestArm,
      prob: bestProb,
      probs,
      top,
      hourEdgeUsd: Number(hourEdgeUsd.toFixed(3)),
      cumEdgeUsd: Number(agentCumUsd.toFixed(2)),
      gramMovePct: Number(h.gramMovePct.toFixed(2)),
      reason,
      checks,
    });
  }

  // Final per-pool breakdown over the evaluation window
  const finalProbs = rows[rows.length - 1]?.probs || { out: 1 };
  const breakdown: PoolBreakdown[] = pools
    .map((p) => {
      const endPrice = hours[hours.length - 1]?.poolHour[p.id]?.close || 1;
      const startPrice = staticStartPrice[p.id] || 1;
      const r = startPrice > 0 ? endPrice / startPrice : 1;
      const ilUsd = capital * curveImpermanentLoss(r, p.curve, p.w0);
      const ilpCap = effectiveIlpCapUsd(p.hasIlp, capital);
      const ilpOffsetUsd = Math.min(ilpCap.maxUsd, Math.max(0, -ilUsd));
      const entryCostUsd = moveCosts[p.id];
      const edgeUsd = staticFees[p.id] + staticFarms[p.id] + ilUsd + ilpOffsetUsd - entryCostUsd;
      return {
        id: p.id,
        label: p.label,
        address: p.address,
        curve: p.curve,
        w0: p.w0,
        tvlUsd: p.tvlUsd,
        volume24hUsd: p.volume24hUsd,
        lpFeeBps: p.lpFeeBps,
        protocolFeeBps: p.protocolFeeBps,
        headlineApy30d: p.apy30d,
        farmApy: p.farmApy,
        hasIlp: p.hasIlp,
        ilpEffectiveCapPct: Number(ilpCap.maxPct.toFixed(2)),
        edgeUsd: Number(edgeUsd.toFixed(2)),
        feesUsd: Number(staticFees[p.id].toFixed(2)),
        farmUsd: Number(staticFarms[p.id].toFixed(2)),
        ilUsd: Number(ilUsd.toFixed(2)),
        ilpOffsetUsd: Number(ilpOffsetUsd.toFixed(2)),
        entryCostUsd: Number(entryCostUsd.toFixed(2)),
        maxHourMovePct: Number(staticMaxMove[p.id].toFixed(2)),
        periodPriceChangePct: Number(((r - 1) * 100).toFixed(2)),
        probNow: Number((finalProbs[p.id] || 0).toFixed(4)),
        meanHourlyEdgeUsd: Number(beliefMean(beliefs[p.id]).toFixed(4)),
        stderrHourlyEdgeUsd: Number(beliefStderr(beliefs[p.id], capital).toFixed(4)),
      };
    })
    .sort((a, b) => b.edgeUsd - a.edgeUsd);

  const bestStatic = breakdown[0];
  const worstStatic = breakdown[breakdown.length - 1];

  return {
    fetchedAt: snapshot.fetchedAt,
    policy,
    understood: understood || describePolicy(policy, pools),
    ignored,
    hoursEvaluated: rows.length,
    warmupHours: evalStart,
    startT: seriesT[0] || 0,
    endT: seriesT[seriesT.length - 1] || 0,
    agentTotalUsd: Number(agentCumUsd.toFixed(2)),
    bestStaticPool: { id: bestStatic.id, label: bestStatic.label, totalUsd: bestStatic.edgeUsd },
    worstStaticPool: { id: worstStatic.id, label: worstStatic.label, totalUsd: worstStatic.edgeUsd },
    moves,
    hoursOut,
    hoursByArm,
    series: {
      t: seriesT,
      agent: seriesAgent,
      pools: staticSeries,
    },
    breakdown,
    now: rows[rows.length - 1],
    recentLog: rows.slice(-36).reverse(),
  };
}
