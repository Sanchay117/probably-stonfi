// Turns a plain-English user rule into a strict typed Policy for STON.fi V2 pools.
// Deterministic parser handles common phrasings locally with zero API key needed.
import { z } from "zod/v4";
import type { Policy, PoolCurve, StonPoolSnapshot } from "./types";

export const ALL_CURVES: PoolCurve[] = [
  "constant_product",
  "weighted_constant_product",
  "weighted_stable_swap",
  "stable_swap",
];

export const DEFAULT_POLICY_RULE =
  "Sit out if any pool moves more than 6% in an hour, TVL at least $100k, skip zero-fee pools, at most 1 move a day, $1,000.";

export const RuleInputSchema = z.object({
  rule: z.string().trim().min(1).max(400),
});

const WORD_NUMS: Record<string, string> = {
  one: "1",
  two: "2",
  three: "3",
  four: "4",
  five: "5",
  six: "6",
  seven: "7",
  eight: "8",
  ten: "10",
};

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

const POOL_PATTERNS: Array<{ id: string; re: RegExp; negWord: string }> = [
  { id: "usdt-gram", re: /usd[t₮]\/(?:gram|ton)|(?:gram|ton)\/usd[t₮]/, negWord: "(?:usd[t₮]\\/(?:gram|ton)|(?:gram|ton)\\/usd[t₮])" },
  { id: "ston-usdt", re: /ston\/usd[t₮]|usd[t₮]\/ston|\bston\s+pool\b/, negWord: "ston\\/usd[t₮]" },
  { id: "gram-tston", re: /(?:gram|ton)\/tston|tston\/(?:gram|ton)/, negWord: "(?:gram|ton)\\/tston" },
  { id: "gram-ston", re: /(?:gram|ton)\/ston|ston\/(?:gram|ton)/, negWord: "(?:gram|ton)\\/ston" },
  { id: "storm-gram", re: /\bstorm\b/, negWord: "storm" },
  { id: "usdt-tston", re: /usd[t₮]\/tston|tston\/usd[t₮]/, negWord: "usd[t₮]\\/tston" },
  { id: "usde-usdt", re: /\busde\b/, negWord: "usde" },
  { id: "evaa-usdt", re: /\bevaa\b/, negWord: "evaa" },
];

