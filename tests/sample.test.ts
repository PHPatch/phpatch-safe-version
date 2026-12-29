import assert from "node:assert/strict";
import test from "node:test";
import { parseInput } from "../lib/parse.ts";
import { newSince, type SampleClient } from "../lib/sample-view.ts";

const hole = (id: string, published: string, to: string) => ({
  id, title: id, ranges: [{ from: "*", fromInc: true, to, toInc: false }], patched: [to], severity: "High" as const, score: 7,
  cve: id, link: "https://example.com", published, informational: false, notices: [],
});

test("the sample client changes only when a later hole comes out", () => {
  const c: SampleClient = { client: "A", plugin: "P", version: "3.24.2", target: "3.24.4",
    vulns: [hole("old", "2026-11-20", "3.24.4"), hole("a", "2026-12-17", "3.24.4"), hole("b", "2026-12-19T08:00:00Z", "3.24.4")] };
  assert.deepEqual(["2026-12-01", "2026-12-16", "2026-12-17", "2026-12-19"].map((d) => newSince(c, d).length), [0, 0, 1, 2]);
});

test("a word where the version belongs is kept, so the answer can name it", () => {
  assert.deepEqual(parseInput("wp-rocket invalid"), [{ slug: "wp-rocket", name: null, version: null, typed: "invalid" }]);
  assert.equal(parseInput("wp-rocket 3.24.2")[0].typed, undefined);
});
