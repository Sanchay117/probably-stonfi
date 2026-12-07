import RuleTester from "./ui/RuleTester";
import ReplayChart from "./ui/ReplayChart";
import OmnistonEntry from "./ui/OmnistonEntry";
import { DEFAULT_POLICY_RULE, parsePlainRule } from "@/lib/rule";
import { runReplay } from "@/lib/replay";
import { curveShortName } from "@/lib/stonfi-math";
import { fmtCompactUsd, fmtPct, fmtUsd, snapshot } from "@/lib/snapshot";

const PRIOR_PROOF = "https://probably-lp-agent-wheat.vercel.app";
const PRIOR_REPO = "https://github.com/Sanchay117/probably-lp-agent";

export default function Page() {
  const def = parsePlainRule(DEFAULT_POLICY_RULE, snapshot.pools);
  const replay = runReplay(snapshot, def.policy, def.understood, def.ignored);

  const poolLabels: Record<string, string> = Object.fromEntries(snapshot.pools.map((p) => [p.id, p.label]));
  const nowLabel = replay.now.arm === "out" ? "Sit out" : poolLabels[replay.now.arm] || replay.now.arm;

  // Also compute the tight-brake over-trading contrast on the exact same real data
  const overtradeRule = parsePlainRule(
    "Sit out if any pool moves more than 2.5% in an hour, TVL at least $100k, at most 3 moves a day, $1,000.",
    snapshot.pools,
  );
  const overtrade = runReplay(snapshot, overtradeRule.policy, overtradeRule.understood, overtradeRule.ignored);

  const outIndices: number[] = [];
  replay.recentLog.slice().reverse(); // keep recentLog intact
  // Compute out indices directly from series length vs hoursByArm by checking decision rows via re-derivation:
  // Use full series timestamps from replay.series
  const chartSeries = [
    { id: "agent", label: "Probably (V2 rule)", color: "#0f1d1f", values: replay.series.agent },
    { id: "storm-gram", label: "STORM/GRAM (CPI + Farm)", color: "#0088cc", values: replay.series.pools["storm-gram"] || [], dashed: true },
    { id: "gram-tston", label: "GRAM/tsTON (WStable)", color: "#1f7a4c", values: replay.series.pools["gram-tston"] || [], dashed: true },
    { id: "usdt-gram", label: "USD₮/GRAM (Flagship CPI)", color: "#3955e6", values: replay.series.pools["usdt-gram"] || [], dashed: true },
    { id: "usdt-tston", label: "USD₮/tsTON (CPI)", color: "#b23a1e", values: replay.series.pools["usdt-tston"] || [], dashed: true },
  ];

  // Mark hours where agent cumulative value stayed completely flat (sitting out)
  for (let i = 1; i < replay.series.agent.length; i++) {
    if (replay.series.agent[i] === replay.series.agent[i - 1]) outIndices.push(i);
  }

  const usdePool = replay.breakdown.find((b) => b.id === "usde-usdt");
  const evaaPool = replay.breakdown.find((b) => b.id === "evaa-usdt");
  const stonPool = replay.breakdown.find((b) => b.id === "ston-usdt");

  // Probability bars sorted highest first
  const probEntries = Object.entries(replay.now.probs)
    .map(([arm, p]) => ({
      arm,
      label: arm === "out" ? "Sit out (hold tokens)" : poolLabels[arm] || arm,
      p,
    }))
    .sort((a, b) => b.p - a.p);

  const poolChoices = snapshot.pools.map((p) => ({
    id: p.id,
    label: p.label,
    curveLabel: curveShortName(p.curve, p.w0),
  }));

  const defaultEntryPool = replay.now.arm !== "out" ? replay.now.arm : "usdt-gram";
  const fmtDate = (sec: number) =>
    new Date(sec * 1000).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

  return (
    <main>
      <header className="top">
        <a href="#" className="wordmark">
          Probably <span className="wordmark-badge">STON.fi V2 + Omniston</span>
        </a>
        <nav>
          <a href="#replay">Replay</a>
          <a href="#omniston">Omniston Live</a>
          <a href="#decides">How it decides</a>
          <a href="#scope">Grant Scope</a>
          <a href="/api/mcp" target="_blank" rel="noreferrer">MCP</a>
        </nav>
      </header>

      <section className="hero">
        <p className="eyebrow">
          Option B Grant Prototype · Live STON.fi V2 Data ({snapshot.pools.length} Pools, All 4 V2 Curves)
        </p>
        <h1 className="h1">
          <span className="q">Where should your STON.fi liquidity sit this hour?</span>
          <span className="accent">{nowLabel}</span>
        </h1>
        <div className="sure">
          <span>{Math.round(replay.now.prob * 100)}% sure</span>
          <span>GRAM ${snapshot.gramPriceUsd.toFixed(4)}</span>
          <span>Measured V2 move gas ~${snapshot.measuredMoveGasUsd.toFixed(2)}</span>
          <span>Non-custodial</span>
        </div>
        <p className="lead">
          Scores 8 live STON.fi V2 pools across CPI, Weighted, and Stableswap curves on real hourly swaps, models active
          farms and STON.fi&apos;s exact $100 ILP cap, obeys your plain-English rule, and quotes live cross-chain entry
          through Omniston.
        </p>

        <RuleTester initial={replay} poolLabels={poolLabels} />
      </section>

      <section className="band" id="replay">
        <div className="wrap">
          <p className="eyebrow">
            Out-of-sample replay · {fmtDate(replay.startT)} to {fmtDate(replay.endT)} ({replay.hoursEvaluated} real hours)
          </p>
          <h2>Honest pool-vs-hold math on STON.fi V2.</h2>
          <p className="section-lead">
            Warmed up on the prior {replay.warmupHours} hours of real TON mainnet pool data, then evaluated hour by hour
            under: <q>{replay.policy.rule}</q>
          </p>

          <div className="stats">
            <div className="stat stat-hero">
              <p className={`stat-v ${replay.agentTotalUsd >= 0 ? "pos" : ""}`}>{fmtUsd(replay.agentTotalUsd)}</p>
              <p className="stat-l">per $1,000 over simply holding the same tokens</p>
            </div>
            <div className="stat">
              <p className="stat-v">{replay.moves}</p>
              <p className="stat-l">
                moves in {replay.hoursEvaluated}h ({replay.hoursOut}h sitting out)
              </p>
            </div>
            <div className="stat">
              <p className="stat-v">{fmtUsd(overtrade.agentTotalUsd)}</p>
              <p className="stat-l">
                same pools with a tight 2.5% brake ({overtrade.moves} churn moves destroyed the edge)
              </p>
            </div>
            <div className="stat">
              <p className="stat-v">4 curves</p>
              <p className="stat-l">CPI 50/50 · Weighted 25/75 · WStable 25/75 · Stableswap</p>
            </div>
          </div>

          <ReplayChart t={replay.series.t} series={chartSeries} outIndices={outIndices} />

          <div className="split">
            <div className="card">
              <h3>Where the money came from (per $1,000)</h3>
              <p className="card-sub">
                Live TVL, fee tiers, and operational farm APYs from <code>api.ston.fi</code> combined with real hourly
                price &amp; volume candles. Click any pool to inspect on STON.fi.
              </p>
              <div className="table-scroll">
                <table className="money">
                  <thead>
                    <tr>
                      <th>STON.fi V2 Pool</th>
                      <th>TVL</th>
                      <th>Over holding</th>
                      <th>Swap fees</th>
                      <th>Farm</th>
                      <th>ILP</th>
                      <th>Price moves (IL)</th>
                      <th>Entry cost</th>
                    </tr>
                  </thead>
                  <tbody>
                    {replay.breakdown.map((b) => (
                      <tr key={b.id}>
                        <td>
                          <a href={`https://app.ston.fi/pools/${b.address}`} target="_blank" rel="noreferrer">
                            <strong>{b.label}</strong>
                          </a>
                          <span className="pool-sub">
                            {curveShortName(b.curve, b.w0)} · {b.lpFeeBps}+{b.protocolFeeBps} bps
                            {b.farmApy > 0 ? ` · Farm ${fmtPct(b.farmApy, 0)}` : ""}
                            {b.hasIlp ? ` · ILP ≤${b.ilpEffectiveCapPct}%` : ""}
                          </span>
                        </td>
                        <td>{fmtCompactUsd(b.tvlUsd)}</td>
                        <td className={b.edgeUsd >= 0 ? "pos" : "neg"}>{fmtUsd(b.edgeUsd)}</td>
                        <td>{fmtUsd(b.feesUsd)}</td>
                        <td>{b.farmUsd > 0 ? fmtUsd(b.farmUsd) : "$0.00"}</td>
                        <td>{b.ilpOffsetUsd > 0 ? fmtUsd(b.ilpOffsetUsd) : "$0.00"}</td>
                        <td className={b.ilUsd < -1 ? "neg" : ""}>{fmtUsd(b.ilUsd)}</td>
                        <td>{fmtUsd(-b.entryCostUsd)}</td>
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
                  <strong>1. Zero-fee pool ({usdePool.label}):</strong> Holds{" "}
                  <strong>{fmtCompactUsd(usdePool.tvlUsd)} TVL</strong>, yet its V2 config sets{" "}
                  <code>lp_fee = 0 bps</code> (100% of the 1 bps fee goes to protocol). LPs earn{" "}
                  <strong>$0.00</strong> and lose entry gas. Probably skips it automatically.
                </p>
              )}
              {evaaPool && (
                <p>
                  <strong>2. High-APY crash trap ({evaaPool.label}):</strong> Flashes{" "}
                  <strong>{fmtPct(evaaPool.headlineApy30d, 0)} 30d APY</strong> on{" "}
                  {fmtCompactUsd(evaaPool.tvlUsd)} TVL, while its price fell{" "}
                  <strong>{evaaPool.periodPriceChangePct}%</strong> ({fmtUsd(evaaPool.ilUsd)} IL per $1,000). Our TVL
                  filter excludes micro-cap volatility traps.
                </p>
              )}
              {stonPool && (
                <p>
                  <strong>3. The $100 ILP cap ({stonPool.label}):</strong> Official Impermanent Loss Protection covers
                  up to 5.72% IL on <code>STON/USD₮ V2</code> only — capped at <strong>$100/user/month</strong>. At
                  $1,000 it reimbursed {fmtUsd(stonPool.ilpOffsetUsd)}, but try the <em>$5,000 preset</em> above: the
                  effective cap drops to <strong>2.00%</strong> and Probably advises sitting out.
                </p>
              )}
            </div>
          </div>
        </div>
      </section>

      <section className="wrap" id="omniston">
        <p className="eyebrow">Live @ston-fi/omniston-sdk + STON.fi V2 Simulation</p>
        <h2>Fund any STON.fi pool from TON, Base, Arbitrum, or TRON.</h2>
        <p className="section-lead">
          Users holding USDC on EVM or USDT on TRON shouldn&apos;t have to bridge manually just to enter a STON.fi pool.
          Test a live Omniston RFQ quote (<code>wss://omni-ws.ston.fi</code>) chained directly into STON.fi V2
          single-sided liquidity simulation below.
        </p>

        <OmnistonEntry pools={poolChoices} defaultPoolId={defaultEntryPool} />
      </section>

      <section className="band" id="decides">
        <div className="wrap">
          <p className="eyebrow">Belief engine + 6-check safety gate</p>
          <h2>How Probably decides every hour.</h2>
          <p className="section-lead">
            For each pool, a discounted Gaussian belief tracks recent hourly edge over holding (half-life ~23h). 2,000
            seeded Monte Carlo draws estimate the probability each pool beats holding — and all 6 safety checks must
            pass before suggesting a move.
          </p>

          <div className="log-grid">
            <div className="card sure-bars">
              <p className="k">Current probability of being best</p>
              <ul>
                {probEntries.map((e) => (
                  <li key={e.arm} className={e.arm === replay.now.arm ? "is-held" : ""}>
                    <span className="sb-name">
                      <span>{e.label}</span>
                    </span>
                    <div className="sb-bar">
                      <span style={{ width: `${Math.max(1, Math.round(e.p * 100))}%` }} />
                    </div>
                    <span className="sb-p">{(e.p * 100).toFixed(1)}%</span>
                  </li>
                ))}
              </ul>

              <p className="k" style={{ marginTop: 22 }}>
                6-check safety gate (latest hour)
              </p>
              <ul className="checks-list">
                {replay.now.checks.map((c) => (
                  <li key={c.name}>
                    <span className={`chk-icon ${c.passed ? "chk-pass" : "chk-fail"}`}>
                      {c.passed ? "PASS" : "STOP"}
                    </span>
                    <div>
                      <strong>{c.name}</strong>
                      <div style={{ fontSize: 13, color: "var(--ink-soft)" }}>{c.detail}</div>
                    </div>
                  </li>
                ))}
              </ul>
            </div>

            <div className="card">
              <p className="k">Recent hourly decision log (most recent first)</p>
              <ol className="log-list">
                {replay.recentLog.slice(0, 20).map((row) => (
                  <li key={row.t}>
                    <div className="log-meta">
                      <span>{new Date(row.t * 1000).toUTCString().slice(5, 22)} UTC</span>
                      <span
                        className={`tag ${
                          row.action === "move" ? "tag-good" : row.action === "sit_out" ? "tag-bad" : ""
                        }`}
                      >
                        {row.action}
                      </span>
                      <span>{row.arm === "out" ? "Sit out" : poolLabels[row.arm] || row.arm}</span>
                      <span>{Math.round(row.prob * 100)}% sure</span>
                      <span>cum {fmtUsd(row.cumEdgeUsd)}</span>
                    </div>
                    <p className="log-why">{row.reason}</p>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </div>
      </section>

      <section className="wrap" id="scope">
        <p className="eyebrow">Transparency · Option B Prototype vs. Grant Milestones</p>
        <h2>What is live today vs. what the grant funds.</h2>
        <div className="card dd">
          <div>
            <span className="tag tag-good">Live right now in this prototype</span>
            <ul>
              <li>
                <strong>Real STON.fi V2 data &amp; all 4 curves</strong>
                Live TVL, fee bps, active farms, and V2 single-sided simulation from <code>api.ston.fi</code> paired
                with 360 hours of real TON mainnet OHLCV candles.
              </li>
              <li>
                <strong>Live Omniston RFQ quotes (4 chains)</strong>
                Real WebSocket quotes from <code>wss://omni-ws.ston.fi</code> via <code>@ston-fi/omniston-sdk</code>{" "}
                covering TON, Base, Arbitrum, and TRON TRC-20.
              </li>
              <li>
                <strong>Interactive plain-English rule engine + MCP</strong>
                Deterministic guardrail parser, exact $100 STON/USD₮ ILP cap math, and a live read-only JSON-RPC 2.0 MCP
                endpoint at <code>/api/mcp</code>.
              </li>
            </ul>
          </div>

          <div>
            <span className="tag tag-teal">Funded by STON.fi Builder Grant (M1–M3)</span>
            <ul>
              <li>
                <strong>M1: Telegram Mini App + continuous live indexer</strong>
                Automated hourly STON.fi V2 swap/price ingestion, TonConnect read-only LP position auditing, and native
                Telegram WebApp UX.
              </li>
              <li>
                <strong>M2: One-tap non-custodial execution</strong>
                <code>@ston-fi/sdk</code> (<code>dexFactory</code>) single-sided V2 deposits/withdrawals via TonConnect
                plus Omniston cross-chain order execution + <code>orderTrack()</code> with native{" "}
                <code>integratorFeeUnits</code>.
              </li>
              <li>
                <strong>M3: Telegram guardrail alert bot + open-source release</strong>
                Scheduled rule notifications with 1-tap Mini App deep-links, documented MCP schemas, CI tests, and
                public MIT repo.
              </li>
            </ul>
          </div>
        </div>
      </section>

      <footer className="foot">
        <div className="wrap foot-grid">
          <div>
            <p className="wordmark">Probably for STON.fi</p>
            <p style={{ marginTop: 8 }}>
              Non-custodial LP advisor prototype built for the STON.fi Grants for Builders application. Never holds user
              keys or funds.
            </p>
          </div>
          <div>
            <p className="k">Prior live proof</p>
            <ul>
              <li>
                <a href={PRIOR_PROOF} target="_blank" rel="noreferrer">
                  Probably v1 (Hedera/Uniswap live app)
                </a>
              </li>
              <li>
                <a href={PRIOR_REPO} target="_blank" rel="noreferrer">
                  github.com/Sanchay117/probably-lp-agent
                </a>
              </li>
            </ul>
          </div>
          <div>
            <p className="k">Live APIs used</p>
            <ul>
              <li>STON.fi API (<code>api.ston.fi/v1/*</code>)</li>
              <li>Omniston RFQ (<code>wss://omni-ws.ston.fi</code>)</li>
              <li>Read-only MCP (<code>/api/mcp</code>)</li>
            </ul>
          </div>
        </div>
      </footer>
    </main>
  );
}
