import assert from "node:assert/strict";
import test from "node:test";
import { ALIASES, aliasSlug } from "../lib/aliases.ts";
import { normaliseName, parseInput } from "../lib/parse.ts";

const brief = (t: string) => parseInput(t).map((i) => [i.slug ?? `name:${i.name}`, i.version]);

test("plain lines in every common style", () => {
  assert.deepEqual(
    brief("akismet 5.3\n- hello-dolly==1.7.2\nwoocommerce, 9.1.0\nseo-tool@v2.0-beta1\ncontact-form-7\nMy Great Plugin 1.2\n# note\nakismet/akismet.php 5.3"),
    [["akismet", "5.3"], ["hello-dolly", "1.7.2"], ["woocommerce", "9.1.0"], ["seo-tool", "2.0-beta1"], ["contact-form-7", null], ["name:My Great Plugin", "1.2"]],
  );
});

test("wp plugin list: table, csv, tabs and json", () => {
  const want = [["akismet", "5.3"], ["hello", "1.7.2"]];
  assert.deepEqual(brief(`+---------+--------+--------+---------+
| name    | status | update | version |
+---------+--------+--------+---------+
| akismet | active | none   | 5.3     |
| hello   | inactive | none | 1.7.2   |
| advanced-cache.php | dropin | none |  |
+---------+--------+--------+---------+`), want);
  assert.deepEqual(brief("name,status,update,version\nakismet,active,none,5.3\nhello,inactive,none,1.7.2"), want);
  assert.deepEqual(brief("name\tstatus\tupdate\tversion\nakismet\tactive\tnone\t5.3\nhello\tinactive\tnone\t1.7.2"), want);
  assert.deepEqual(brief('[{"name":"akismet","status":"active","version":"5.3"},{"name":"hello","version":"1.7.2"}]'), want);
});

test("Site Health reads only the plugin sections", () => {
  assert.deepEqual(brief(`### wp-core ###
version: 7.0
### wp-active-theme ###
Some Theme: version: 1.0
### wp-plugins-active (2) ###

Akismet Anti-spam: version: 5.3, author: Automattic, Auto-updates disabled
Forms: The Plugin: author: (undefined), version: 2.1
### wp-server ###
server: version: 9`), [["name:Akismet Anti-spam", "5.3"], ["name:Forms: The Plugin", "2.1"]]);
});

test("several plugins on one line", () => {
  assert.deepEqual(brief("akismet 5.3, woocommerce 8.0.0"), [["akismet", "5.3"], ["woocommerce", "8.0.0"]]);
  assert.deepEqual(brief("woocommerce, 9.1.0"), [["woocommerce", "9.1.0"]]);
  assert.deepEqual(brief("Forms, Maps 1.2"), [["name:Forms, Maps", "1.2"]]);
});

test("a slug with a word instead of a version still names the plugin", () => {
  assert.deepEqual(brief("wp-rocket invalid"), [["wp-rocket", null]]);
  assert.deepEqual(brief("seo-tool v2.0"), [["seo-tool", "2.0"]]);
});

test("names from Site Health map to the right plugin", () => {
  const text = `### wp-plugins-active (17) ###

Yoast SEO: version: 20.0, author: Team Yoast, Auto-updates disabled
Elementor: version: 3.18.0, author: Elementor.com, Auto-updates disabled
Jetpack: version: 12.0, author: Automattic
WPForms Lite: version: 1.8, author: WPForms
Wordfence Security: version: 7.0, author: Wordfence
UpdraftPlus - Backup/Restore: version: 1.23, author: TeamUpdraft
WP Mail SMTP: version: 3.0, author: WP Mail SMTP
All in One SEO: version: 4.0, author: All in One SEO Team
Rank Math SEO: version: 1.0, author: Rank Math SEO
Ninja Forms: version: 3.6, author: Saturday Drive
Advanced Custom Fields: version: 6.0, author: WP Engine
Site Kit by Google: version: 1.9, author: Google
Really Simple Security: version: 9.0, author: Really Simple Security
Essential Addons for Elementor: version: 5.0, author: WPDeveloper
Elementor Pro: version: 3.18.0, author: Elementor.com
My Elementor Helper: version: 1.0, author: Someone
### wp-server ###`;
  assert.deepEqual(parseInput(text).map((i) => aliasSlug(i.name!)), [
    "wordpress-seo", "elementor", "jetpack", "wpforms-lite", "wordfence", "updraftplus", "wp-mail-smtp",
    "all-in-one-seo-pack", "seo-by-rank-math", "ninja-forms", "advanced-custom-fields", "google-site-kit",
    "really-simple-ssl", "essential-addons-for-elementor-lite", "elementor-pro", null,
  ]);
  const all = Object.values(ALIASES).flat().map(normaliseName);
  assert.equal(new Set(all).size, all.length, "a name must not point to two plugins");
});

test("junk does not throw", () => {
  for (const s of ["", "\n\n", "{", "[1,null,{}]", "|||", "<script>alert(1)</script>", "🙂 1.0", "__proto__ 1", "constructor 1.0"]) parseInput(s);
});
