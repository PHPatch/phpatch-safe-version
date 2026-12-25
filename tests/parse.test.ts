import assert from "node:assert/strict";
import test from "node:test";
import { parseInput } from "../lib/parse.ts";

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

test("junk does not throw", () => {
  for (const s of ["", "\n\n", "{", "[1,null,{}]", "|||", "<script>alert(1)</script>", "🙂 1.0", "__proto__ 1", "constructor 1.0"]) parseInput(s);
});