export function parsePlainRule(text: string, pools: StonPoolSnapshot[]): { policy: Policy; understood: string; ignored: string[] } {
  const allIds = pools.map((p) => p.id);
  const t = text
    .toLowerCase()
    .replace(/[−–—]/g, "-")
    .replace(/\b(one|two|three|four|five|six|seven|eight|ten)\b/g, (w) => WORD_NUMS[w]);

  const ignored: string[] = [];

  // 1. Capital (strip TVL/liquidity clauses first so "TVL at least $100k" never gets read as capital!)
  const tNoTvl = t
    .replace(/(?:tvl|liquidity)\s*(?:at least|>=|>|over|above)?\s*\$?\s*\d+(?:\.\d+)?\s*[km]?\b/g, " ")
    .replace(/(?:at least|min(?:imum)?|over|above|>)\s*\$?\s*\d+(?:\.\d+)?\s*[km]?\s*(?:tvl|liquidity)\b/g, " ");
  const num = (re: RegExp, src = t) => {
    const m = src.match(re);
    return m ? Number(m[1].replace(/,/g, "")) : null;
  };
  const capK = num(/\$\s*(\d+(?:\.\d+)?)\s*k\b/, tNoTvl);
  const capPlain =
    num(/\$\s*(\d[\d,]*(?:\.\d+)?)/, tNoTvl) ??
    num(/(?:manage|with|put|invest)\s+(\d[\d,]*)\s*(?:usd|usdt|dollars?)/, tNoTvl);
  const capitalUsd = Math.round(clamp(capK !== null ? capK * 1000 : capPlain ?? 1000, 100, 1_000_000));

  // 2. Curve filters
  let allowedCurves: PoolCurve[] = [...ALL_CURVES];
  const wantsOnlyStable =
    /\b(?:only|just)\s+(?:stable|stableswap|wstable|correlated|low[- ]?il)/.test(t) ||
    /\b(?:no|avoid|skip)\s+(?:volatile|50\/50|constant[- ]?product|cpi)\b/.test(t);
  const wantsWeightedOrStable = /\b(?:only|just)\s+(?:weighted|stableswap|wstable)\b/.test(t) || /weighted\s+(?:and|or)\s+stable/.test(t);

  if (wantsWeightedOrStable) {
    allowedCurves = ["weighted_constant_product", "weighted_stable_swap", "stable_swap"];
  } else if (wantsOnlyStable) {
    allowedCurves = ["weighted_stable_swap", "stable_swap"];
  }

  // 3. Explicit pool inclusions / exclusions
  const mentioned = POOL_PATTERNS.filter((p) => p.re.test(t)).map((p) => p.id);
  const excluded = POOL_PATTERNS.filter((p) =>
    new RegExp(`(?:no|not|never|avoid|skip|without|except|stay out of)[^.,;]{0,28}${p.negWord}`).test(t),
  ).map((p) => p.id);

  const neverLp = /never\s+(?:lp|provide liquidity)|don't\s+(?:lp|provide)|no liquidity at all/.test(t);
  let allowedPoolIds: string[];
  if (neverLp) {
    allowedPoolIds = [];
  } else if (mentioned.length > 0 && mentioned.length > excluded.length && !(excluded.length > 0 && !/\b(only|just)\b/.test(t))) {
    allowedPoolIds = mentioned.filter((id) => !excluded.includes(id));
  } else {
    allowedPoolIds = allIds.filter((id) => !excluded.includes(id));
  }

  // Zero-fee filter
  if (/(?:skip|no|avoid)\s+(?:zero[- ]?fee|0%?\s*fee)/.test(t)) {
    allowedPoolIds = allowedPoolIds.filter((id) => {
      const p = pools.find((x) => x.id === id);
      return !p || p.lpFeeBps > 0;
    });
  }

  // ILP-only filter
  if (/\b(?:only|just)\s+(?:ilp|il[- ]?protected|protected)\b/.test(t)) {
    allowedPoolIds = pools.filter((p) => p.hasIlp).map((p) => p.id);
  }

  // 4. Farms toggle
  const ignoreFarms =
    /(?:ignore|no|without|exclude|skip)\s+(?:farm|farming|reward|incentive)s?/.test(t) ||
    /\breal\s+(?:swap\s+)?fees?\s+only\b|\bswap\s+fees?\s+only\b/.test(t);
  const includeFarms = !ignoreFarms;

  // 5. Minimum TVL
  const minTvlK =
    num(/(?:at least|min(?:imum)?|over|above|>)\s*\$?\s*(\d+(?:\.\d+)?)\s*k\s*(?:tvl|liquidity)?/) ??
    num(/(?:tvl|liquidity)\s*(?:at least|>=|>|over|above)\s*\$?\s*(\d+(?:\.\d+)?)\s*k\b/);
  const minTvlM =
    num(/(?:at least|min(?:imum)?|over|above|>)\s*\$?\s*(\d+(?:\.\d+)?)\s*m\s*(?:tvl|liquidity)?/) ??
    num(/(?:tvl|liquidity)\s*(?:at least|>=|>|over|above)\s*\$?\s*(\d+(?:\.\d+)?)\s*m\b/);
  const minTvlUsd = minTvlM !== null ? minTvlM * 1_000_000 : minTvlK !== null ? minTvlK * 1000 : 0;

  // 6. Volatility brake (hourly GRAM move %)
  const brake =
    num(/(?:sit out|pull out|exit|step out|stop)[^.;]*?(?:more than|over|above|by|beyond|>)\s*(\d+(?:\.\d+)?)\s*%/) ??
    num(/(?:moves?|swings?|drops?|falls?|jumps?)\s*(?:more than|over|above|>)\s*(\d+(?:\.\d+)?)\s*%[^.;]*(?:sit out|pull out|exit)/);
  const sitOutIfHourMovePct = brake !== null && brake > 0 ? clamp(brake, 0.25, 25) : null;

  // 7. Max moves per day
  const moves =
    /once a day/.test(t)
      ? 1
      : /twice a day/.test(t)
        ? 2
        : num(/(?:at most|max(?:imum)?|no more than)?\s*(\d+)\s*(?:moves?|rebalances?|changes?|trades?)\s*(?:a|per|each)\s*day/);
  const maxMovesPerDay = Math.round(clamp(moves ?? 3, 0, 12));

  // 8. Always stay in
  const stayIn = /\balways (?:be |stay |keep (?:it |my money |liquidity )?)?in\b|\bnever sit(?:ting)? out\b|\bwhatever happens\b/.test(t);

  // Flag obvious unsupported phrases transparently (honesty principle!)
  if (/stop[- ]?loss|take[- ]?profit/.test(t)) ignored.push("price stop-loss / take-profit target");
  if (/\b(?:leverage|borrow|perp|short)\b/.test(t)) ignored.push("leverage / perpetuals");

  const policy: Policy = {
    rule: text.trim().slice(0, 400),
    capitalUsd,
    allowedPoolIds,
    allowedCurves,
    includeFarms,
    minTvlUsd,
    sitOutIfHourMovePct,
    maxMovesPerDay,
    stayIn,
    confidenceMin: 0.65,
    paybackMaxHours: 120,
  };

  return { policy, understood: describePolicy(policy, pools), ignored };
}

