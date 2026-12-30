import assert from "node:assert/strict";
import { test } from "node:test";
import { byNeed } from "../lib/rank.ts";

test("a site with an open hole comes before one that was fixed, however long that one had it", () => {
  const rows = [
    { id: 1, name: "Fixed", open: 0, days: 28 },
    { id: 2, name: "Open, new", open: 1, days: 0 },
    { id: 3, name: "Never hit", open: 0, days: 0 },
    { id: 4, name: "Open, older", open: 2, days: 12 },
  ];
  assert.deepEqual([...rows].sort(byNeed).map((r) => r.name), ["Open, older", "Open, new", "Fixed", "Never hit"]);
});
