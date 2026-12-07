// Discounted Gaussian belief per STON.fi V2 pool + Monte Carlo probability-of-best (Thompson sampling).
// Adapted from Probably's core engine for full-range CPI, weighted WCPI, and WStable pools.

export type Belief = {
  w: number; // discounted hours seen
  s: number; // discounted sum of hourly edge ($ for current capital)
  q: number; // discounted sum of squares
  n: number; // raw count of hours seen
};

// Half-life ~23 hours: recent swap/volatility regimes weigh more than last week's.
export const GAMMA = 0.97;

export const emptyBelief = (): Belief => ({ w: 0, s: 0, q: 0, n: 0 });

export function updateBelief(b: Belief, hourlyEdge: number, gamma = GAMMA): Belief {
  return {
    w: gamma * b.w + 1,
    s: gamma * b.s + hourlyEdge,
    q: gamma * b.q + hourlyEdge * hourlyEdge,
    n: b.n + 1,
  };
}

export function beliefMean(b: Belief): number {
  return b.w > 0 ? b.s / b.w : 0;
}

export function beliefStderr(b: Belief, scaleUsd = 1000): number {
  const s = scaleUsd / 1000;
  const varFloor = (0.01 * s) ** 2;
  const priorW = 2;
  const priorV = (0.35 * s) ** 2;
  if (b.w === 0) return 0.35 * s;
  const m = beliefMean(b);
  const v = Math.max(b.q / b.w - m * m, varFloor);
  return Math.sqrt((v * b.w + priorV * priorW) / (b.w + priorW) / (b.w + priorW));
}

// Seeded Mulberry32 PRNG so identical market data produces identical probabilities.
export function seededRng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function normalDraw(rand: () => number): number {
  const u = Math.max(rand(), 1e-12);
  const v = rand();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

export function probBest(
  beliefs: Record<string, Belief>,
  fixed: Record<string, number>,
  scaleUsd = 1000,
  draws = 4000,
  seed = 17,
): Record<string, number> {
  const ids = [...Object.keys(fixed), ...Object.keys(beliefs)];
  const wins: Record<string, number> = Object.fromEntries(ids.map((id) => [id, 0]));
  const rand = seededRng(seed);
  for (let i = 0; i < draws; i++) {
    let best = "";
    let bestVal = -Infinity;
    for (const id of ids) {
      const val =
        id in fixed
          ? fixed[id]
          : beliefMean(beliefs[id]) + beliefStderr(beliefs[id], scaleUsd) * normalDraw(rand);
      if (val > bestVal) {
        bestVal = val;
        best = id;
      }
    }
    if (best) wins[best]++;
  }
  return Object.fromEntries(ids.map((id) => [id, wins[id] / draws]));
}
