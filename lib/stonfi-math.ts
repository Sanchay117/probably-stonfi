// Pure STON.fi V2 AMM curve math:
// 1. Constant Product (CPI, 50/50)
// 2. Weighted Constant Product (WCPI, e.g., w0 = 0.25 / 0.75)
// 3. Stableswap & Weighted Stableswap (amplified flat curve near peg)
// 4. Official STON.fi Impermanent Loss Protection (STON/USDt V2 only: up to 5.72% IL, max $100/user/mo)

import type { PoolCurve, StonPoolSnapshot } from "./types";

// Official STON.fi ILP program caps for STON/USDt V2
export const STON_ILP_MAX_FRACTION = 0.0572; // corresponds to a 50% token price drop
export const STON_ILP_MAX_USD_PER_USER = 100; // $100/month cap per participant

/**
 * Exact fractional impermanent loss (negative or zero) for a relative price ratio r = P_end / P_start,
 * compared against holding the initial pool weight ratio (w0, 1 - w0).
 */
export function curveImpermanentLoss(r: number, curve: PoolCurve, w0 = 0.5): number {
  if (!Number.isFinite(r) || r <= 0) return 0;
  const w = Math.min(0.95, Math.max(0.05, w0));
  const w1 = 1 - w;

  if (curve === "constant_product") {
    // Standard 50/50 x*y=k: 2*sqrt(r)/(1+r) - 1
    return (2 * Math.sqrt(r)) / (1 + r) - 1;
  }

  if (curve === "weighted_constant_product") {
    // Generalized Balancer/STON.fi V2 weighted formula: r^w / (w*r + (1-w)) - 1
    return Math.pow(r, w) / (w * r + w1) - 1;
  }

  // Stableswap & Weighted Stableswap:
  // Near peg (small |r - 1|), Curve/WStable pools hold reserves flat with ~0.12x the IL sensitivity
  // of a constant-product pool; on sharp depegs (>5%), divergence approaches weighted CPI.
  const cpiIl = Math.pow(r, w) / (w * r + w1) - 1;
  const dev = Math.abs(r - 1);
  const pegDampener = dev < 0.05 ? 0.15 + (dev / 0.05) * 0.35 : Math.min(1, 0.5 + (dev - 0.05) * 2.5);
  return cpiIl * pegDampener;
}

/**
 * Computes hourly LP fee revenue in USD for a deposit of `capitalUsd`,
 * using real hourly volume, the pool's actual lp_fee (in bps), and pool TVL.
 * Note: STON.fi V2 USDe/USDt has lp_fee = 0 bps (1 bps protocol fee), which accurately returns $0.
 */
export function hourlyFeeUsd(volumeUsd: number, lpFeeBps: number, tvlUsd: number, capitalUsd: number): number {
  if (tvlUsd <= 0 || lpFeeBps <= 0 || volumeUsd <= 0) return 0;
  const feeRate = lpFeeBps / 10_000;
  const poolShare = capitalUsd / (tvlUsd + capitalUsd);
  return volumeUsd * feeRate * poolShare;
}

/**
 * Hourly farming reward in USD from STON.fi operational farm APY (linearized to hourly).
 */
export function hourlyFarmUsd(farmApy: number, capitalUsd: number, includeFarms: boolean): number {
  if (!includeFarms || farmApy <= 0) return 0;
  return (capitalUsd * farmApy) / (365 * 24);
}

/**
 * Effective single-sided entry/rebalance cost in USD for entering `pool` with `capitalUsd`:
 * measured STON.fi V2 gas + live STON.fi V2 simulateLiquidityProvision (Arbitrary) price impact.
 * Note: STON.fi's `price_impact` on single-sided Arbitrary provision already includes the internal
 * rebalance swap fee + pool slippage, so we do not double-count swap fees.
 */
export function estimateMoveCostUsd(pool: StonPoolSnapshot, capitalUsd: number, measuredMoveGasUsd: number): number {
  const baseFeeRate = (pool.lpFeeBps + pool.protocolFeeBps) / 10_000;
  const simImpactRate = pool.lpSim ? pool.lpSim.priceImpact : baseFeeRate * 0.55;
  // Additional linear slippage above $1,000 scales with capital / TVL
  const extraSizeSlippage =
    capitalUsd > 1000 && pool.tvlUsd > 0 ? Math.min(0.04, ((capitalUsd - 1000) / pool.tvlUsd) * 0.5) : 0;
  const effectiveRate = Math.min(0.05, simImpactRate + extraSizeSlippage);
  return Number((measuredMoveGasUsd + capitalUsd * effectiveRate).toFixed(4));
}

/**
 * Effective ILP protection ceiling for STON/USDt V2 at a given capital size.
 * At $1,000: 5.72% ($57.20). At $5,000: capped at $100 -> 2.00%.
 */
export function effectiveIlpCapUsd(hasIlp: boolean, capitalUsd: number): { maxUsd: number; maxPct: number } {
  if (!hasIlp || capitalUsd <= 0) return { maxUsd: 0, maxPct: 0 };
  const pctLimitUsd = capitalUsd * STON_ILP_MAX_FRACTION;
  const maxUsd = Math.min(STON_ILP_MAX_USD_PER_USER, pctLimitUsd);
  return { maxUsd, maxPct: (maxUsd / capitalUsd) * 100 };
}

export function curveShortName(curve: PoolCurve, w0: number): string {
  switch (curve) {
    case "constant_product":
      return "CPI 50/50";
    case "weighted_constant_product":
      return `Weighted ${Math.round(w0 * 100)}/${Math.round((1 - w0) * 100)}`;
    case "weighted_stable_swap":
      return `WStable ${Math.round(w0 * 100)}/${Math.round((1 - w0) * 100)}`;
    case "stable_swap":
      return "Stableswap";
  }
}
