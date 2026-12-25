/**
 * Terminals can wrap a pasted secret in invisible characters, which make an
 * invalid HTTP header. Returns undefined when no key is set. Errors never
 * contain the key itself.
 */
export function cleanKey(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  const key = raw
    .replace(/\u001b\[[0-9;]*[A-Za-z~]/g, "")
    .replace(/[\s\u0000-\u001f\u007f\u00a0\u200b-\u200f\u2060\ufeff]/g, "");
  if (!key) throw new Error("WORDFENCE_API_KEY is set but holds no visible characters. Set it again.");
  const bad = key.replace(/[\x21-\x7e]/g, "").length;
  if (bad) throw new Error(`WORDFENCE_API_KEY has ${bad} characters that can't be in a key. Set it again.`);
  return key;
}
