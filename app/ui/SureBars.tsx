"use client";
// Animated 4,000-draw belief confidence bars + 6-check safety gate.
import { useRef } from "react";
import type { CheckResult, PeakTuple } from "@/lib/types";
import { useOnView, useProgress } from "./Motion";

const DRAWS = 4000;
const pct = (p: number) => (p >= 0.995 ? "over 99%" : p < 0.005 ? "under 1%" : `${Math.round(p * 100)}%`);
const money = (x: number) => `${x < 0 ? "−" : "+"}$${Math.abs(x) >= 0.01 ? Math.abs(x).toFixed(2) : Math.abs(x).toFixed(3)}`;
const hour = (t: number) =>
  new Date(t * 1000).toLocaleString("en-US", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "UTC" }) + " UTC";

export default function SureBars({
  t,
  heldArm,
  top,
  labels,
  checks,
}: {
  t: number;
  heldArm: string;
  top: PeakTuple[];
  labels: Record<string, string>;
  checks: CheckResult[];
}) {
  const card = useRef<HTMLDivElement>(null);
  const view = useOnView(card, 0.3);
  const k = useProgress(view, 1600);
  const counting = view === "play" && k < 1;

  return (
    <div className="sure-bars" ref={card}>
      <p className="k sb-head">
        <span>How sure it is, for {hour(t)}</span>
        <span className="sb-draws">{(counting ? Math.round(k * DRAWS) : DRAWS).toLocaleString("en-US")} draws</span>
      </p>
      <ul>
        {top.map(([id, p, e]) => (
          <li key={id} className={id === heldArm ? "is-held" : ""}>
            <span className="sb-name">
              {id === "out" ? "Sit out, hold the tokens" : labels[id] ?? id}
              <span className="sb-e">{id === "out" ? "$0.00 an hour" : `${money(e)} an hour`}</span>
            </span>
            <span className="sb-bar">
              <span style={{ width: `${Math.max(1.5, p * 100)}%`, transform: k < 1 ? `scaleX(${k})` : undefined }} />
            </span>
            <span className="sb-p">{counting ? `${Math.min(99, Math.round(p * k * 100))}%` : pct(p)}</span>
          </li>
        ))}
      </ul>
      <p className="sb-note">
        The chance each STON.fi V2 pool is the best one right now, from 4,000 draws of its beliefs, and what it believes
        each earns per $1,000 over holding.
      </p>

      <p className="k" style={{ marginTop: 22 }}>
        Six safety checks (latest hour)
      </p>
      <ul className="checks-list" style={{ display: "grid", gap: 8, marginTop: 10 }}>
        {checks.map((c) => (
          <li key={c.name} style={{ display: "flex", gridTemplateColumns: "none" }}>
            <span className={`chk-icon ${c.passed ? "chk-pass" : "chk-fail"}`}>{c.passed ? "PASS" : "STOP"}</span>
            <div>
              <strong>{c.name}</strong>
              <div style={{ fontSize: 12.5, color: "var(--ink-soft)" }}>{c.detail}</div>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
