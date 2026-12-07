import { NextResponse } from "next/server";
import { parsePlainRule, RuleInputSchema } from "@/lib/rule";
import { runReplay } from "@/lib/replay";
import { snapshot } from "@/lib/snapshot";

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = RuleInputSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Please enter a rule (1 to 400 characters)." }, { status: 400 });
    }
    const { policy, understood, ignored } = parsePlainRule(parsed.data.rule, snapshot.pools);
    const result = runReplay(snapshot, policy, understood, ignored);
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to replay rule" },
      { status: 500 },
    );
  }
}
