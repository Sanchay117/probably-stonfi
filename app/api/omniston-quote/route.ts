import { NextResponse } from "next/server";
import { z } from "zod/v4";
import { fetchLiveEntryQuote, FUNDING_SOURCES, type FundingSourceId } from "@/lib/omniston";
import { snapshot } from "@/lib/snapshot";

export const runtime = "nodejs";
export const maxDuration = 30;

const QuoteBodySchema = z.object({
  sourceId: z.enum(["ton-usdt", "base-usdc", "arb-usdc", "tron-usdt"]).default("ton-usdt"),
  poolId: z.string().min(1),
  amountUsd: z.number().min(10).max(100_000).default(1000),
});

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = QuoteBodySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid quote request parameters." }, { status: 400 });
    }
    const pool = snapshot.pools.find((p) => p.id === parsed.data.poolId);
    if (!pool) {
      return NextResponse.json({ error: `Unknown pool: ${parsed.data.poolId}` }, { status: 404 });
    }
    const sourceId = parsed.data.sourceId as FundingSourceId;
    if (!(sourceId in FUNDING_SOURCES)) {
      return NextResponse.json({ error: `Unsupported funding source: ${sourceId}` }, { status: 400 });
    }
    const result = await fetchLiveEntryQuote(sourceId, pool, parsed.data.amountUsd);
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to fetch live quote" },
      { status: 500 },
    );
  }
}
