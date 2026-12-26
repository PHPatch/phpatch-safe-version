/**
 * npm run audit: asks the app about every record in data/cve-recent.json, using a
 * version that the record itself calls affected, and counts the answers that miss it.
 * It runs offline, with the CVE List as the only source, and rebuilds data/index/
 * with sample data at the end.
 */
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { check } from "../lib/check.ts";
import { compileFeed } from "../lib/compile.ts";
import { addRecentCves, readRule } from "../lib/cve.ts";
import type { CveFile, CveRecord } from "../lib/cve.ts";
import { inRange } from "../lib/version.ts";

const index = () => execFileSync("npm", ["run", "-s", "index"], { env: { ...process.env, WORDFENCE_API_KEY: "" } });
const file: CveFile = JSON.parse(readFileSync("data/cve-recent.json", "utf8"));

index();
const built = compileFeed({}) as Parameters<typeof addRecentCves>[0];
addRecentCves(built, file);
for (const [id, shard] of built.shards) writeFileSync(`data/index/${id}.json`, JSON.stringify(shard));
writeFileSync("data/index/names.json", JSON.stringify(built.names));
writeFileSync("data/index/loose.json", JSON.stringify(built.loose));

function affected(r: CveRecord): string {
  for (const g of r.ranges.map((x) => readRule(x).range)) {
    if (g.toInc && g.to !== "*") return g.to;
    if (g.fromInc && g.from !== "*") return g.from;
    if (g.to !== "*") return "0.0.1";
  }
  return "1.0";
}

const offline = (async () => { throw new Error("offline"); }) as unknown as typeof fetch;
let right = 0;
let badTarget = 0;
const missed: string[] = [];
for (const r of file.records) {
  const version = affected(r);
  const [a] = (await check([{ slug: r.slug, name: r.slug ? null : r.name, version }], offline)).results;
  if (!a.vulns.some((v) => v.cve === r.cve)) missed.push(`${r.cve} ${r.slug ?? r.name} ${version}: ${a.verdict}`);
  else right++;
  if (a.target && a.vulns.some((v) => v.ranges.some((g) => inRange(a.target!, g)))) badTarget++;
}
index();
console.log(`${file.records.length} records, ${right} right, ${missed.length} missed, ${badTarget} suggested updates still affected.`);
for (const m of missed) console.log(`  ${m}`);
