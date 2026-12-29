import assert from "node:assert/strict";
import test from "node:test";
import { isMajorJump, reportText, totals, tellApart } from "../lib/report.ts";
import type { Result } from "../lib/types.ts";

const base: Result = {
  verdict: "clear", slug: "x", name: "X", version: "1.0", vulns: [], notes: [], target: null, steps: [], trap: null,
  latest: null, lastUpdated: null, directory: "listed", closedReason: null,
};
const vulns = (n: number) => Array.from({ length: n }, () => ({})) as Result["vulns"];
const site: Result[] = [
  { ...base, name: "WP Rocket", version: "3.24.1", verdict: "vulnerable", vulns: vulns(3), target: "3.24.4", trap: { version: "3.24.2", open: 2 } },
  { ...base, name: "Shop", version: "8.0", verdict: "vulnerable", vulns: vulns(1), target: "11.3.1" },
  { ...base, name: "Old", verdict: "vulnerable", vulns: vulns(2) },
  { ...base, name: "Custom", verdict: "unrecognised" },
  base,
];

test("before and after count the same holes", () => {
  assert.deepEqual(totals(site), { plugins: 3, now: 6, firstFix: 4, target: 2 });
});

test("a major update is flagged", () => {
  assert.equal(isMajorJump({ version: "8.0", target: "11.3.1" }), true);
  assert.equal(isMajorJump({ version: "3.24.1", target: "3.24.4" }), false);
});

test("the text report says what to do and what wasn't checked", () => {
  const t = reportText(site, "Example Bakery", "December 26, 2026");
  assert.match(t, /^Plugin security report for Example Bakery\n/);
  assert.match(t, /6 known security holes in 3 of them\. After the updates below: 2, not counting 1 we couldn’t check\./);
  assert.match(t, /WP Rocket 3\.24\.1: 3 known security holes\. Update to 3\.24\.4 or later\. Version 3\.24\.2 isn’t enough: it still has 2\./);
  assert.match(t, /Old 1\.0: 2 known security holes\. No fixed version is known/);
  assert.match(t, /Not checked\n- Custom/);
  assert.match(t, /the other 1\./);
});
test("two plugins with one name are told apart by folder, and nothing else changes", () => {
  const r = (name: string, slug: string) => ({ name, slug });
  assert.deepEqual(tellApart([r("File Manager", "file-manager"), r("File Manager", "wp-file-manager"), r("Akismet", "akismet"), r("Akismet", "akismet")]).map((x) => x.name),
    ["File Manager (file-manager)", "File Manager (wp-file-manager)", "Akismet", "Akismet"]);
});
