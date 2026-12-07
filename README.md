# Probably for STON.fi (Grant Prototype)

An honest, non-custodial LP advisor and one-tap **Omniston cross-chain** entry prototype for **STON.fi V2** pools on The Open Network (TON).

Built as a clean, isolated **Option B grant prototype** for the [STON.fi Grants for Builders](https://stonfi.notion.site/199f2441e97e80c59b15c6a6603789dd) program, adapting the core belief-sampling engine from [`probably-lp-agent`](https://github.com/Sanchay117/probably-lp-agent) natively to STON.fi V2 pool curves and Omniston RFQ cross-chain swaps.

## What Is Live in This Prototype
1. **Real STON.fi V2 Mainnet Data (`api.ston.fi` + 360h OHLCV):**
   - Covers 8 active STON.fi V2 pools across all 4 V2 curves: **Constant Product (CPI 50/50)**, **Weighted Constant Product (25/75)**, **Weighted Stableswap (25/75)**, and **Stableswap**.
   - Incorporates live operational farm APYs (`/v1/farms`), exact STON.fi V2 single-sided entry costs (`POST /v1/liquidity_provision/simulate` in `Arbitrary` mode), measured swap gas (`POST /v1/swap/simulate`), and STON.fi's exact **`STON/USD₮ V2` Impermanent Loss Protection** rule (up to 5.72% IL, capped at `$100/user/month`).
2. **Live Omniston Cross-Chain & Intra-TON RFQ Quotes (`wss://omni-ws.ston.fi`):**
   - Uses `@ston-fi/omniston-sdk` directly in `/api/omniston-quote` to stream live binding quotes from Omniston resolvers (`Omniston`, `Arbiter`) across **TON USD₮**, **Base USDC**, **Arbitrum USDC**, and **TRON USDT (TRC-20)** chained into live STON.fi V2 single-sided liquidity deposit previews.
3. **Interactive Plain-English Rule Engine & Read-Only MCP (`/api/mcp`):**
   - Users test natural-language safety rules (`POST /api/try-rule`) against 12 out-of-sample days of real TON mainnet pool history.
   - Read-only JSON-RPC 2.0 MCP endpoint at `/api/mcp` (`where_now`, `try_rule`, `list_stonfi_pools`).

## Running Locally
```bash
npm install
npm run dev
```

Refresh the 15-day STON.fi V2 snapshot from live mainnet APIs:
```bash
npm run sync:data
```

Verify the math engine and presets:
```bash
npm run test:engine
```
