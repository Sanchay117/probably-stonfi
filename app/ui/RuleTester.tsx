"use client";

import { useState } from "react";
import type { ReplayResult } from "@/lib/types";
import { RULE_PRESETS } from "@/lib/rule";
import { useTween } from "./Motion";

function Sparkline({ base, you }: { base: number[]; you: number[] }) {
  const all = [...base, ...you, 0];
  const min = Math.min(...all);
  const max = Math.max(...all);
  const span = Math.max(1, max - min);
  const w = 320;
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
    <svg viewBox={`0 0 ${w} ${h}`} className="spark" aria-hidden="true">
      <line x1={pad} x2={w - pad} y1={zeroY} y2={zeroY} className="spark-zero" opacity="0.45" />
      <path d={toPath(base)} className="spark-base" />
      <path d={toPath(you)} className="spark-you" />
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
  const [touched, setTouched] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const shownTotal = useTween(result.agentTotalUsd, 650);
  const baseSeries = initial.series.agent.filter((_, i) => i % 4 === 0 || i === initial.series.agent.length - 1);
  const youSeries = result.series.agent.filter((_, i) => i % 4 === 0 || i === result.series.agent.length - 1);

  async function runRule(nextRule: string) {
    setRuleText(nextRule);
    setTouched(true);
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
  const usdStr = `${shownTotal >= 0 ? "+" : "−"}$${Math.abs(shownTotal).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

  return (
    <>
      <form
        className="glass prompt"
        onSubmit={(e) => {
          e.preventDefault();
          runRule(ruleText);
        }}
      >
        <textarea
          rows={1}
          value={ruleText}
          onChange={(e) => setRuleText(e.target.value)}
          placeholder="Write your rule, e.g. 'Ignore farms, real swap fees only, $1,000'"
          aria-label="Plain-English LP rule"
        />
        <button type="submit" className="go" disabled={busy}>
          {busy ? "Replaying…" : "Try rule"}
        </button>
      </form>

      <div className="chips">
        {RULE_PRESETS.map((p, i) => (
          <button
            key={p.label}
            type="button"
            style={{ ["--i" as string]: i }}
            className={`chip glass ${touched && ruleText.trim() === p.rule.trim() ? "is-active" : ""}`}
            onClick={() => runRule(p.rule)}
            disabled={busy}
          >
            {p.label}
          </button>
        ))}
      </div>

      {error && (
        <div className="glass result result-err">
          <p>{error}</p>
        </div>
      )}

      {touched && !error && (
        <div className={`glass result${busy ? " is-busy" : ""}`}>
          <p className="result-read">
            <span className="tag">Read as</span>
            {result.understood}
          </p>
          {result.ignored.length > 0 && (
            <p className="result-ignored">
              <span className="tag tag-bad">Not supported</span>
              Ignored: {result.ignored.join(", ")}
            </p>
          )}

          <div className="result-main">
            <div>
              <p className={`result-num ${result.agentTotalUsd >= 0 ? "pos" : "neg"}`}>{usdStr}</p>
              <p className="result-sub">
                over holding on ${result.policy.capitalUsd.toLocaleString("en-US")} across {result.hoursEvaluated} real
                hours ({result.moves} move{result.moves === 1 ? "" : "s"}, {result.hoursOut}h sitting out).
              </p>
            </div>
            <div>
              <Sparkline base={baseSeries} you={youSeries} />
              <p className="k" style={{ textAlign: "right", marginTop: 4 }}>
                Teal: your rule · Dashed: default
              </p>
            </div>
          </div>

          <p className="result-now">
            <span className="k">Right now</span>
            <strong>{nowLabel}</strong> ({Math.round(result.now.prob * 100)}% sure) — {result.now.reason}
          </p>
        </div>
      )}
    </>
  );
}
