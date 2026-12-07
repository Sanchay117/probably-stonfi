import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DEFAULT_POLICY_RULE, parsePlainRule, RULE_PRESETS } from "../lib/rule";
import { runReplay } from "../lib/replay";
import type { StonSnapshot } from "../lib/types";

const dir = path.dirname(fileURLToPath(import.meta.url));
const snap = JSON.parse(
  fs.readFileSync(path.resolve(dir, "..", "data", "stonfi-snapshot.json"), "utf8"),
) as StonSnapshot;

console.log(`Snapshot: ${snap.fetchedAt} | GRAM $${snap.gramPriceUsd} | moveGas $${snap.measuredMoveGasUsd}`);
const def = parsePlainRule(DEFAULT_POLICY_RULE, snap.pools);
const r = runReplay(snap, def.policy, def.understood, def.ignored);

console.log(`\nDefault Replay (${r.hoursEvaluated}h eval, ${r.warmupHours}h warmup):`);
console.log(`  Agent total: $${r.agentTotalUsd} | Moves: ${r.moves} | Hours out: ${r.hoursOut}`);
console.log(`  Now: ${r.now.arm} (${Math.round(r.now.prob * 100)}% sure) — ${r.now.reason}`);
console.log(`  Hours by arm:`, r.hoursByArm);
console.log("\nPool Breakdown ($1,000):");
for (const b of r.breakdown) {
  console.log(
    `  ${b.label.padEnd(11)} ${b.curve.padEnd(25)} edge ${String(b.edgeUsd).padStart(8)} | fees ${String(b.feesUsd).padStart(7)} | farm ${String(b.farmUsd).padStart(6)} | IL ${String(b.ilUsd).padStart(7)} | ILP +${String(b.ilpOffsetUsd).padStart(5)} | cost -${b.entryCostUsd} | dP ${b.periodPriceChangePct}% | pNow ${(b.probNow * 100).toFixed(1)}%`,
  );
}

console.log("\nPresets check:");
for (const preset of RULE_PRESETS) {
  const p = parsePlainRule(preset.rule, snap.pools);
  const pr = runReplay(snap, p.policy, p.understood, p.ignored);
  console.log(`  [${preset.label}] => $${pr.agentTotalUsd} (${pr.moves} moves, ${pr.hoursOut}h out) | now: ${pr.now.arm} (${Math.round(pr.now.prob * 100)}%)`);
}
