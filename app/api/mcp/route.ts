// Read-only JSON-RPC 2.0 MCP endpoint so external AI agents can query STON.fi V2 pool scores & rules.
import { NextResponse } from "next/server";
import { DEFAULT_POLICY_RULE, parsePlainRule } from "@/lib/rule";
import { runReplay } from "@/lib/replay";
import { snapshot } from "@/lib/snapshot";

const TOOLS = [
  {
    name: "where_now",
    description: "Returns Probably's current STON.fi V2 recommendation, confidence, and 6-check safety gate status.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: "try_rule",
    description: "Evaluates a plain-English LP guardrail rule across 15 days of real STON.fi V2 pool data.",
    inputSchema: {
      type: "object",
      properties: { rule: { type: "string", description: "Plain-English rule (e.g. 'Ignore farms, sit out if GRAM moves >2%')" } },
      required: ["rule"],
    },
  },
  {
    name: "list_stonfi_pools",
    description: "Lists tracked STON.fi V2 pools with curve type, TVL, LP fee bps, active farm APY, and net-vs-hold score.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
  },
];

export async function GET() {
  return NextResponse.json({
    protocol: "MCP JSON-RPC 2.0 (read-only)",
    server: "probably-stonfi-mcp",
    version: "0.1.0",
    tools: TOOLS.map((t) => ({ name: t.name, description: t.description })),
  });
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      jsonrpc?: string;
      id?: string | number | null;
      method?: string;
      params?: { name?: string; arguments?: Record<string, unknown> };
    };
    const id = body.id ?? null;

    if (body.method === "initialize") {
      return NextResponse.json({
        jsonrpc: "2.0",
        id,
        result: {
          protocolVersion: "2024-11-05",
          serverInfo: { name: "probably-stonfi-mcp", version: "0.1.0" },
          capabilities: { tools: {} },
        },
      });
    }

    if (body.method === "tools/list") {
      return NextResponse.json({ jsonrpc: "2.0", id, result: { tools: TOOLS } });
    }

    if (body.method === "tools/call") {
      const toolName = body.params?.name;
      const args = body.params?.arguments || {};

      if (toolName === "where_now") {
        const { policy, understood, ignored } = parsePlainRule(DEFAULT_POLICY_RULE, snapshot.pools);
        const r = runReplay(snapshot, policy, understood, ignored);
        return NextResponse.json({
          jsonrpc: "2.0",
          id,
          result: {
            content: [
              {
                type: "text",
                text: JSON.stringify({
                  fetchedAt: r.fetchedAt,
                  arm: r.now.arm,
                  prob: r.now.prob,
                  reason: r.now.reason,
                  checks: r.now.checks,
                  agentTotalUsd: r.agentTotalUsd,
                }),
              },
            ],
          },
        });
      }

      if (toolName === "try_rule") {
        const ruleText = typeof args.rule === "string" && args.rule.trim() ? args.rule : DEFAULT_POLICY_RULE;
        const { policy, understood, ignored } = parsePlainRule(ruleText, snapshot.pools);
        const r = runReplay(snapshot, policy, understood, ignored);
        return NextResponse.json({
          jsonrpc: "2.0",
          id,
          result: {
            content: [
              {
                type: "text",
                text: JSON.stringify({
                  understood: r.understood,
                  ignored: r.ignored,
                  agentTotalUsd: r.agentTotalUsd,
                  moves: r.moves,
                  hoursOut: r.hoursOut,
                  now: { arm: r.now.arm, prob: r.now.prob, reason: r.now.reason },
                }),
              },
            ],
          },
        });
      }

      if (toolName === "list_stonfi_pools") {
        const { policy, understood, ignored } = parsePlainRule(DEFAULT_POLICY_RULE, snapshot.pools);
        const r = runReplay(snapshot, policy, understood, ignored);
        return NextResponse.json({
          jsonrpc: "2.0",
          id,
          result: {
            content: [{ type: "text", text: JSON.stringify(r.breakdown) }],
          },
        });
      }

      return NextResponse.json({
        jsonrpc: "2.0",
        id,
        error: { code: -32601, message: `Unknown tool: ${String(toolName)}` },
      });
    }

    return NextResponse.json({
      jsonrpc: "2.0",
      id,
      error: { code: -32601, message: `Unsupported method: ${String(body.method)}` },
    });
  } catch (err) {
    return NextResponse.json({
      jsonrpc: "2.0",
      id: null,
      error: { code: -32603, message: err instanceof Error ? err.message : "Internal error" },
    });
  }
}