export function describePolicy(p: Policy, pools: StonPoolSnapshot[]): string {
  const active = pools.filter(
    (pool) =>
      p.allowedPoolIds.includes(pool.id) &&
      p.allowedCurves.includes(pool.curve) &&
      pool.tvlUsd >= p.minTvlUsd,
  );
  if (active.length === 0) {
    return `Never enter a pool: stay in plain tokens with $${p.capitalUsd.toLocaleString("en-US")}.`;
  }
  const poolDesc =
    active.length === pools.length
      ? `All ${pools.length} tracked STON.fi V2 pools`
      : active.length <= 3
        ? `Only ${active.map((x) => x.label).join(", ")}`
        : `${active.length} STON.fi V2 pools (${active.slice(0, 3).map((x) => x.label).join(", ")}…)`;
  const farmDesc = p.includeFarms ? "swap fees + active farms" : "real swap fees only (ignoring farms)";
  const brakeDesc =
    p.sitOutIfHourMovePct === null
      ? "no hourly volatility brake"
      : `sit out if GRAM moves >${p.sitOutIfHourMovePct}% in an hour`;
  const stayDesc = p.stayIn ? ", forced to stay in a pool" : "";
  const tvlDesc = p.minTvlUsd > 0 ? `, TVL ≥ $${(p.minTvlUsd / 1000).toFixed(0)}k` : "";
  return `${poolDesc}${tvlDesc}${stayDesc}, scoring ${farmDesc}, max ${p.maxMovesPerDay} move${p.maxMovesPerDay === 1 ? "" : "s"}/day, ${brakeDesc}, with $${p.capitalUsd.toLocaleString("en-US")}.`;
}

export const RULE_PRESETS: Array<{ label: string; rule: string }> = [
  {
    label: "Default (V2 disciplined)",
    rule: DEFAULT_POLICY_RULE,
  },
  {
    label: "No farms — real swap fees only",
    rule: "Ignore farm rewards, real swap fees only, TVL at least $100k, sit out if any pool moves more than 6% in an hour, at most 1 move a day, $1,000.",
  },
  {
    label: "Calm curves only (WStable / Weighted)",
    rule: "Only weighted or stableswap pools, skip zero-fee pools, sit out if any pool moves more than 6% in an hour, at most 1 move a day, $1,000.",
  },
  {
    label: "Test $5,000 ILP cap on STON/USD₮",
    rule: "Only STON/USD₮ or USD₮/GRAM, manage $5,000, at most 1 move a day.",
  },
  {
    label: "Over-trading trap (2.5% tight brake)",
    rule: "Sit out if any pool moves more than 2.5% in an hour, TVL at least $100k, at most 3 moves a day, $1,000.",
  },
];
