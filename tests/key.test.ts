import assert from "node:assert/strict";
import test from "node:test";
import { cleanKey } from "../lib/key.ts";

test("a pasted key loses its invisible characters", () => {
  assert.equal(cleanKey("\u001b[200~abc123\u001b[201~"), "abc123");
  assert.equal(cleanKey("\u0016abc123\r\n"), "abc123");
  assert.equal(cleanKey("\ufeffabc123\u200b"), "abc123");
  assert.equal(cleanKey("abc123"), "abc123");
});

test("no key means sample data, but a broken key is an error that never shows it", () => {
  assert.equal(cleanKey(undefined), undefined);
  assert.equal(cleanKey(""), undefined);
  assert.throws(() => cleanKey("\u0016"), /no visible characters/);
  assert.throws(() => cleanKey("secret•••"), (e: Error) => /3 characters/.test(e.message) && !e.message.includes("secret"));
});
