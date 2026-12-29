import assert from "node:assert/strict";
import test from "node:test";
import { analyse } from "../lib/analyse.ts";
import { actions, updateTo } from "../lib/report.ts";
import type { Vuln } from "../lib/types.ts";

const hole = (id: string, from: string, to: string, patched: string[], toInc = false): Vuln => ({
  id, title: id, ranges: [{ from, fromInc: true, to, toInc }], patched, severity: "High", score: 7, cve: id,
  link: "https://example.com", published: "2026-12-01", informational: false, notices: [],
});
const ask = (vulns: Vuln[], version = "8.3.0", latest?: string) =>
  analyse({ slug: "p", name: null, version }, "p", { name: "P", vulns }, { status: "listed", latest });

test("a hole above the target limits the advice", () => {
  const r = ask([hole("a", "*", "8.3.7", ["8.3.7"]), hole("b", "8.4.0", "8.4.5", ["8.4.5"])]);
  assert.deepEqual([r.target, r.again, updateTo(r)], ["8.3.7", "8.4.5", "8.3.7, or to 8.4.5 or later"]);
  assert.match(actions(r), /Update to 8\.3\.7, or to 8\.4\.5 or later\./);
});
test("without one, 'or later' stays", () => {
  const r = ask([hole("a", "*", "8.3.7", ["8.3.7"])]);
  assert.deepEqual([r.again, updateTo(r)], [undefined, "8.3.7 or later"]);
});
test("an inclusive end is not clear at that version", () => {
  const r = ask([hole("a", "*", "8.3.7", ["8.3.7"]), hole("b", "8.4.0", "8.4.4", ["8.4.4", "8.5"], true)]);
  assert.equal(r.again, "8.5");
});
test("no fixed version above means stay at the target", () => {
  const r = ask([hole("a", "*", "8.3.7", ["8.3.7"]), hole("b", "8.4.0", "*", [])], "8.3.0", "8.6");
  assert.deepEqual([r.target, r.again], ["8.3.7", null]);
  assert.match(updateTo(r), /exactly, because later versions have known holes/);
});
