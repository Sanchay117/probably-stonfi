export type PoolCurve =
  | "constant_product"
  | "weighted_constant_product"
  | "weighted_stable_swap"
  | "stable_swap";

export type PoolLpSim = {
  priceImpact: number;
  estimatedLpUnits: string;
  routerType: string;
  routerVersion: string;
};

export type StonPoolSnapshot = {
  id: string;
  label: string;
  address: string;
  token0Symbol: string;
  token1Symbol: string;
  token0Address: string;
  token1Address: string;
  token0Decimals: number;
  token1Decimals: number;
  curve: PoolCurve;
  w0: number;
  hasIlp: boolean;
  routerAddress: string;
  tvlUsd: number;
  volume24hUsd: number;
  lpFeeBps: number;
  protocolFeeBps: number;
  apy1d: number;
  apy7d: number;
  apy30d: number;
  farmApy: number;
  farmLockedUsd: number;
  farmMinter: string | null;
  tags: string[];
  lpSim: PoolLpSim | null;
  // [timestampSec, open, high, low, close, volumeUsd]
  candles: Array<[number, number, number, number, number, number]>;
};

export type StonSnapshot = {
  fetchedAt: string;
  gramPriceUsd: number;
  measuredSwapGasGram: number;
  measuredMoveGasUsd: number;
  swapSimSample: {
    offer: string;
    askGram: number;
    feePercent: number;
    priceImpact: number;
    routerAddress: string;
  };
  pools: StonPoolSnapshot[];
};

export type Policy = {
  rule: string;
  capitalUsd: number;
  allowedPoolIds: string[];
  allowedCurves: PoolCurve[];
  includeFarms: boolean;
  minTvlUsd: number;
  sitOutIfHourMovePct: number | null;
  maxMovesPerDay: number;
  stayIn: boolean;
  confidenceMin: number; // default 0.65
  paybackMaxHours: number; // default 48
};

export type CheckResult = {
  name: string;
  passed: boolean;
  detail: string;
};

export type PeakTuple = [id: string, prob: number, meanHourlyUsd: number, stderrHourlyUsd: number];

export type DecisionRow = {
  t: number;
  arm: string; // pool id or "out"
  action: "hold" | "move" | "sit_out";
  bestArm: string;
  prob: number;
  probs: Record<string, number>;
  top: PeakTuple[];
  hourEdgeUsd: number;
  cumEdgeUsd: number;
  gramMovePct: number;
  reason: string;
  checks: CheckResult[];
};

export type PoolBreakdown = {
  id: string;
  label: string;
  address: string;
  curve: PoolCurve;
  w0: number;
  tvlUsd: number;
  volume24hUsd: number;
  lpFeeBps: number;
  protocolFeeBps: number;
  headlineApy30d: number;
  farmApy: number;
  hasIlp: boolean;
  ilpEffectiveCapPct: number;
  edgeUsd: number;
  feesUsd: number;
  farmUsd: number;
  ilUsd: number; // negative number
  ilpOffsetUsd: number; // positive offset if STON/USDt V2
  entryCostUsd: number;
  maxHourMovePct: number;
  periodPriceChangePct: number;
  probNow: number;
  meanHourlyEdgeUsd: number;
  stderrHourlyEdgeUsd: number;
};

export type ReplayResult = {
  fetchedAt: string;
  policy: Policy;
  understood: string;
  ignored: string[];
  hoursEvaluated: number;
  warmupHours: number;
  startT: number;
  endT: number;
  agentTotalUsd: number;
  bestStaticPool: { id: string; label: string; totalUsd: number };
  worstStaticPool: { id: string; label: string; totalUsd: number };
  moves: number;
  hoursOut: number;
  hoursByArm: Record<string, number>;
  series: {
    t: number[];
    agent: number[];
    pools: Record<string, number[]>;
  };
  breakdown: PoolBreakdown[];
  now: DecisionRow;
  recentLog: DecisionRow[];
};
