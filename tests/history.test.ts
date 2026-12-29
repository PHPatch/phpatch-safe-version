import assert from "node:assert/strict";
import test from "node:test";
import { emails, type Due } from "../lib/alert.ts";
import { daysOpen, historyText, linesFor } from "../lib/history.ts";
import { actions } from "../lib/report.ts";
import type { Result } from "../lib/types.ts";

const pick = { id: 1, name: "WP Rocket", version: "3.24.4", known: [], chosen_at: "2026-12-20" };
const past = [{ pick_id: 1, version: "3.24.2", known: [], chosen_at: "2026-12-01", until: "2026-12-20" }];
const found = [
  { pick_id: 1, version: "3.24.2", hole: "b", title: "XSS", published: "2026-12-19", found_at: "2026-12-19" },
  { pick_id: 1, version: "3.24.2", hole: "a", title: "Injection", published: "2026-12-17", found_at: "2026-12-18" },
];

test("the history tells what was chosen, what came out and what was done", () => {
  assert.deepEqual(linesFor(pick, past, found, "2026-12-29").map((l) => `${l.day} ${l.text}`), [
    "2026-12-01 Chose WP Rocket 3.24.2. Nothing was known against it.",
    "2026-12-17 A hole in 3.24.2 was published: Injection",
    "2026-12-19 A hole in 3.24.2 was published: XSS",
    "2026-12-20 Moved to 3.24.4, 3 days after the first known hole in 3.24.2. Nothing was known against it.",
  ]);
  assert.equal(daysOpen([pick], past, found, "2026-12-29"), 3);
});
test("a site that hasn't moved keeps counting, and says so", () => {
  const still = { ...pick, version: "3.24.2", chosen_at: "2026-12-01" };
  assert.equal(linesFor(still, [], found, "2026-12-29").at(-1)!.text, "Still on 3.24.2, 12 days so far.");
  assert.equal(daysOpen([still], [], found, "2026-12-29"), 12);
});
test("days when two plugins were open count once", () => {
  const a = { ...pick, version: "3.24.2", chosen_at: "2026-12-01" };
  const b = { id: 2, name: "B", version: "1", known: ["x"], chosen_at: "2026-12-15" };
  assert.equal(daysOpen([a, b], [], found, "2026-12-29"), 14);
  assert.equal(linesFor(b, [], [], "2026-12-29")[0].text, "Chose B 1. It already had 1 known hole.");
});
test("a hole published before the choice counts from the choice", () => {
  const late = { ...pick, version: "3.24.2", chosen_at: "2026-12-18" };
  assert.equal(daysOpen([late], [], found, "2026-12-20"), 2);
});
test("the text version carries its limits", () => {
  const t = historyText("Bluebird Bakery", [{ name: "WP Rocket", lines: linesFor(pick, past, found, "2026-12-29") }], 3, "2026-12-29");
  assert.match(t, /3 days with a known hole/);
  assert.match(t, /doesn’t show whether a site was attacked/);
});

const due = (o: Partial<Due>): Due => ({ id: 1, email: "a@x.org", stop: "s1", site: "Bluebird Bakery", plugin: "WP Rocket", version: "3.24.2", target: "3.24.4",
  title: "XSS", score: 7.1, published: "2026-12-19", link: "https://l", ...o });
test("one email for each agency, with only its own clients", () => {
  const m = emails([due({}), due({ id: 2, title: "Injection" }), due({ id: 3, site: "Oak" }), due({ id: 4, email: "b@x.org", stop: "s2", site: "Secret" })], "https://app");
  assert.deepEqual(m.map((x) => [x.to, x.subject, x.ids, x.stop]), [
    ["a@x.org", "2 client sites stopped being safe", [1, 2, 3], "https://app/stop?t=s1"],
    ["b@x.org", "Secret stopped being safe", [4], "https://app/stop?t=s2"]]);
  assert.doesNotMatch(m[0].text, /Secret|s2/);
  assert.match(m[0].text, /WP Rocket 3\.24\.2 has 2 new known holes\. Move to 3\.24\.4\./);
});
test("a client name can't add lines to an email", () => {
  assert.equal(emails([due({ site: "A\r\nBcc: x@y.z" })], "https://app")[0].subject, "A Bcc: x@y.z stopped being safe");
});
test("the client report names a version that isn't one", () => {
  assert.equal(actions({ verdict: "needs-version", typed: "invalid" } as Result), "Not checked: “invalid” isn’t a version number.");
});
