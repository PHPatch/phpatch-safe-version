import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { analyse } from "../lib/analyse.ts";
import { compileFeed } from "../lib/compile.ts";
import { addRecentCves, readCve } from "../lib/cve.ts";
import type { CveFile } from "../lib/cve.ts";
import { shardOf } from "../lib/shard.ts";

const file: CveFile = JSON.parse(readFileSync(new URL("./fixtures/cve-wp-rocket.json", import.meta.url), "utf8"));

// What Wordfence held for WP Rocket on December 25, 2026: only the critical hole.
const feed = () => ({
  a: {
    id: "a", title: "WP Rocket < 3.24.2 - Unauthenticated Remote Code Execution", cve: "CVE-2026-125812",
    cvss: { score: 9.8, rating: "Critical" }, references: [], informational: false, copyrights: {},
    software: [{
      type: "plugin", name: "WP Rocket", slug: "wp-rocket", patched_versions: ["3.24.2"],
      affected_versions: { x: { from_version: "*", from_inclusive: true, to_version: "3.24.2", to_inclusive: false } },
    }],
  },
});
const check = (built: ReturnType<typeof compileFeed>, version: string) =>
  analyse({ slug: "wp-rocket", name: null, version }, "wp-rocket", built.shards.get(shardOf("wp-rocket"))!["wp-rocket"], { status: "missing" });

test("WP Rocket 3.24.1 needs 3.24.4, which one source alone gets wrong", () => {
  const alone = compileFeed(feed());
  assert.equal(check(alone, "3.24.1").target, "3.24.2");
  const both = compileFeed(feed());
  addRecentCves(both, file);
  const r = check(both, "3.24.1");
  assert.equal(r.target, "3.24.4");
  assert.deepEqual(r.trap, { version: "3.24.2", open: 2 });
  assert.equal(check(both, "3.24.4").verdict, "clear");
});

const record = (over: object = {}, affected: object = {}) => ({
  cveMetadata: { cveId: "CVE-2026-1", state: "PUBLISHED", assignerShortName: "Patchstack", datePublished: "2026-12-20T00:00:00Z" },
  containers: { cna: {
    title: "WordPress Thing plugin <= 1.2 - XSS", descriptions: [{ lang: "en", value: "" }], ...over,
    affected: [{ product: "Thing", packageName: "thing", collectionURL: "https://wordpress.org/plugins",
      versions: [{ version: "n/a", status: "affected", lessThanOrEqual: "1.2", changes: [{ at: "1.3", status: "unaffected" }] }], ...affected }],
  } },
});

test("reads ranges and fixes", () => {
  const [r] = readCve(record());
  assert.deepEqual(r.ranges, [{ from: "*", fromInc: true, to: "1.2", toInc: true }]);
  assert.deepEqual(r.patched, ["1.3"]);
  const [b] = readCve(record({}, { versions: [{ version: "1.0", status: "affected", lessThan: "1.5" }] }));
  assert.deepEqual([b.ranges[0].toInc, b.patched], [false, ["1.5"]]);
});

test("skips themes, rejected records and Wordfence's own", () => {
  assert.equal(readCve(record({ title: "WordPress Thing theme <= 1.2 - XSS" })).length, 0);
  for (const change of [{ state: "REJECTED" }, { assignerShortName: "Wordfence" }]) {
    const r = record();
    Object.assign(r.cveMetadata, change);
    assert.equal(readCve(r).length, 0);
  }
});

test("a hole both sources hold is counted once", () => {
  const built = compileFeed(feed());
  const own = readCve({ ...record({}, { packageName: "wp-rocket" }), cveMetadata: { ...record().cveMetadata, cveId: "CVE-2026-125812" } });
  assert.equal(addRecentCves(built, { asOf: "", records: own }), 0);
});

test("a name without a slug counts only when it is exactly one plugin's", () => {
  const built = compileFeed(feed());
  const byName = (name: string) => readCve(record({}, { packageName: undefined, product: name }));
  assert.equal(addRecentCves(built, { asOf: "", records: byName("Something Else") }), 0);
  assert.equal(addRecentCves(built, { asOf: "", records: byName("WP Rocket") }), 1);
});
