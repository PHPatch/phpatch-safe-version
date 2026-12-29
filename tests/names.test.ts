import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { analyse } from "../lib/analyse.ts";
import { compileFeed } from "../lib/compile.ts";
import { merge } from "../lib/check.ts";
import { addRecentCves, readRule } from "../lib/cve.ts";
import type { CveFile } from "../lib/cve.ts";
import { namesOf } from "../lib/names.ts";
import { shardOf } from "../lib/shard.ts";
import type { Vuln } from "../lib/types.ts";

const file: CveFile = JSON.parse(readFileSync(new URL("./fixtures/cve-unnamed.json", import.meta.url), "utf8"));

/** The answer for one plugin when Wordfence holds nothing about it. */
function ask(slug: string, title: string, version: string, latest: string) {
  const built = { shards: new Map(), names: {}, notices: [], plugins: 0, records: 0 } as Parameters<typeof addRecentCves>[0];
  addRecentCves(built, file);
  const own: Vuln[] = built.shards.get(shardOf(slug))?.[slug]?.vulns ?? [];
  const loose = [...namesOf(slug, [title])].flatMap((k) => built.loose![k] ?? []);
  const vulns = [...new Map([...own, ...loose].map((v) => [v.id, v])).values()];
  return analyse({ slug, name: null, version }, slug, vulns.length ? { name: title, vulns } : null, { status: "listed", name: title, latest });
}

// Every wrong answer our own review found on December 26, 2026.
const CASES: [string, string, string, string, string][] = [
  ["ninja-forms", "Ninja Forms – Contact Form Builder with Calculators", "3.15.3", "3.15.7", "3.15.7"],
  ["all-in-one-wp-security-and-firewall", "All-In-One Security (AIOS) – Security and Firewall", "5.4.0", "5.5.0", "5.5.0"],
  ["new-user-approve", "New User Approve", "3.1.0", "3.3.1", "3.3.1"],
  ["redirection", "Redirection", "5.0", "5.8.1", "5.8.1"],
  ["redirection", "Redirection", "5.8.0", "5.8.1", "5.8.1"],
  ["two-factor-authentication", "Two Factor Authentication", "1.14.0", "1.17.0", "1.17.0"],
  ["copy-delete-posts", "Duplicate Post", "1.5.8", "1.5.9", "1.5.9"],
  ["media-library-plus", "Media Library Folders", "8.4.3", "8.4.4", "8.4.4"],
];
for (const [slug, title, version, latest, want] of CASES)
  test(`${slug} ${version} needs ${want}`, () => assert.equal(ask(slug, title, version, latest).target, want));

test("a CVE that covers two plugins reaches both when Wordfence lists only one", () => {
  const built = compileFeed({ w: {
    id: "w", title: "2FA bypass", cve: "CVE-2026-111739", cvss: { score: 7.5, rating: "High" }, references: [], informational: false, copyrights: {},
    software: [{ type: "plugin", name: "Another Plugin", slug: "another-plugin", patched_versions: ["2.0"],
      affected_versions: { x: { from_version: "*", from_inclusive: true, to_version: "2.0", to_inclusive: false } } }],
  } }) as Parameters<typeof addRecentCves>[0];
  addRecentCves(built, file);
  for (const name of ["two factor authentication", "all in one security"])
    assert.ok(built.loose![name].some((v) => v.cve === "CVE-2026-111739"), name);
  assert.equal(built.shards.get(shardOf("another-plugin"))!["another-plugin"].vulns.length, 1);
});

test("when the sources disagree, the later fix counts", () => {
  // Wordfence ended this hole at 5.4.0; the CVE record says it is open until 5.5.0.
  const wordfence: Vuln = { id: "w", title: "2FA bypass", ranges: [{ from: "*", fromInc: true, to: "5.4.0", toInc: true }], patched: ["5.4.1"],
    severity: "Medium", score: 4.3, cve: "CVE-2026-111739", link: "https://example.com", published: null, informational: false, notices: [] };
  const other = (to: string, patched: string[]) => ({ ...wordfence, id: "c", ranges: [{ from: "*", fromInc: true, to, toInc: false }], patched, shared: false, compareOnly: true });
  const answer = (extra: ReturnType<typeof other>[], version: string) =>
    analyse({ slug: "a", name: null, version }, "a", merge({ name: "A", vulns: [wordfence] }, extra, "A"), { status: "listed", latest: "5.5.0" });
  assert.equal(answer([other("5.5.0", ["5.5.0"])], "5.4.0").target, "5.5.0");
  assert.equal(answer([other("5.5.0", ["5.5.0"])], "5.4.0").vulns.length, 1, "still one hole");
  assert.equal(answer([other("5.5.0", ["5.5.0"])], "5.4.9").verdict, "vulnerable");
  assert.equal(answer([other("*", [])], "5.4.9").verdict, "clear", "a record without an end changes nothing");
  assert.equal(merge(null, [other("5.5.0", ["5.5.0"])], "B"), null, "and never spreads to another plugin");
});

test("a similar name is not the same plugin", () => {
  assert.equal(ask("wpcf7-redirect", "Redirection for Contact Form 7", "1.0", "4.0").vulns.some((v) => v.id === "CVE-2026-77330"), false);
  assert.equal(namesOf("best-forms", ["Forms: The Plugin"]).has("forms"), true);
  assert.equal(namesOf("the-plugin", ["Forms: The Plugin"]).has("forms"), false);
});

test("version rules written as text", () => {
  const rule = (s: string) => readRule({ from: s, fromInc: true, to: s, toInc: true });
  assert.deepEqual(rule(">= 2.3.7, < 5.8.1"), { range: { from: "2.3.7", fromInc: true, to: "5.8.1", toInc: false }, fix: "5.8.1" });
  assert.deepEqual(rule("<= 4.0").range, { from: "*", fromInc: true, to: "4.0", toInc: true });
  assert.deepEqual(rule("1.2"), { range: { from: "1.2", fromInc: true, to: "1.2", toInc: true }, fix: null });
});

test("a version nobody released is not called clear", () => {
  assert.equal(ask("redirection", "Redirection", "99.0", "5.8.1").verdict, "odd-version");
  assert.equal(ask("redirection", "Redirection", "5.8.1", "5.8.1").verdict, "clear");
  const paid = (version: string, status: "missing" | "unavailable") => analyse({ slug: "p", name: null, version }, "p", { name: "P", vulns: [{
    id: "a", title: "a", ranges: [{ from: "*", fromInc: true, to: "3.24.4", toInc: false }], patched: ["3.24.4"], severity: "High", score: 7,
    cve: null, link: "https://example.com", published: null, informational: false, notices: [] }] }, { status }).verdict;
  assert.deepEqual([paid("9.9.9", "missing"), paid("9.9.9", "unavailable"), paid("3.25", "missing"), paid("4.0", "missing"), paid("4.0", "unavailable")],
    ["odd-version", "odd-version", "clear", "odd-version", "clear"]);
});

test("no trap advice when no version is known to be clear", () => {
  const v = (id: string, score: number, to: string, patched: string[]): Vuln => ({
    id, title: id, ranges: [{ from: "*", fromInc: true, to, toInc: to === "*" }], patched, severity: "High", score,
    cve: null, link: "https://example.com", published: null, informational: false, notices: [],
  });
  const r = analyse({ slug: "x", name: null, version: "2.9.2" }, "x", { name: "X", vulns: [v("a", 9, "2.9.4", ["2.9.4"]), v("b", 5, "*", [])] }, { status: "listed" });
  assert.deepEqual([r.target, r.trap], [null, null]);
});
