import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import test from "node:test";
import { compareVersions, inRange } from "../lib/version.ts";

test("orders the versions that trip up semver", () => {
  assert.equal(compareVersions("1.10", "1.9"), 1);
  assert.equal(compareVersions("5.1.0.1", "5.1.0"), 1);
  assert.equal(compareVersions("3.0-beta2", "3.0"), -1);
  assert.equal(compareVersions("3.0-RC1", "3.0-beta9"), 1);
  assert.equal(compareVersions("1.0", "1.0.0"), -1);
  assert.equal(compareVersions("2.0pl1", "2.0"), 1);
});

// PHP ranks "7.9." below "7.9". Here a stray trailing dot means the same version.
test("a trailing dot is ignored", () => assert.equal(compareVersions("7.9.", "7.9"), 0));

test("range ends", () => {
  const r = { from: "1.0", fromInc: false, to: "2.0", toInc: false };
  assert.deepEqual(["1.0", "1.0.1", "2.0"].map((v) => inRange(v, r)), [false, true, false]);
  assert.ok(inRange("99", { from: "*", fromInc: true, to: "*", toInc: true }));
});

let php = true;
try { execFileSync("php", ["-v"], { stdio: "ignore" }); } catch { php = false; }

test("agrees with PHP's version_compare on 40,000 random pairs", { skip: !php && "php is not installed" }, () => {
  let seed = 7;
  const rnd = (n: number) => (seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) % 65536 % n;
  const tags = ["", "", "", "-beta", "-beta2", "-RC1", "rc2", "a", "b3", "-dev", "pl1", "p", "-alpha.1", "_4", "+7", "-free", "x"];
  const make = () =>
    Array.from({ length: 1 + rnd(4) }, () => String(rnd(3) ? rnd(12) : rnd(2030))).join(".") + tags[rnd(tags.length)] + (rnd(9) ? "" : "." + rnd(5));
  const pairs = Array.from({ length: 40000 }, () => { const a = make(); return [a, rnd(6) ? make() : a + tags[rnd(tags.length)]]; });
  const out = execFileSync("php", ["-r", 'foreach(json_decode(stream_get_contents(STDIN)) as $p) $o[]=version_compare($p[0],$p[1]); echo json_encode($o);'], { input: JSON.stringify(pairs), maxBuffer: 1 << 26 });
  const want = JSON.parse(out.toString()) as number[];
  const bad = pairs.filter((p, i) => compareVersions(p[0], p[1]) !== want[i]);
  assert.deepEqual(bad.slice(0, 5), []);
});
