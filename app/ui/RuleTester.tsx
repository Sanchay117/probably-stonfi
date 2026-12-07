"use client";

import { useState } from "react";
import type { ReplayResult } from "@/lib/types";
import { RULE_PRESETS } from "@/lib/rule";

function Sparkline({ base, you }: { base: number[]; you: number[] }) {
  const all = [...base, ...you, 0];
  const min = Math.min(...all);
  const max = Math.max(...all);
  const span = Math.max(1, max - min);
  const w = 300;
  const h = 88;
  const pad = 8;

  const toPath = (arr: number[]) =>
    arr
      .map((v, i) => {
        const x = pad + (i / Math.max(1, arr.length - 1)) * (w - pad * 2);
        const y = h - pad - ((v - min) / span) * (h - pad * 2);
        return `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(" ");

  const zeroY = h - pad - ((0 - min) / span) * (h - pad * 2);

  return (
    <svg viewBox={`0 0 ${w} ${h}`} style={{ width: "100%", height: "auto", display: "block" }}>
      <line x1={pad} x2={w - pad} y1={zeroY} y2={zeroY} stroke="#6f8083" strokeWidth="1" opacity="0.5" />
      <path d={toPath(base)} fill="none" stroke="#6f8083" strokeWidth="1.75" strokeDasharray="4 4" />
      <path d={toPath(you)} fill="none" stroke="#0088cc" strokeWidth="2.4" strokeLinejoin="round" />
    </svg>
  );
}

export default function RuleTester({
  initial,
  poolLabels,
}: {
  initial: ReplayResult;
  poolLabels: Record<string, string>;
}) {
  const [ruleText, setRuleText] = useState(initial.policy.rule);
  const [result, setResult] = useState<ReplayResult>(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const baseSeries = initial.series.agent.filter((_, i) => i % 4 === 0 || i === initial.series.agent.length - 1);
  const youSeries = result.series.agent.filter((_, i) => i % 4 === 0 || i === result.series.agent.length - 1);

  async function runRule(nextRule: string) {
    setRuleText(nextRule);
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/try-rule", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rule: nextRule }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Replay failed");
      setResult(data as ReplayResult);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to evaluate rule");
    } finally {
      setBusy(false);
    }
  }

  const nowLabel = result.now.arm === "out" ? "Sit out (hold tokens)" : poolLabels[result.now.arm] || result.now.arm;
  const usdStr = `${result.agentTotalUsd >= 0 ? "+" : "-"}$${Math.abs(result.agentTotalUsd).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  return (
    <div className="stage">
      <form
        className="glass prompt"
        onSubmit={(e) => {
          e.preventDefault();
          runRule(ruleText);
        }}
      >
        <textarea
          rows={2}
          value={ruleText}
          onChange={(e) => setRuleText(e.target.value)}
          placeholder="Try a rule: 'Ignore farms, real swap fees only, $2,500' or 'Only weighted or stableswap pools'"
          aria-label="Plain-English LP rule"
        />
        <button type="submit" className="go" disabled={busy}>
          {busy ? "Replaying…" : "Test rule"}
        </button>
      </form>

      <div className="chips">
        {RULE_PRESETS.map((p) => (
          <button
            key={p.label}
            type="button"
            className={`chip ${ruleText.trim() === p.rule.trim() ? "is-active" : ""}`}
            onClick={() => runRule(p.rule)}
            disabled={busy}
          >
            {p.label}
          </button>
        ))}
      </div>

      {error && (
        <div className="glass result" style={{ color: "var(--bad)" }}>
          {error}
        </div>
      )}

      <div className="glass result">
        <p className="result-read">
          <span className="tag">Read as</span>
          {result.understood}
        </p>
        {result.ignored.length > 0 && (
          <p className="card-sub" style={{ marginTop: 6 }}>
            <span className="tag tag-bad">Not supported</span>
            Ignored: {result.ignored.join(", ")}
          </p>
        )}

        <div className="result-main">
          <div>
            <p className={`result-num ${result.agentTotalUsd >= 0 ? "pos" : "neg"}`}>{usdStr}</p>
            <p className="result-sub">
              net vs holding over {result.hoursEvaluated} real hours ({result.moves} move{result.moves === 1 ? "" : "s"},{" "}
              {result.hoursOut}h sitting out) on ${result.policy.capitalUsd.toLocaleString("en-US")}.
            </p>
          </div>
          <div>
            <Sparkline base={baseSeries} you={youSeries} />
            <p className="k" style={{ textAlign: "right", marginTop: 4 }}>
              Blue: your rule · Dashed: default rule
            </p>
          </div>
        </div>

        <div className="result-now">
          <span className="tag tag-teal">Right now</span>
          <strong>{nowLabel}</strong> ({Math.round(result.now.prob * 100)}% sure) — {result.now.reason}
        </div>
      </div>
    </div>
  );
}
