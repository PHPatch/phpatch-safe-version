import assert from "node:assert/strict";
import test from "node:test";
import { emails } from "../lib/alert.ts";
import { command, cronLine, reply, sortReport } from "../lib/feed.ts";
import { daysOpen, linesFor } from "../lib/history.ts";
import { parseInput } from "../lib/parse.ts";
import type { Result } from "../lib/types.ts";

const res = (o: Partial<Result>): Result => ({ verdict: "clear", slug: "a", name: "A", version: "1", vulns: [], notes: [], target: null, steps: [], trap: null, latest: null, lastUpdated: null, directory: "listed", closedReason: null, ...o });
const hole = (id: string) => ({ id, cve: id, title: id, ranges: [], patched: [], severity: "High", score: 7, link: "l", published: "2026-12-17", informational: false, notices: [] }) as Result["vulns"][number];

test("a WP-CLI report is read, without drop-ins", () => {
  const items = parseInput('[{"name":"wp-rocket","version":"3.24.2","status":"active"},{"name":"db.php","version":"","status":"dropin"},{"name":"mine","version":"1.0","status":"must-use"}]');
  assert.deepEqual(items.map((i) => [i.slug, i.version]), [["wp-rocket", "3.24.2"], ["mine", "1.0"]]);
});
test("a plugin we couldn't check still counts as present, so it isn't taken for removed", () => {
  const items = parseInput('[{"name":"a","version":"1"},{"name":"b","version":"2"}]');
  const s = sortReport(items, [res({}), res({ slug: "b", version: "2", directory: "unavailable" })]);
  assert.deepEqual(s.plugins.map((p) => p.slug), ["a"]);
  assert.deepEqual(s.present.sort(), ["a", "b"]);
  assert.equal(s.unmatched, 1);
});
test("the terminal reply names what to move to", () => {
  const r = res({ slug: "wp-rocket", name: "WP Rocket", version: "3.24.2", vulns: [hole("1"), hole("2")], target: "3.24.4" });
  const text = reply({ site: 1, name: "Bluebird Bakery", added: 1, moved: 0, removed: 0 }, [{ slug: "wp-rocket", name: "WP Rocket", version: "3.24.2" }], [r], 0);
  assert.equal(text, "Bluebird Bakery: 1 plugin reported.\n! WP Rocket 3.24.2 has 2 known holes. Move to 3.24.4.\n");
});
test("the command carries only that site's key, and cron spreads the load", () => {
  const key = "003b0000-0000-4000-8000-000000000000";
  assert.match(command("https://app", key), /^wp plugin list .*Bearer 003b0000.*https:\/\/app\/api\/report$/);
  assert.match(cronLine("https://app", key), /^59 \*\/8 \* \* \* cd /);
});

const past = [{ pick_id: 1, version: "3.24.2", known: [], chosen_at: "2026-12-18", until: "2026-12-20", by_site: true }];
const found = [
  { pick_id: 1, version: "3.24.2", hole: "a", title: "Injection", published: "2026-12-17", found_at: "2026-12-18" },
  { pick_id: 1, version: "3.24.2", hole: "b", title: "XSS", published: "2026-12-19", found_at: "2026-12-19" },
];
test("the history says what the site reported, and counts holes that were already public from then", () => {
  const pick = { id: 1, name: "WP Rocket", version: "3.24.4", known: [], chosen_at: "2026-12-20", by_site: true, gone_at: "2026-12-22" };
  assert.deepEqual(linesFor(pick, past, found, "2026-12-29").map((l) => `${l.day} ${l.text}`), [
    "2026-12-18 The site reported WP Rocket 3.24.2. It already had 1 known hole.",
    "2026-12-19 A hole in 3.24.2 was published: XSS",
    "2026-12-20 The site reported 3.24.4, 2 days after the first known hole in 3.24.2. Nothing was known against it.",
    "2026-12-22 The site reported the plugin was gone.",
  ]);
  assert.equal(daysOpen([pick], past, found, "2026-12-29"), 2);
});
test("removing a plugin stops the count, and a plugin that comes back starts a new one", () => {
  const gone = { id: 1, name: "WP Rocket", version: "3.24.2", known: [], chosen_at: "2026-12-18", by_site: true, gone_at: "2026-12-21" };
  assert.equal(daysOpen([gone], [], found, "2026-12-29"), 3);
  assert.equal(linesFor(gone, [], found, "2026-12-29").at(-1)!.text, "The site reported the plugin was gone, 3 days after the first known hole in 3.24.2.");
  const back = { ...gone, version: "3.24.4", chosen_at: "2026-12-25", gone_at: null };
  assert.deepEqual(linesFor(back, [{ ...past[0], until: "2026-12-21" }], found, "2026-12-29").slice(-2).map((l) => l.text), [
    "The site reported the plugin was gone, 3 days after the first known hole in 3.24.2.",
    "The site reported 3.24.4, after a time without the plugin. Nothing was known against it."]);
});
test("emails list holes by date, and don't call old holes new", () => {
  const due = (o: object) => ({ id: 1, email: "a@x.org", stop: "s", site: "Bluebird Bakery", plugin: "WP Rocket", version: "3.24.2", target: "3.24.4", title: "XSS", score: 7.1, published: "2026-12-19", link: "l", ...o });
  const [m] = emails([due({}), due({ id: 2, title: "Injection", published: "2026-12-17" })], "https://app");
  assert.ok(m.text.indexOf("December 17") < m.text.indexOf("December 19"));
  const [old] = emails([due({ fresh: false }), due({ id: 2, fresh: false })], "https://app");
  assert.equal(old.subject, "Bluebird Bakery needs an update");
  assert.match(old.text, /has 2 known holes\. Move to 3\.24\.4/);
});
test("an update on the day the hole came out says so", () => {
  const pick = { id: 1, name: "WP Rocket", version: "3.24.4", known: [], chosen_at: "2026-12-19", by_site: true };
  assert.match(linesFor(pick, [{ ...past[0], chosen_at: "2026-12-19", until: "2026-12-19" }], found, "2026-12-29").at(-1)!.text, /^The site reported 3\.24\.4, the same day as the first known hole in 3\.24\.2\./);
});
