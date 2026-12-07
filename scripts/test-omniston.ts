import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { fetchLiveEntryQuote, type FundingSourceId } from "../lib/omniston";
import type { StonSnapshot } from "../lib/types";

const dir = path.dirname(fileURLToPath(import.meta.url));
const snap = JSON.parse(
  fs.readFileSync(path.resolve(dir, "..", "data", "stonfi-snapshot.json"), "utf8"),
) as StonSnapshot;

const pool = snap.pools.find((p) => p.id === "usdt-gram")!;
const stormPool = snap.pools.find((p) => p.id === "storm-gram")!;

const tests: Array<[FundingSourceId, typeof pool, number]> = [
  ["ton-usdt", pool, 1000],
  ["ton-usdt", stormPool, 1000],
  ["base-usdc", pool, 1000],
  ["tron-usdt", pool, 1000],
];

for (const [src, p, amt] of tests) {
  const res = await fetchLiveEntryQuote(src, p, amt);
  console.log(`\n[${src} -> ${p.label} ($${amt})]`);
  console.log("  Omniston:", JSON.stringify(res.omniston));
  console.log("  V2 LP Sim:", JSON.stringify(res.v2LpSim));
}
process.exit(0);
