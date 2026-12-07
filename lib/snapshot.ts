import snapshotJson from "@/data/stonfi-snapshot.json";
import type { StonSnapshot } from "./types";

export const snapshot: StonSnapshot = snapshotJson as unknown as StonSnapshot;

export function fmtUsd(n: number, decimals = 2): string {
  const abs = Math.abs(n).toLocaleString("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  return n >= 0 ? `+$${abs}` : `-$${abs}`;
}

export function fmtCompactUsd(n: number): string {
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `$${(n / 1_000).toFixed(0)}k`;
  return `$${n.toFixed(0)}`;
}

export function fmtPct(frac: number, decimals = 1): string {
  return `${(frac * 100).toFixed(decimals)}%`;
}
