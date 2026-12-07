/**
 * Fetches live STON.fi V2 pools, active farms, live swap/LP simulation costs,
 * and 15 days of real hourly OHLCV + volume from GeckoTerminal for TON mainnet.
 * Saves a reproducible snapshot to data/stonfi-snapshot.json.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export type PoolCurve = "constant_product" | "weighted_constant_product" | "weighted_stable_swap" | "stable_swap";

export type PoolDef = {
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
  w0: number; // weight of token0 (0.5 for standard CPI; 0.25 for STON.fi weighted pools)
  hasIlp: boolean; // true ONLY for STON/USDt V2
};

// Native TON/GRAM address on STON.fi (Toncoin ticker rebranded to GRAM in June 2026)
export const NATIVE_GRAM = "EQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAM9c";
export const USDT_TON = "EQCxE6mUtQJKFnGfaROTKOt1lZbDiiX1kCixRv7Nw2Id_sDs";
export const STON_TOKEN = "EQA2kCVNwVsil2EM2mB0SkXytxCqQjS4mttjDpnXmwG9T6bO";
export const TSTON_TOKEN = "EQC98_qAmNEptUtPc7W6xdHh_ZHrBUFpw5Ft_IzNU20QAJav";
export const STORM_TOKEN = "EQBsosmcZrD6FHijA7qWGLw5wo_aH8UN435hi935jJ_STORM";
export const USDE_TOKEN = "EQAIb6KmdfdDR7CN1GBqVJuP25iCnLKCvBlJ07Evuu2dzP5f";
export const EVAA_TOKEN = "EQBKMfjX_a_dsOLm-juxyVZytFP7_KKnzGv6J01kGc72gVBp";

export const TRACKED_POOLS: PoolDef[] = [
  {
    id: "usdt-gram",
    label: "USD₮/GRAM",
    address: "EQCGScrZe1xbyWqWDvdI6mzP-GAcAWFv6ZXuaJOuSqemxku4",
    token0Symbol: "USD₮",
    token1Symbol: "GRAM",
    token0Address: USDT_TON,
    token1Address: NATIVE_GRAM,
    token0Decimals: 6,
    token1Decimals: 9,
    curve: "constant_product",
    w0: 0.5,
    hasIlp: false,
  },
  {
    id: "ston-usdt",
    label: "STON/USD₮",
    address: "EQBbsMjyLRj-xJE4eqMbtgABvPq34TF_hwiAGEAUGUb5sNGO",
    token0Symbol: "STON",
    token1Symbol: "USD₮",
    token0Address: STON_TOKEN,
    token1Address: USDT_TON,
    token0Decimals: 9,
    token1Decimals: 6,
    curve: "constant_product",
    w0: 0.5,
    hasIlp: true,
  },
  {
    id: "gram-tston",
    label: "GRAM/tsTON",
    address: "EQBjiBVhFLQVCMS8mKMA3gS823m9Xeu9aXiZUYD4TP8GDvui",
    token0Symbol: "GRAM",
    token1Symbol: "tsTON",
    token0Address: NATIVE_GRAM,
    token1Address: TSTON_TOKEN,
    token0Decimals: 9,
    token1Decimals: 9,
    curve: "weighted_stable_swap",
    w0: 0.25,
    hasIlp: false,
  },
  {
    id: "gram-ston",
    label: "GRAM/STON",
    address: "EQACLNvkL_2D2XBW_XKqGybPRkeb5URZntsEI6vFxzcHC_YK",
    token0Symbol: "GRAM",
    token1Symbol: "STON",
    token0Address: NATIVE_GRAM,
    token1Address: STON_TOKEN,
    token0Decimals: 9,
    token1Decimals: 9,
    curve: "weighted_constant_product",
    w0: 0.25,
    hasIlp: false,
  },
  {
    id: "storm-gram",
    label: "STORM/GRAM",
    address: "EQB95X5u5B7pfri4rtiB4yDkiMh2fssW_2iEOEFKfLmAeqVo",
    token0Symbol: "STORM",
    token1Symbol: "GRAM",
    token0Address: STORM_TOKEN,
    token1Address: NATIVE_GRAM,
    token0Decimals: 9,
    token1Decimals: 9,
    curve: "constant_product",
    w0: 0.5,
    hasIlp: false,
  },
  {
    id: "usdt-tston",
    label: "USD₮/tsTON",
    address: "EQAFtMZmka_ki1em2CeWcYKZiia5IHeHzs2c9ll4cmSAePdX",
    token0Symbol: "USD₮",
    token1Symbol: "tsTON",
    token0Address: USDT_TON,
    token1Address: TSTON_TOKEN,
    token0Decimals: 6,
    token1Decimals: 9,
    curve: "constant_product",
    w0: 0.5,
    hasIlp: false,
  },
  {
    id: "usde-usdt",
    label: "USDe/USD₮",
    address: "EQBSUY4UWGJFAps0KwHY4tpOGqzU41DZhyrT8OuyAWWtnezy",
    token0Symbol: "USDe",
    token1Symbol: "USD₮",
    token0Address: USDE_TOKEN,
    token1Address: USDT_TON,
    token0Decimals: 6,
    token1Decimals: 6,
    curve: "stable_swap",
    w0: 0.5,
    hasIlp: false,
  },
  {
    id: "evaa-usdt",
    label: "EVAA/USD₮",
    address: "EQC-YPTEig9mR51nlw0szLaagrroa4mC1wYmmnOrp-rKzp8P",
    token0Symbol: "EVAA",
    token1Symbol: "USD₮",
    token0Address: EVAA_TOKEN,
    token1Address: USDT_TON,
    token0Decimals: 9,
    token1Decimals: 6,
    curve: "constant_product",
    w0: 0.5,
    hasIlp: false,
  },
];

async function fetchJson<T>(url: string, init?: RequestInit, retries = 3): Promise<T> {
  for (let attempt = 0; attempt <= retries; attempt++) {
    const res = await fetch(url, init);
    if (res.status === 429 && attempt < retries) {
      const waitMs = (attempt + 1) * 8000;
      console.log(`  Rate-limited (429), backing off ${waitMs / 1000}s...`);
      await sleep(waitMs);
      continue;
    }
    if (!res.ok) throw new Error(`${res.status} ${res.statusText} for ${url}`);
    return (await res.json()) as T;
  }
  throw new Error(`Exhausted retries for ${url}`);
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function main() {
  console.log("Fetching live STON.fi V2 pools, active farms, and swap simulation...");

  const farmsRes = await fetchJson<{ farm_list: Array<Record<string, unknown>> }>(
    "https://api.ston.fi/v1/farms",
  );
  const activeFarmByPool = new Map<string, { apy: number; lockedUsd: number; minter: string }>();
  for (const f of farmsRes.farm_list) {
    if (f.status === "operational") {
      const poolAddr = String(f.pool_address);
      const apy = Number(f.apy || 0);
      const existing = activeFarmByPool.get(poolAddr);
      if (!existing || apy > existing.apy) {
        activeFarmByPool.set(poolAddr, {
          apy,
          lockedUsd: Number(f.locked_total_lp_usd || 0),
          minter: String(f.minter_address || ""),
        });
      }
    }
  }

  // Simulate $1,000 USDt -> GRAM swap to measure real STON.fi V2 gas consumption
  const swapSim = await fetchJson<Record<string, unknown>>(
    `https://api.ston.fi/v1/swap/simulate?offer_address=${USDT_TON}&ask_address=${NATIVE_GRAM}&units=1000000000&slippage_tolerance=0.01&dex_v2=true`,
    { method: "POST" },
  );

  const gramPriceUsd = 1 / Number(swapSim.swap_rate || 1.23);
  const gasParams = (swapSim.gas_params || {}) as Record<string, string>;
  const estGasGram = Number(gasParams.estimated_gas_consumption || "60000000") / 1e9;
  // Round-trip move (withdraw + swap + single-sided deposit): ~3x single swap gas + ~0.12% swap impact
  const measuredMoveGasUsd = Number((estGasGram * 3 * gramPriceUsd).toFixed(4));

  const poolsOut = [];

  for (const def of TRACKED_POOLS) {
    console.log(`Fetching pool ${def.label} (${def.address})...`);
    const poolRes = await fetchJson<{ pool: Record<string, unknown> }>(
      `https://api.ston.fi/v1/pools/${def.address}`,
    );
    const p = poolRes.pool;

    // Fetch 360 hours (15 days) of relative token price & hourly USD volume from GeckoTerminal
    // currency=token returns exact relative price ratio between pool pair tokens (what drives AMM IL!)
    await sleep(2500);
    const gtUrl = `https://api.geckoterminal.com/api/v2/networks/ton/pools/${def.address}/ohlcv/hour?limit=360&currency=token`;
    let candles: Array<[number, number, number, number, number, number]> = [];
    try {
      const gt = await fetchJson<{
        data?: { attributes?: { ohlcv_list?: Array<[number, number, number, number, number, number]> } };
      }>(gtUrl);
      candles = (gt.data?.attributes?.ohlcv_list || []).slice().sort((a, b) => a[0] - b[0]);
    } catch (err) {
      console.warn(`GeckoTerminal token-ratio fallback for ${def.label}:`, (err as Error).message);
      await sleep(3000);
      const gtUsd = await fetchJson<{
        data?: { attributes?: { ohlcv_list?: Array<[number, number, number, number, number, number]> } };
      }>(`https://api.geckoterminal.com/api/v2/networks/ton/pools/${def.address}/ohlcv/hour?limit=360`);
      candles = (gtUsd.data?.attributes?.ohlcv_list || []).slice().sort((a, b) => a[0] - b[0]);
    }

    // Live single-sided $1,000 deposit preview via STON.fi V2 simulateLiquidityProvision
    let lpSimSummary: {
      priceImpact: number;
      estimatedLpUnits: string;
      routerType: string;
      routerVersion: string;
    } | null = null;
    try {
      const unitScale = 10 ** def.token0Decimals;
      const units = def.token0Symbol === "USD₮" || def.token0Symbol === "USDe" ? 1000 * unitScale : 100 * unitScale;
      const simUrl = `https://api.ston.fi/v1/liquidity_provision/simulate?pool_address=${def.address}&token_a=${def.token0Address}&token_b=${def.token1Address}&token_a_units=${Math.round(units)}&token_b_units=0&provision_type=Arbitrary&slippage_tolerance=0.01`;
      const lpSim = await fetchJson<Record<string, unknown>>(simUrl, { method: "POST" });
      const routerObj = (lpSim.router || {}) as Record<string, unknown>;
      lpSimSummary = {
        priceImpact: Number(lpSim.price_impact || 0),
        estimatedLpUnits: String(lpSim.estimated_lp_units || "0"),
        routerType: String(routerObj.router_type || def.curve),
        routerVersion: `v${routerObj.major_version ?? 2}.${routerObj.minor_version ?? 2}`,
      };
    } catch (err) {
      console.warn(`LP simulate skipped for ${def.label}:`, (err as Error).message);
    }

    const farm = activeFarmByPool.get(def.address) || null;
    const rawW0 = p.w0 ? Number(p.w0) / 1e18 : def.w0;

    poolsOut.push({
      ...def,
      w0: Number.isFinite(rawW0) && rawW0 > 0 && rawW0 < 1 ? rawW0 : def.w0,
      routerAddress: String(p.router_address || ""),
      tvlUsd: Number(p.lp_total_supply_usd || 0),
      volume24hUsd: Number(p.volume_24h_usd || 0),
      lpFeeBps: Number(p.lp_fee || 0),
      protocolFeeBps: Number(p.protocol_fee || 0),
      apy1d: Number(p.apy_1d || 0),
      apy7d: Number(p.apy_7d || 0),
      apy30d: Number(p.apy_30d || 0),
      farmApy: farm ? farm.apy : 0,
      farmLockedUsd: farm ? farm.lockedUsd : 0,
      farmMinter: farm ? farm.minter : null,
      tags: Array.isArray(p.tags) ? p.tags.map(String) : [],
      lpSim: lpSimSummary,
      // [timestampSec, open, high, low, close, volumeUsd]
      candles,
    });
  }

  const scriptDir = path.dirname(fileURLToPath(import.meta.url));
  const outDir = path.resolve(scriptDir, "..", "data");
  fs.mkdirSync(outDir, { recursive: true });
  const outPath = path.join(outDir, "stonfi-snapshot.json");
  const snapshot = {
    fetchedAt: new Date().toISOString(),
    gramPriceUsd: Number(gramPriceUsd.toFixed(4)),
    measuredSwapGasGram: estGasGram,
    measuredMoveGasUsd,
    swapSimSample: {
      offer: "1,000 USD₮",
      askGram: Number((Number(swapSim.ask_units || 0) / 1e9).toFixed(2)),
      feePercent: Number(swapSim.fee_percent || 0),
      priceImpact: Number(swapSim.price_impact || 0),
      routerAddress: String(swapSim.router_address || ""),
    },
    pools: poolsOut,
  };
  fs.writeFileSync(outPath, JSON.stringify(snapshot, null, 2));
  console.log(`Saved ${poolsOut.length} pools to ${outPath}`);
  for (const p of poolsOut) {
    console.log(
      `  ${p.label.padEnd(12)} ${p.curve.padEnd(25)} TVL $${Math.round(p.tvlUsd).toLocaleString().padStart(9)}  lpFee ${p.lpFeeBps}bps  farm ${(p.farmApy * 100).toFixed(1)}%  candles ${p.candles.length}`,
    );
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
