import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { analyse } from "../lib/analyse.ts";
import { compileFeed } from "../lib/compile.ts";
import { findSlug, lookup } from "../lib/directory.ts";
import { shardOf } from "../lib/shard.ts";
import { compareVersions, inRange } from "../lib/version.ts";
import type { DirectoryInfo } from "../lib/types.ts";

const feed = JSON.parse(readFileSync(new URL("./fixtures/sample-feed.json", import.meta.url), "utf8"));
const built = compileFeed(feed);
const entry = (slug: string) => built.shards.get(shardOf(slug))?.[slug] ?? null;
const run = (slug: string, version: string | null, dir: DirectoryInfo = { status: "listed" }) =>
  analyse({ slug, name: null, version }, slug, entry(slug), dir);

// [slug, version, verdict, target]
const CASES: [string, string | null, string, string | null][] = [
  ["sample-forms", "5.0", "vulnerable", "5.2.3"],
  ["sample-forms", "5.1.0", "vulnerable", "5.2.3"],
  ["sample-forms", "5.1.1", "vulnerable", "5.2.3"],
  ["sample-forms", "5.2.2", "vulnerable", "5.2.3"],
  ["sample-gallery", "2.9", "vulnerable", "2.10"],
  ["sample-gallery", "2.1", "vulnerable", "2.10"],
  ["sample-backup", "1.0", "vulnerable", null],
  ["sample-shop", "8.0.2", "vulnerable", "8.0.3"],
  ["sample-shop", "8.1.1", "vulnerable", "8.1.2"],
  ["sample-seo", "3.0-RC1", "vulnerable", "3.0"],
  ["sample-forms", "5.2.3", "clear", null],
  ["sample-forms", "6.0", "clear", null],
  ["sample-gallery", "2.10", "minor", null],
  ["sample-gallery", "2.11.1", "minor", null],
  ["sample-shop", "8.0.3", "clear", null],
  ["sample-shop", "8.1.2", "clear", null],
  ["sample-seo", "3.0", "clear", null],
  ["sample-seo", "2.9.9", "clear", null],
  ["never-reported", "1.0", "clear", null],
  ["sample-shop", "9.0", "clear", null],
];

for (const [slug, version, verdict, target] of CASES)
  test(`${slug} ${version}: ${verdict}`, () => {
    const r = run(slug, version);
    assert.equal(r.verdict, verdict);
    assert.equal(r.target, target);
  });

test("the step path shows why the first fix is not enough", () => {
  assert.deepEqual(run("sample-forms", "5.0").steps, [
    { version: "5.0", open: 2 }, { version: "5.1.1", open: 2 }, { version: "5.1.5", open: 1 }, { version: "5.2.3", open: 0 },
  ]);
});

test("warns about the update that only closes the worst hole", () => {
  assert.deepEqual(run("sample-forms", "5.0").trap, { version: "5.1.1", open: 2 });
  assert.equal(run("sample-gallery", "2.9").trap, null);
});

test("informational records never decide the advice, but are still shown", () => {
  const old = run("sample-gallery", "2.9");
  assert.equal(old.target, "2.10");
  assert.equal(old.vulns.length, 1);
  assert.equal(old.notes.length, 1);
  assert.equal(run("sample-gallery", "2.10").notes.length, 1);
});

test("WP Rocket, from its published records", () => {
  const rec = (id: string, score: number, to: string, toInc: boolean, fix: string) => ({
    id, title: id, software: [{ type: "plugin", slug: "wp-rocket", name: "WP Rocket", affected_versions: { a: { from_version: "*", from_inclusive: true, to_version: to, to_inclusive: toInc } }, patched_versions: [fix] }],
    cvss: { score, rating: "High" }, cve: id,
  });
  const b = compileFeed({
    a: rec("CVE-2026-125812", 9.8, "3.24.2", false, "3.24.2"),
    b: rec("CVE-2026-147316", 7.1, "3.24.3", true, "3.24.4"),
    c: rec("CVE-2026-147313", 5.3, "3.24.4", false, "3.24.4"),
  });
  const r = analyse({ slug: "wp-rocket", name: null, version: "3.24.1" }, "wp-rocket", b.shards.get(shardOf("wp-rocket"))!["wp-rocket"], { status: "missing" });
  assert.deepEqual(r.steps, [{ version: "3.24.1", open: 3 }, { version: "3.24.2", open: 2 }, { version: "3.24.4", open: 0 }]);
  assert.deepEqual(r.trap, { version: "3.24.2", open: 2 });
  assert.equal(r.target, "3.24.4");
});

