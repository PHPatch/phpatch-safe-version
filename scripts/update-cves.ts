/**
 * Writes data/cve-recent.json: WordPress plugin records from the public CVE List
 * published in the last 90 days.
 * Usage: node --experimental-strip-types scripts/update-cves.ts <cvelistV5 folder>
 */
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { readCve } from "../lib/cve.ts";
import type { CveRecord } from "../lib/cve.ts";

const DAYS = 90;
const root = process.argv[2];
if (!root) throw new Error("Give the path of a cvelistV5 checkout.");
const since = new Date(Date.now() - DAYS * 86_400_000).toISOString().slice(0, 10);
const records: CveRecord[] = [];
let newest = "";
for (const year of readdirSync(join(root, "cves")).filter((d) => /^\d{4}$/.test(d)))
  for (const group of readdirSync(join(root, "cves", year)))
    for (const file of readdirSync(join(root, "cves", year, group))) {
      const text = readFileSync(join(root, "cves", year, group, file), "utf8");
      const at = /"dateUpdated": "([^"]+)"/.exec(text)?.[1] ?? "";
      if (at > newest) newest = at;
      if (!/wordpress/i.test(text)) continue;
      records.push(...readCve(JSON.parse(text)).filter((r) => (r.published ?? "") >= since));
    }
if (records.length < 200) throw new Error(`Only ${records.length} recent plugin records; refusing to publish that.`);
records.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
const asOf = new Date(newest).toISOString();
writeFileSync(
  new URL("../data/cve-recent.json", import.meta.url),
  `{"asOf":${JSON.stringify(asOf)},"records":[\n${records.map((r) => JSON.stringify(r)).join(",\n")}\n]}\n`,
);
console.log(`${records.length} recent plugin records, CVE List as of ${asOf}.`);
