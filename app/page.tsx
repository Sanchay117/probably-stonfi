import Range from "./ui/Range";
import RuleTester from "./ui/RuleTester";
import ReplayChart, { type ChartSeries } from "./ui/ReplayChart";
import OmnistonEntry from "./ui/OmnistonEntry";
import SureBars from "./ui/SureBars";
import { InView } from "./ui/Motion";
import { DEFAULT_POLICY_RULE, parsePlainRule } from "@/lib/rule";
import { runReplay } from "@/lib/replay";
import { curveShortName } from "@/lib/stonfi-math";
import { fmtCompactUsd, fmtPct, fmtUsd, snapshot } from "@/lib/snapshot";

const REPO = "https://github.com/Sanchay117/probably-stonfi";
const PRIOR_PROOF = "https://probably-lp-agent-wheat.vercel.app";
const PRIOR_REPO = "https://github.com/Sanchay117/probably-lp-agent";

export default function Page() {
  const def = parsePlainRule(DEFAULT_POLICY_RULE, snapshot.pools);
  const replay = runReplay(snapshot, def.policy, def.understood, def.ignored);

  const poolLabels: Record<string, string> = Object.fromEntries(snapshot.pools.map((p) => [p.id, p.label]));
  const nowName = replay.now.arm === "out" ? "nowhere. It sits out" : poolLabels[replay.now.arm] || replay.now.arm;
  const nowEdgeHourly =
    replay.now.arm === "out"
      ? 0
      : replay.breakdown.find((b) => b.id === replay.now.arm)?.meanHourlyEdgeUsd ?? 0;

  const overtradeRule = parsePlainRule(
    "Sit out if any pool moves more than 2.5% in an hour, TVL at least $100k, at most 3 moves a day, $1,000.",
    snapshot.pools,
  );
  const overtrade = runReplay(snapshot, overtradeRule.policy, overtradeRule.understood, overtradeRule.ignored);

  const chartSeries: ChartSeries[] = [
    { id: "agent", label: "Probably (default rule)", color: "#00897b", values: replay.series.agent, hero: true },
    { id: "storm-gram", label: "STORM/GRAM", color: "#5146e0", values: replay.series.pools["storm-gram"] || [] },
    { id: "gram-tston", label: "GRAM/tsTON (WStable)", color: "#6fae2f", values: replay.series.pools["gram-tston"] || [] },
    { id: "usdt-gram", label: "USD₮/GRAM", color: "#44575a", values: replay.series.pools["usdt-gram"] || [], faint: true },
    { id: "usdt-tston", label: "USD₮/tsTON", color: "#b23a1e", values: replay.series.pools["usdt-tston"] || [], faint: true },
  ];

  // Contiguous sitting-out spans (where agent cumulative edge stays flat)
  const outSpans: [number, number][] = [];
  for (let i = 1; i < replay.series.agent.length; i++) {
    if (replay.series.agent[i] !== replay.series.agent[i - 1]) continue;
    const t = replay.series.t[i];
    const last = outSpans[outSpans.length - 1];
    if (last && last[1] === t) last[1] = t + 3600;
    else outSpans.push([t, t + 3600]);
  }

  const usdePool = replay.breakdown.find((b) => b.id === "usde-usdt");
  const evaaPool = replay.breakdown.find((b) => b.id === "evaa-usdt");
  const stonPool = replay.breakdown.find((b) => b.id === "ston-usdt");
  const stormPool = replay.breakdown.find((b) => b.id === "storm-gram");

  const poolChoices = snapshot.pools.map((p) => ({
    id: p.id,
    label: p.label,
    curveLabel: curveShortName(p.curve, p.w0),
  }));
  const defaultEntryPool = replay.now.arm !== "out" ? replay.now.arm : "usdt-gram";

  const fmtDate = (sec: number) =>
    new Date(sec * 1000).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
  const fmtHour = (sec: number) =>
    new Date(sec * 1000).toLocaleString("en-US", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "UTC" }) + " UTC";

  return (
    <main>
      <header className="top">
        <a href="#" className="wordmark">Probably</a>
        <nav>
          <a href="#replay">Replay</a>
          <a href="#omniston">Omniston</a>
          <a href="#log">Log</a>
          <a href="#how">How it decides</a>
          <a href="#honest">Honest</a>
          <a href={REPO} target="_blank" rel="noreferrer">Code</a>
        </nav>
      </header>

      <section className="hero">
        <p className="eyebrow rise" style={{ ["--d" as string]: 0 }}>
          An LP advisor for STON.fi V2 + Omniston on TON
        </p>
        <div className="rise" style={{ ["--d" as string]: 1 }}>
          <h1 className="h1">
            <span className="q">Where should $1,000 of liquidity sit this hour?</span>
            <span className="accent">Probably {nowName}.</span>
          </h1>
          <p className="sure">
            <span className="sure-row">
              <span>{Math.round(replay.now.prob * 100)}% sure it&apos;s the best place</span>
              {replay.now.arm !== "out" && <span>about {fmtUsd(nowEdgeHourly, 3)} an hour over holding</span>}
            </span>
            <span className="sure-row">
              <span>replay on 8 live STON.fi V2 pools, {fmtHour(replay.now.t)}</span>
              <span>GRAM ${snapshot.gramPriceUsd.toFixed(4)} · V2 move gas ~${snapshot.measuredMoveGasUsd.toFixed(2)}</span>
            </span>
          </p>
        </div>
        <p className="lead rise" style={{ ["--d" as string]: 2 }}>
          It reads 8 STON.fi V2 pools across all four curves (CPI, Weighted, WStable, Stableswap), learns which pool
          pays more than just holding the tokens, and moves only when it&apos;s sure. You set the rule.
        </p>
        <div className="stage rise" style={{ ["--d" as string]: 3 }}>
          <RuleTester initial={replay} poolLabels={poolLabels} />
        </div>
        <div className="rise" style={{ ["--d" as string]: 4 }}>
          <Range top={replay.now.top} labels={poolLabels} />
        </div>
      </section>

      <section className="band" id="replay">
        <div className="wrap">
          <p className="eyebrow">
            Replay on {replay.hoursEvaluated + replay.warmupHours} real hourly mainnet candles · 8 STON.fi V2 pools
          </p>
          <h2>Twelve days it had never seen.</h2>
          <p className="section-lead">
            Its beliefs warmed up on the first {replay.warmupHours} hours of real TON mainnet pool data. Then it ran from{" "}
            {fmtDate(replay.startT)} to {fmtDate(replay.endT)}, deciding each hour under the default V2 rule:{" "}
            <q>{replay.policy.rule}</q>
          </p>
          <div className="stats">
            <div className="stat stat-hero">
              <p className="stat-v">{fmtUsd(replay.agentTotalUsd)}</p>
              <p className="stat-l">per $1,000 over holding the same tokens</p>
            </div>
            <div className="stat">
              <p className="stat-v">{replay.moves}</p>
              <p className="stat-l">moves in {replay.hoursEvaluated} hours</p>
            </div>
            <div className="stat">
              <p className="stat-v">{replay.hoursByArm["storm-gram"] ?? 0} h</p>
              <p className="stat-l">in STORM/GRAM; {replay.hoursOut} h sitting out during sharp spikes</p>
            </div>
            <div className="stat">
              <p className="stat-v">{fmtUsd(overtrade.agentTotalUsd)}</p>
              <p className="stat-l">with a tight 2.5% brake ({overtrade.moves} churn moves killed the edge)</p>
            </div>
          </div>

          <ReplayChart t={replay.series.t} series={chartSeries} outSpans={outSpans} />

          <p className="note">
            The best liquid static pool in hindsight (TVL ≥ $100k), STORM/GRAM the whole time, made{" "}
            {fmtUsd(stormPool?.edgeUsd ?? 0)}. Nobody knew that on {fmtDate(replay.startT)}. Probably found it from live
            pool volume, active farm rates, and V2 costs alone, paid measured single-sided entry costs, and stepped out
            when volatility tripped the 6% brake. Shaded hours: sitting out.
          </p>

          <div className="split">
            <div className="card">
              <h3>Where the money came from</h3>
              <p className="card-sub">
                Per $1,000, {fmtDate(replay.startT)} to {fmtDate(replay.endT)}. Live TVL, fee bps, operational farms, and
                single-sided V2 entry costs from <code>api.ston.fi</code>.
              </p>
              <div className="table-scroll">
                <table className="money">
                  <thead>
                    <tr>
                      <th>STON.fi V2 Pool</th>
                      <th>Over holding</th>
                      <th>Swap fees</th>
                      <th>Farm</th>
                      <th>ILP</th>
                      <th>Price moves</th>
                      <th>Entry</th>
                    </tr>
                  </thead>
                  <tbody>
                    {replay.breakdown.map((b) => (
                      <tr key={b.id}>
                        <td>
                          <a href={`https://app.ston.fi/pools/${b.address}`} target="_blank" rel="noreferrer">
                            {b.label}
                          </a>
                          <span className="pool-sub">
                            {curveShortName(b.curve, b.w0)} · {fmtCompactUsd(b.tvlUsd)} · {b.lpFeeBps}+{b.protocolFeeBps} bps
                          </span>
                        </td>
                        <td data-label="Over holding" className={b.edgeUsd >= 0 ? "pos" : "neg"}>
                          {fmtUsd(b.edgeUsd)}
                        </td>
                        <td data-label="Swap fees">{fmtUsd(b.feesUsd)}</td>
                        <td data-label="Farm">{b.farmUsd > 0 ? fmtUsd(b.farmUsd) : "$0.00"}</td>
                        <td data-label="ILP">{b.ilpOffsetUsd > 0 ? fmtUsd(b.ilpOffsetUsd) : "$0.00"}</td>
                        <td data-label="Price moves">{fmtUsd(b.ilUsd)}</td>
                        <td data-label="Entry">{fmtUsd(-b.entryCostUsd)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="card-foot">
                Entry costs use live <code>POST /v1/liquidity_provision/simulate</code> (<code>Arbitrary</code>{" "}
                single-sided V2 price impact) plus measured V2 gas (~${snapshot.measuredMoveGasUsd.toFixed(2)}).
              </p>
            </div>

            <div className="card card-warn">
              <h3>Three traps hiding behind STON.fi APY banners.</h3>
              {usdePool && (
                <p>
                  <strong>{usdePool.label}</strong> holds <strong>{fmtCompactUsd(usdePool.tvlUsd)}</strong> in TVL, yet
                  its V2 config sets <code>lp_fee = 0 bps</code> (all 1 bps goes to protocol). LPs earn{" "}
                  <strong>$0.00</strong> in swap fees.
                </p>
              )}
              {evaaPool && (
                <p>
                  <strong>{evaaPool.label}</strong> flashes <strong>{fmtPct(evaaPool.headlineApy30d, 0)} 30d APY</strong>{" "}
                  on {fmtCompactUsd(evaaPool.tvlUsd)} TVL while dropping <strong>{evaaPool.periodPriceChangePct}%</strong>{" "}
                  ({fmtUsd(evaaPool.ilUsd)} IL per $1,000).
                </p>
              )}
              {stonPool && (
                <p>
                  <strong>{stonPool.label}</strong> carries official ILP (up to 5.72% IL, capped at{" "}
                  <strong>$100/user/month</strong>). It covered 100% ({fmtUsd(stonPool.ilpOffsetUsd)}) at $1,000, but try
                  the <em>$5,000 preset</em> above: protection drops to <strong>2.00%</strong> and Probably tells you to
                  sit out.
                </p>
              )}
            </div>
          </div>
        </div>
      </section>

      <section className="wrap" id="omniston">
        <p className="eyebrow">Live @ston-fi/omniston-sdk + STON.fi V2 single-sided simulation</p>
        <h2>Fund any STON.fi pool from TON, Base, Arbitrum, or TRON.</h2>
        <p className="section-lead">
          Holding USDC on EVM or USDT on TRON shouldn&apos;t mean bridging manually just to enter a STON.fi pool. Stream a
          live Omniston RFQ quote (<code>wss://omni-ws.ston.fi</code>) chained into STON.fi V2{" "}
          <code>simulateLiquidityProvision</code> below.
        </p>
        <OmnistonEntry pools={poolChoices} defaultPoolId={defaultEntryPool} />
      </section>

      <section className="band" id="log">
        <div className="wrap">
          <p className="eyebrow">Hourly decision log &amp; belief breakdown</p>
          <h2>Every hour, on the record.</h2>
          <p className="section-lead">
            Each hour Probably scores every allowed STON.fi V2 pool, draws 4,000 times from its beliefs, runs all six
            safety checks, and records what it decided and why.
          </p>
          <div className="log-grid">
            <SureBars
              t={replay.now.t}
              heldArm={replay.now.arm}
              top={replay.now.top}
              labels={poolLabels}
              checks={replay.now.checks}
            />
            <div className="log">
              <div className="log-head">
                <p className="k">
                  <span className="dot" aria-hidden="true" /> Replay {fmtDate(replay.startT)} to {fmtDate(replay.endT)}:
                  latest hourly decisions, newest first
                </p>
              </div>
              <ol>
                {replay.recentLog.slice(0, 20).map((row) => (
                  <li key={row.t}>
                    <p className="log-meta">
                      <span className={`chip-act act-${row.action}`}>{row.action.replace("_", " ")}</span>
                      <span>{fmtHour(row.t)}</span>
                      <span>{row.arm === "out" ? "Sit out" : poolLabels[row.arm] || row.arm}</span>
                      <span>{Math.round(row.prob * 100)}% sure</span>
                      <span>cum {fmtUsd(row.cumEdgeUsd)}</span>
                    </p>
                    <p className="log-why">{row.reason}</p>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </div>
      </section>

      <section className="wrap" id="how">
        <p className="eyebrow">How it decides</p>
        <h2>Five steps, every hour.</h2>
        <InView as="ol" className="steps" amount={0.35}>
          <li style={{ ["--i" as string]: 0 }}>
            <h3>Score all four V2 curves</h3>
            <p>
              Reads live reserves, fee bps, and active farms from <code>api.ston.fi</code> across CPI 50/50, Weighted
              25/75, WStable 25/75, and Stableswap pools, plus STON.fi&apos;s exact $100 STON/USD₮ ILP cap.
            </p>
          </li>
          <li style={{ ["--i" as string]: 1 }}>
            <h3>Keep a belief</h3>
            <p>
              For each pool, a discounted running average of hourly net edge over holding and how uncertain that average
              is (half-life ~23h), so it spots when fees dry up or volatility spikes.
            </p>
          </li>
          <li style={{ ["--i" as string]: 2 }}>
            <h3>Ask how sure</h3>
            <p>
              Draws 4,000 times from those beliefs — sitting out ($0.00/hr) included — and counts how often each place
              comes out best. That share is the percentage shown above.
            </p>
          </li>
          <li style={{ ["--i" as string]: 3 }}>
            <h3>Check six gates</h3>
            <p>
              Moves only if six checks pass: allowed by your rule &amp; TVL floor, calm 1h volatility brake, ≥65% sure,
              positive edge vs holding, pays back measured V2 entry cost within 5 days, and under your daily move cap.
            </p>
          </li>
          <li style={{ ["--i" as string]: 4 }}>
            <h3>Quote &amp; enter via Omniston</h3>
            <p>
              Fetches a live RFQ quote from <code>wss://omni-ws.ston.fi</code> (TON, Base, Arbitrum, or TRON) paired with{" "}
              <code>simulateLiquidityProvision</code> so users approve one clean non-custodial flow via TonConnect.
            </p>
          </li>
        </InView>
      </section>

      <section className="band" id="honest">
        <div className="wrap">
          <p className="eyebrow">What it does today, and what the grant funds</p>
          <h2>The honest version.</h2>
          <div className="dd card">
            <div>
              <h3 className="dd-h dd-yes">Live in this prototype</h3>
              <ul>
                <li>
                  <strong>Real STON.fi V2 data across all 4 curves.</strong> Live pool parameters, operational farm APYs,
                  and single-sided entry simulations from <code>api.ston.fi</code> paired with 360 real hourly TON
                  mainnet candles.
                </li>
                <li>
                  <strong>Live Omniston cross-chain RFQ quotes.</strong> Calls <code>wss://omni-ws.ston.fi</code> via{" "}
                  <code>@ston-fi/omniston-sdk</code> across TON, Base, Arbitrum, and TRON TRC-20.
                </li>
                <li>
                  <strong>Honest plain-English rules + MCP.</strong> Deterministic guardrail parser, exact $100 STON/USD₮
                  ILP cap math, and a live read-only MCP endpoint at{" "}
                  <a href="/api/mcp" target="_blank" rel="noreferrer">
                    <code>/api/mcp</code>
                  </a>
                  .
                </li>
              </ul>
            </div>
            <div>
              <h3 className="dd-h dd-no">Doesn&apos;t yet (Grant M1–M3)</h3>
              <ul>
                <li>
                  <strong>Hold or move your funds.</strong> Never asks for private keys. Milestone 2 wires non-custodial
                  TonConnect signing for <code>@ston-fi/sdk</code> V2 deposits and Omniston cross-chain execution with{" "}
                  <code>orderTrack()</code>.
                </li>
                <li>
                  <strong>Auto-sync every hour in production.</strong> This Option B prototype replays a reproducible
                  mainnet snapshot (<code>npm run sync:data</code>); Milestone 1 runs an automated hourly indexer +
                  Telegram Mini App.
                </li>
                <li>
                  <strong>Push Telegram alerts yet.</strong> Milestone 3 ships the non-custodial Telegram bot that alerts
                  users with 1-tap Mini App deep-links when their rule triggers.
                </li>
              </ul>
            </div>
          </div>
        </div>
      </section>

      <footer className="foot">
        <div className="wrap foot-grid">
          <div>
            <p className="wordmark">Probably</p>
            <p className="foot-note">
              Not financial advice. Option B prototype built for STON.fi Grants for Builders; every number is computed
              from public STON.fi and TON mainnet data.
            </p>
          </div>
          <div>
            <p className="k">Sources &amp; Prior Proof</p>
            <ul>
              <li>
                <a href="https://api.ston.fi" target="_blank" rel="noreferrer">
                  STON.fi API (V2 pools, farms, LP &amp; swap simulate)
                </a>
              </li>
              <li>
                <a href="https://docs.ston.fi" target="_blank" rel="noreferrer">
                  Omniston RFQ (wss://omni-ws.ston.fi)
                </a>
              </li>
              <li>
                <a href={PRIOR_PROOF} target="_blank" rel="noreferrer">
                  Probably v1 (prior live Hedera/Uniswap app)
                </a>
              </li>
              <li>
                <a href={PRIOR_REPO} target="_blank" rel="noreferrer">
                  Prior repo: Sanchay117/probably-lp-agent
                </a>
              </li>
              <li>
                <a href={REPO} target="_blank" rel="noreferrer">
                  This repo: Sanchay117/probably-stonfi
                </a>
              </li>
            </ul>
          </div>
          <div>
            <p className="k">Data &amp; MCP</p>
            <p className="foot-note">
              Snapshot synced {snapshot.fetchedAt.slice(0, 16).replace("T", " ")} UTC across {snapshot.pools.length}{" "}
              STON.fi V2 pools. Read-only MCP tools live at{" "}
              <a href="/api/mcp" target="_blank" rel="noreferrer">
                <code>/api/mcp</code>
              </a>
              .
            </p>
          </div>
        </div>
      </footer>
    </main>
  );
}
