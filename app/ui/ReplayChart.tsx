"use client";

import { useState } from "react";

type SeriesItem = {
  id: string;
  label: string;
  color: string;
  values: number[];
  dashed?: boolean;
};

export default function ReplayChart({
  t,
  series,
  outIndices,
}: {
  t: number[];
  series: SeriesItem[];
  outIndices: number[];
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const w = 960;
  const h = 300;
  const padL = 58;
  const padR = 24;
  const padT = 18;
  const padB = 34;

  const allVals = series.flatMap((s) => s.values);
  allVals.push(0);
  const min = Math.min(...allVals);
  const max = Math.max(...allVals);
  const range = Math.max(2, max - min);
  const yMin = min - range * 0.08;
  const yMax = max + range * 0.08;

  const xOf = (i: number) => padL + (i / Math.max(1, t.length - 1)) * (w - padL - padR);
  const yOf = (v: number) => padT + (1 - (v - yMin) / (yMax - yMin)) * (h - padT - padB);

  const toPath = (vals: number[]) =>
    vals.map((v, i) => `${i === 0 ? "M" : "L"}${xOf(i).toFixed(1)},${yOf(v).toFixed(1)}`).join(" ");

  const zeroY = yOf(0);
  const ticksY = [yMax, (yMax + 0) / 2, 0, yMin].filter((v, idx, arr) => arr.findIndex((x) => Math.abs(x - v) < 0.5) === idx);

  const fmtDate = (sec: number) =>
    new Date(sec * 1000).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

  // Group contiguous outIndices into shaded spans
  const spans: Array<[number, number]> = [];
  for (const idx of outIndices) {
    const last = spans[spans.length - 1];
    if (last && last[1] === idx - 1) last[1] = idx;
    else spans.push([idx, idx]);
  }

  return (
    <div className="chart">
      <ul className="legend">
        {series.map((s) => (
          <li key={s.id}>
            <span
              className="legend-swatch"
              style={{
                background: s.dashed ? "transparent" : s.color,
                borderTop: s.dashed ? `2px dashed ${s.color}` : undefined,
              }}
            />
            {s.label}
          </li>
        ))}
        <li>
          <span className="legend-swatch" style={{ background: "rgb(15 29 31 / 0.14)", height: 10 }} />
          Shaded: sitting out
        </li>
      </ul>

      <svg
        viewBox={`0 0 ${w} ${h}`}
        onMouseLeave={() => setHoverIdx(null)}
        onMouseMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const relX = ((e.clientX - rect.left) / rect.width) * w;
          const frac = Math.min(1, Math.max(0, (relX - padL) / (w - padL - padR)));
          setHoverIdx(Math.round(frac * (t.length - 1)));
        }}
      >
        {spans.map(([a, b], idx) => (
          <rect
            key={idx}
            x={xOf(a)}
            y={padT}
            width={Math.max(2, xOf(b) - xOf(a))}
            height={h - padT - padB}
            fill="rgb(15 29 31 / 0.06)"
          />
        ))}

        {ticksY.map((val, i) => (
          <g key={i}>
            <line
              x1={padL}
              x2={w - padR}
              y1={yOf(val)}
              y2={yOf(val)}
              stroke={Math.abs(val) < 0.01 ? "#44575a" : "rgb(15 29 31 / 0.08)"}
              strokeWidth={Math.abs(val) < 0.01 ? 1.2 : 1}
            />
            <text x={padL - 8} y={yOf(val) + 4} textAnchor="end" fontSize="11" fill="#6f8083" fontFamily="var(--font-mono)">
              {val >= 0 ? `+$${val.toFixed(0)}` : `-$${Math.abs(val).toFixed(0)}`}
            </text>
          </g>
        ))}

        {series.map((s) => (
          <path
            key={s.id}
            d={toPath(s.values)}
            fill="none"
            stroke={s.color}
            strokeWidth={s.id === "agent" ? 2.8 : 1.7}
            strokeDasharray={s.dashed ? "5 4" : undefined}
            strokeLinejoin="round"
          />
        ))}

        {[0, Math.floor(t.length * 0.33), Math.floor(t.length * 0.66), t.length - 1].map((idx) => (
          <text
            key={idx}
            x={xOf(idx)}
            y={h - 10}
            textAnchor={idx === 0 ? "start" : idx === t.length - 1 ? "end" : "middle"}
            fontSize="11"
            fill="#6f8083"
            fontFamily="var(--font-mono)"
          >
            {fmtDate(t[idx])}
          </text>
        ))}

        {hoverIdx !== null && (
          <line
            x1={xOf(hoverIdx)}
            x2={xOf(hoverIdx)}
            y1={padT}
            y2={h - padB}
            stroke="#0f1d1f"
            strokeWidth="1"
            strokeDasharray="3 3"
            opacity="0.5"
          />
        )}
      </svg>

      {hoverIdx !== null && (
        <div
          style={{
            marginTop: 8,
            display: "flex",
            flexWrap: "wrap",
            gap: "6px 18px",
            fontFamily: "var(--font-mono), monospace",
            fontSize: 12,
            color: "var(--ink-soft)",
          }}
        >
          <strong>{new Date(t[hoverIdx] * 1000).toUTCString().slice(5, 22)} UTC</strong>
          {series.map((s) => {
            const v = s.values[hoverIdx] ?? 0;
            return (
              <span key={s.id}>
                <span style={{ color: s.color, fontWeight: 600 }}>{s.label}:</span>{" "}
                {v >= 0 ? `+$${v.toFixed(2)}` : `-$${Math.abs(v).toFixed(2)}`}
              </span>
            );
          })}
        </div>
      )}
    </div>
  );
}
