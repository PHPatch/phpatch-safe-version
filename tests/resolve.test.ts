import assert from "node:assert/strict";
import test from "node:test";
import { compileFeed } from "../lib/compile.ts";
import { addRecentCves } from "../lib/cve.ts";
import { analyse } from "../lib/analyse.ts";
import { popularNames } from "../lib/popular.ts";
import { resolveName } from "../lib/resolve.ts";
import type { NameTables } from "../lib/resolve.ts";
import { shardOf } from "../lib/shard.ts";

// The names in the vulnerability data, as they were on December 26, 2026.
const recorded = {
  "disable comments": ["disable-comments-rb"], "wp rocket": ["wp-rocket"], "gravity forms": ["gravityforms"], "twin gallery": ["twin-gallery-a", "twin-gallery-b"],
};
const POPULAR = [
  { slug: "classic-editor", title: "Classic Editor" },
  { slug: "disable-comments", title: "Disable Comments – Remove Comments & Stop Spam [Multi-Site Support]" },
  { slug: "disable-comments-rb", title: "Disable Comments" },
  { slug: "swatches-pro", title: "Variation Swatches – For Shops" }, { slug: "variation-swatches", title: "Variation Swatches" },
  { slug: "sg-cachepress", title: "Speed Optimizer – The All-In-One Performance-Boosting Plugin" },
  { slug: "redirection", title: "Redirection" },
  { slug: "woocommerce-payments", title: "WooPayments: Integrated WooCommerce Payments" },
  { slug: "big-forms", title: "Forms Kit – Contact" }, { slug: "other-forms", title: "Forms Kit – Survey" },
];
const full: NameTables = { popular: popularNames(POPULAR), recorded };
const bare: NameTables = { popular: {}, recorded };

/** WordPress.org, holding only these plugins. */
function directory(plugins: Record<string, string>) {
  return (async (url: string) => {
    const q = new URL(url).searchParams;
    const slug = q.get("request[slug]");
    if (slug) return new Response(JSON.stringify(plugins[slug] ? { name: plugins[slug], version: "9.0" } : { error: "Plugin not found." }));
    const want = q.get("request[search]")!.toLowerCase();
    return new Response(JSON.stringify({ plugins: Object.entries(plugins).filter(([, t]) => t.toLowerCase().includes(want)).map(([s, name]) => ({ slug: s, name })) }));
  }) as unknown as typeof fetch;
}
const down = (async () => { throw new Error("down"); }) as unknown as typeof fetch;
const yes = () => true;

test("popular plugins are found by name, without asking anyone", async () => {
  for (const [name, slug] of [["Disable Comments", "disable-comments"], ["Speed Optimizer", "sg-cachepress"], ["Classic Editor", "classic-editor"],
    ["Redirection", "redirection"], ["WooPayments", "woocommerce-payments"], ["WooCommerce Stripe Gateway", "woocommerce-gateway-stripe"],
    ["Converter for Media", "webp-converter-for-media"], ["Kadence Security Basic", "better-wp-security"], ["Ultimate Addons for Elementor (UAE)", "header-footer-elementor"]])
    assert.equal(await resolveName(name, full, down, () => false), slug, name);
  assert.equal(await resolveName("Forms Kit", full, down, yes), null, "two plugins share this one");
  assert.equal(await resolveName("Variation Swatches", { ...full, recorded: { "variation swatches": ["variation-swatches"] } }, down, yes), null, "the most used one has another slug");
});

test("a lookalike in the vulnerability data doesn't answer for another plugin", async () => {
  const real = directory({ "disable-comments": "Disable Comments – Remove Comments", "disable-comments-rb": "Disable Comments" });
  assert.equal(await resolveName("Disable Comments", bare, real, yes), "disable-comments");
  // The directory has a different plugin with that exact name.
  assert.equal(await resolveName("Gravity Forms", bare, directory({ "gravity-forms-x": "Gravity Forms" }), yes), null);
  // Nobody else has the name, so the recorded one is right: a paid plugin.
  assert.equal(await resolveName("Gravity Forms", bare, directory({}), yes), "gravityforms");
  assert.equal(await resolveName("Twin Gallery", bare, directory({}), yes), null);
  assert.equal(await resolveName("Ultimate Addons for Elementor", full, directory({}), yes), null);
});

test("without WordPress.org, only a certain name is answered", async () => {
  assert.equal(await resolveName("WP Rocket", bare, down, yes), "wp-rocket");
  assert.equal(await resolveName("Disable  Comments ", bare, (async () => new Response("busy", { status: 503 })) as unknown as typeof fetch, () => false), null);
  assert.equal(await resolveName("Gravity Forms Two", bare, down, yes), null);
});

test("the plus sign and placeholder records", () => {
  const rec = (slug: string, name: string) => ({ id: slug, title: "t", cve: null, cvss: { score: 5, rating: "Medium" },
    software: [{ type: "plugin", slug, name, patched_versions: ["2.6.4"], affected_versions: { x: { from_version: "*", to_version: "2.6.4", to_inclusive: false } } }] });
  const b = compileFeed({ a: rec("classic-editor-addon", "Classic Editor +"), b: rec("unknown-cve-2024-32532-1", "Speed Optimizer") });
  assert.deepEqual(b.names, { "classic editor plus": ["classic-editor-addon"] });
});

test("a CVE record that gives only a name isn't pinned on a lookalike", () => {
  const make = () => compileFeed({ a: { id: "a", title: "t", software: [{ type: "plugin", slug: "disable-comments-rb", name: "Disable Comments", affected_versions: {} }] } }) as Parameters<typeof addRecentCves>[0];
  const [b, plain] = [make(), make()];
  const record = { id: "CVE-2026-1", cve: "CVE-2026-1", slug: null, name: "Disable Comments", title: "t", ranges: [{ from: "*", fromInc: true, to: "1.0.3", toInc: true }],
    patched: ["1.0.4"], severity: "High" as const, score: 7, published: null };
  addRecentCves(b, { asOf: "", records: [record] }, full.popular);
  assert.equal(b.shards.get(shardOf("disable-comments"))!["disable-comments"].vulns[0].cve, "CVE-2026-1");
  addRecentCves(plain, { asOf: "", records: [record] });
  assert.equal(plain.loose!["disable comments"].length, 1, "kept by name when nobody can tell");
});

test("a shared name can show a hole but never says clear", () => {
  const entry = { name: "X", vulns: [{ id: "a", title: "a", ranges: [{ from: "*", fromInc: true, to: "2.0", toInc: false }], patched: ["2.0"], severity: "High" as const, score: 7,
    cve: null, link: "", published: null, informational: false, notices: [] }] };
  assert.equal(analyse({ slug: null, name: "X", version: "1.0" }, null, entry, { status: "missing" }).verdict, "vulnerable");
  assert.equal(analyse({ slug: null, name: "X", version: "2.0" }, null, entry, { status: "missing" }).verdict, "unrecognised");
});
