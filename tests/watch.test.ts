import assert from "node:assert/strict";
import test from "node:test";
import type { Result, Vuln } from "../lib/types.ts";
import { batches, changesFor, knownOn, stopsFor } from "../lib/watch.ts";

const hole = (cve: string, published: string, to: string, toInc = false): Vuln => ({
  id: `id-${cve}`, cve, title: cve, ranges: [{ from: "*", fromInc: true, to, toInc }], patched: [], severity: "High",
  score: 7.1, link: "https://example.com", published, informational: false, notices: [],
});
// WP Rocket's published records.
const rocket = [hole("CVE-2026-125812", "2026-11-23", "3.24.2"), hole("CVE-2026-147313", "2026-12-17", "3.24.4"), hole("CVE-2026-147316", "2026-12-19", "3.24.3", true)];
const base: Result = {
  verdict: "vulnerable", slug: "wp-rocket", name: "WP Rocket", version: "3.24.2", vulns: rocket.slice(1), notes: [], target: "3.24.4",
  steps: [], trap: null, latest: null, lastUpdated: null, directory: "listed", closedReason: null,
};
const pick = { id: 1, owner_id: "a", slug: "wp-rocket", version: "3.24.2", known: [] as string[] };

test("a hole published after the choice is a change", () => {
  const c = changesFor(pick, base)!;
  assert.deepEqual(c.map((x) => [x.hole, x.target]), [["CVE-2026-147313", "3.24.4"], ["CVE-2026-147316", "3.24.4"]]);
});
test("a hole the agency already knew about isn't", () => {
  assert.deepEqual(changesFor({ ...pick, known: ["CVE-2026-147313", "id-CVE-2026-147316"] }, base), []);
});
test("no answer is never reported as fine", () => {
  assert.equal(changesFor(pick, undefined), null);
  assert.equal(changesFor(pick, { ...base, verdict: "unrecognised", vulns: [] }), null);
  assert.equal(changesFor(pick, { ...base, verdict: "clear", vulns: [], directory: "unavailable" }), null);
  assert.deepEqual(changesFor(pick, { ...base, verdict: "clear", vulns: [] }), []);
  assert.equal(changesFor(pick, { ...base, directory: "unavailable" })!.length, 2);
});
test("each plugin and version is asked about once", () => {
  assert.deepEqual(batches([pick, { ...pick, id: 2, owner_id: "b" }, { ...pick, id: 3, version: "3.24.4" }]), ["wp-rocket 3.24.2\nwp-rocket 3.24.4"]);
  assert.equal(batches(Array.from({ length: 401 }, (_, i) => ({ ...pick, version: `1.${i}` }))).length, 3);
});
test("replay counts only what was public that day", () => {
  const at = (v: string, d: string) => knownOn(rocket, v, d).length;
  assert.deepEqual([at("3.24.1", "2026-11-22"), at("3.24.1", "2026-11-23"), at("3.24.2", "2026-11-23"), at("3.24.2", "2026-12-16")], [0, 1, 0, 0]);
  assert.deepEqual([at("3.24.2", "2026-12-17"), at("3.24.2", "2026-12-19"), at("3.24.4", "2026-12-28")], [1, 2, 0]);
});

test("a replay starts the day before the first hole, and stops on each day one came out", () => {
  assert.deepEqual(stopsFor(rocket, "3.24.2", "2026-12-28"), ["2026-12-16", "2026-12-17", "2026-12-19", "2026-12-28"]);
  assert.deepEqual(stopsFor(rocket, "3.24.4", "2026-12-28"), []);
  const undated = { ...rocket[1], published: null };
  assert.deepEqual(stopsFor([undated], "3.24.2", "2026-12-28"), []);
});
