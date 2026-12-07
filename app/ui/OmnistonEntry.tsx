"use client";

import { useState } from "react";
import type { FundingSourceId, LiveEntryQuoteResult } from "@/lib/omniston";

type PoolChoice = { id: string; label: string; curveLabel: string };

const SOURCES: Array<{ id: FundingSourceId; title: string; sub: string }> = [
  { id: "ton-usdt", title: "USD₮ on TON", sub: "Intra-TON Omniston swap" },
  { id: "base-usdc", title: "USDC on Base", sub: "Cross-chain EVM → TON" },
  { id: "arb-usdc", title: "USDC on Arbitrum", sub: "Cross-chain EVM → TON" },
  { id: "tron-usdt", title: "USDT on TRON", sub: "Cross-chain TRC-20 → TON" },
];

export default function OmnistonEntry({
  pools,
  defaultPoolId,
}: {
  pools: PoolChoice[];
  defaultPoolId: string;
}) {
  const [sourceId, setSourceId] = useState<FundingSourceId>("base-usdc");
  const [poolId, setPoolId] = useState<string>(defaultPoolId);
  const [amountUsd, setAmountUsd] = useState<number>(1000);
  const [loading, setLoading] = useState(false);
  const [quote, setQuote] = useState<LiveEntryQuoteResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function fetchQuote() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/omniston-quote", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sourceId, poolId, amountUsd }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Quote failed");
      setQuote(data as LiveEntryQuoteResult);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to fetch live quote");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="omni-grid">
      <div className="card">
        <h3>Live Omniston + STON.fi V2 entry preview</h3>
        <p className="card-sub">
          Calls <code>wss://omni-ws.ston.fi</code> via <code>@ston-fi/omniston-sdk</code> and{" "}
          <code>api.ston.fi/v1/liquidity_provision/simulate</code> live on mainnet.
        </p>

        <div className="field-group">
          <span className="field-label">1. Where your funds sit now</span>
          <div className="source-pills">
            {SOURCES.map((s) => (
              <button
                key={s.id}
                type="button"
                className={`source-pill ${sourceId === s.id ? "is-active" : ""}`}
                onClick={() => setSourceId(s.id)}
              >
                <strong>{s.title}</strong>
                <small>{s.sub}</small>
              </button>
            ))}
          </div>
        </div>

        <div className="field-group">
          <label className="field-label" htmlFor="pool-select">
            2. Target STON.fi V2 pool
          </label>
          <select
            id="pool-select"
            className="select"
            value={poolId}
            onChange={(e) => setPoolId(e.target.value)}
          >
            {pools.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label} ({p.curveLabel})
              </option>
            ))}
          </select>
        </div>

        <div className="field-group">
          <label className="field-label" htmlFor="amt-input">
            3. Amount (USD)
          </label>
          <input
            id="amt-input"
            type="number"
            min={10}
            max={100000}
            step={50}
            className="input-num"
            value={amountUsd}
            onChange={(e) => setAmountUsd(Number(e.target.value) || 100)}
          />
        </div>

        <div className="field-group">
          <button type="button" className="go" style={{ width: "100%" }} onClick={fetchQuote} disabled={loading}>
            {loading ? "Streaming live quote from wss://omni-ws.ston.fi…" : "Fetch live Omniston quote + V2 LP preview"}
          </button>
        </div>
      </div>

      <div className="card">
        <p className="k">Live mainnet quote &amp; V2 simulation</p>
        {!quote && !error && (
          <p className="card-sub" style={{ marginTop: 14 }}>
            Pick any funding chain (TON, Base, Arbitrum, or TRON TRC-20) and click{" "}
            <strong>Fetch live Omniston quote</strong>. You&apos;ll see a real binding RFQ quote from Omniston resolvers
            paired with a live STON.fi V2 single-sided (<code>Arbitrary</code>) liquidity deposit preview.
          </p>
        )}

        {error && <p style={{ marginTop: 14, color: "var(--bad)" }}>{error}</p>}

        {quote && (
          <div className="quote-box" style={{ marginTop: 12 }}>
            <div>
              <span className={`tag ${quote.omniston.live ? "tag-good" : "tag-bad"}`}>
                {quote.omniston.live ? "Live Omniston RFQ" : "Quote unavailable"}
              </span>
              {quote.omniston.settlementKind && (
                <span className="tag tag-teal">
                  {quote.omniston.settlementKind === "order" ? "HTLC Cross-Chain Order" : "Direct TON Swap"}
                </span>
              )}
              {quote.omniston.live ? (
                <p className="quote-big">
                  {quote.omniston.inputHuman} → {quote.omniston.outputHuman}
                </p>
              ) : (
                <p style={{ marginTop: 8, color: "var(--bad)", fontSize: 14 }}>{quote.omniston.error}</p>
              )}
            </div>

            {quote.omniston.live && (
              <div>
                <div className="quote-row">
                  <span>Resolver</span>
                  <strong>{quote.omniston.resolverName}</strong>
                </div>
                <div className="quote-row">
                  <span>Estimated settlement</span>
                  <strong>~{quote.omniston.estimatedDurationSec}s</strong>
                </div>
                <div className="quote-row">
                  <span>Protocol fee</span>
                  <strong>{quote.omniston.protocolFeeHuman}</strong>
                </div>
                <div className="quote-row">
                  <span>Omniston Quote ID</span>
                  <strong>{quote.omniston.quoteId?.slice(0, 22)}…</strong>
                </div>
              </div>
            )}

            <div style={{ marginTop: 8, paddingTop: 12, borderTop: "1px solid var(--hair)" }}>
              <span className={`tag ${quote.v2LpSim.live ? "tag-good" : "tag-bad"}`}>
                STON.fi V2 Single-Sided LP Sim
              </span>
              {quote.v2LpSim.live ? (
                <div style={{ marginTop: 8 }}>
                  <div className="quote-row">
                    <span>Target pool</span>
                    <strong>{quote.targetPool.label}</strong>
                  </div>
                  <div className="quote-row">
                    <span>V2 Router</span>
                    <strong>
                      {quote.v2LpSim.routerType} ({quote.v2LpSim.routerVersion})
                    </strong>
                  </div>
                  <div className="quote-row">
                    <span>Single-sided price impact</span>
                    <strong>{quote.v2LpSim.priceImpactPct}%</strong>
                  </div>
                  <div className="quote-row">
                    <span>Estimated LP units</span>
                    <strong>{Number(quote.v2LpSim.estimatedLpUnits).toLocaleString("en-US")}</strong>
                  </div>
                </div>
              ) : (
                <p style={{ marginTop: 8, color: "var(--bad)", fontSize: 14 }}>{quote.v2LpSim.error}</p>
              )}
            </div>

            <p className="k">
              Non-custodial prototype · Milestone 2 wires TonConnect + EVM/TRON wallet signing · fetched{" "}
              {new Date(quote.fetchedAt).toUTCString()}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