test("says it cannot tell instead of saying clear", () => {
  assert.equal(run("sample-forms", null).verdict, "needs-version");
  assert.equal(run("no-such-plugin", "1.0", { status: "missing" }).verdict, "unrecognised");
  assert.equal(run("no-such-plugin", "1.0", { status: "unavailable" }).verdict, "unrecognised");
  assert.equal(run("gone", "1.0", { status: "closed" }).verdict, "closed");
  assert.equal(run("sample-gallery", "3.0", { status: "closed" }).verdict, "closed");
});

test("ten thousand random plugins: nothing affected is clear, no target is affected", () => {
  let seed = 11;
  const rnd = (n: number) => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) >>> 8) % n;
  const ver = () => `${1 + rnd(3)}.${rnd(12)}${rnd(2) ? "." + rnd(12) : ""}${rnd(8) ? "" : "-beta" + rnd(3)}`;
  for (let i = 0; i < 10000; i++) {
    const vulns = Array.from({ length: 1 + rnd(12) }, () => {
      const [a, b] = [ver(), ver()].sort(compareVersions);
      return {
        id: "x", title: "t", severity: "High" as const, score: 7, cve: null, link: "", published: null, informational: false, notices: [],
        ranges: [{ from: rnd(3) ? "*" : a, fromInc: !!rnd(2), to: rnd(9) ? b : "*", toInc: !!rnd(2) }],
        patched: rnd(5) ? [ver()] : [],
      };
    });
    const v = ver();
    const r = analyse({ slug: "s", name: null, version: v }, "s", { name: "S", vulns }, { status: "listed", latest: ver() });
    const hit = (x: string) => vulns.some((u) => inRange(x, u.ranges[0]));
    assert.equal(r.verdict === "vulnerable", hit(v));
    if (r.target) { assert.ok(!hit(r.target)); assert.ok(compareVersions(r.target, v) > 0); assert.equal(r.steps.at(-1)!.open, 0); }
    assert.ok(r.steps.length <= 6);
    if (r.trap && r.target) assert.ok(r.steps.some((s) => s.version === r.trap!.version));
  }
});

test("a record without ranges counts as affecting every version", () => {
  const b = compileFeed({ a: { id: "a", title: "t", software: [{ type: "plugin", slug: "p", name: "P", affected_versions: {} }] } });
  assert.equal(analyse({ slug: "p", name: null, version: "9" }, "p", b.shards.get(shardOf("p"))!.p, { status: "listed" }).verdict, "vulnerable");
});

const slugOf = async (n: string, f: typeof fetch) => (await findSlug(n, f)).slug;
const reply = (d: unknown) => (async () => new Response(JSON.stringify(d))) as unknown as typeof fetch;
test("reads the directory's three kinds of answer, and survives none", async () => {
  assert.equal((await lookup("t1", reply({ name: "A &#8211; B", version: "5.7.2", last_updated: "2026-12-08 11:33am GMT" }))).name, "A – B");
  assert.deepEqual(await lookup("t2", reply({ error: "closed", name: "Display Widgets", closed: true, reason_text: "Security Issue" })), { status: "closed", name: "Display Widgets", closedReason: "Security Issue" });
  assert.equal((await lookup("t3", reply({ error: "Plugin not found." }))).status, "missing");
  assert.equal((await lookup("t4", (async () => { throw new Error("down"); }) as unknown as typeof fetch)).status, "unavailable");
  assert.equal(await slugOf("Foo", reply({ plugins: [{ name: "Foo", slug: "foo" }, { name: "Foo Pro", slug: "foo-pro" }] })), "foo");
  assert.equal(await slugOf("Foo", reply({ plugins: [{ name: "Foo", slug: "foo" }, { name: "foo", slug: "foo-2" }] })), null);
  assert.equal((await findSlug("Foo", reply({ error: "busy" }))).status, "unavailable");
  // A tagline is fine when the slug agrees; a lookalike with another slug is not.
  assert.equal(await slugOf("Foo Forms", reply({ plugins: [{ name: "Foo Forms &#8211; Contact Form Builder", slug: "foo-forms" }] })), "foo-forms");
  assert.equal(await slugOf("Foo Forms", reply({ plugins: [{ name: "Foo Forms &#8211; Addons", slug: "addons-for-foo-forms" }] })), null);
});
