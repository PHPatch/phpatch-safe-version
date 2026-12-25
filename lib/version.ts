/**
 * A port of PHP's version_compare(), which WordPress itself uses to order plugin
 * versions. Semver libraries disagree with it on real plugin versions such as
 * "1.10", "2.0-beta3" or "5.1.0.1", and a wrong order here means a vulnerable
 * plugin reported as fine. tests/version.test.ts checks this against real PHP.
 */
const FORMS: [string, number][] = [
  ["dev", 0], ["alpha", 1], ["a", 1], ["beta", 2], ["b", 2],
  ["RC", 3], ["rc", 3], ["#", 4], ["pl", 5], ["p", 5],
];

const isDigit = (c: string | undefined) => c !== undefined && c >= "0" && c <= "9";

function rank(part: string): number {
  for (const [name, order] of FORMS) if (part.startsWith(name)) return order;
  return -11;
}

function canonical(v: string): string[] {
  return v
    .replace(/[-_+]/g, ".")
    .replace(/(\d)([^\d.])/g, "$1.$2")
    .replace(/([^\d.])(\d)/g, "$1.$2")
    .split(".")
    .filter((p) => p !== "");
}

function compareInts(a: string, b: string): number {
  const x = a.replace(/^0+(?=\d)/, "");
  const y = b.replace(/^0+(?=\d)/, "");
  if (x.length !== y.length) return x.length < y.length ? -1 : 1;
  return x < y ? -1 : x > y ? 1 : 0;
}

function comparePart(a: string, b: string): number {
  const da = isDigit(a[0]);
  const db = isDigit(b[0]);
  if (da && db) return compareInts(a, b);
  if (!da && !db) return Math.sign(rank(a) - rank(b));
  return da ? Math.sign(rank("#N#") - rank(b)) : Math.sign(rank(a) - rank("#N#"));
}

export function compareVersions(a: string, b: string): number {
  const x = canonical(a);
  const y = canonical(b);
  const n = Math.min(x.length, y.length);
  for (let i = 0; i < n; i++) {
    const c = comparePart(x[i], y[i]);
    if (c) return c;
  }
  if (x.length > n) return isDigit(x[n][0]) ? 1 : compareVersions(x.slice(n).join("."), "#N#");
  if (y.length > n) return isDigit(y[n][0]) ? -1 : compareVersions("#N#", y.slice(n).join("."));
  return 0;
}

export interface Range {
  from: string;
  fromInc: boolean;
  to: string;
  toInc: boolean;
}

/** "*" means any version, but only when it is the whole string (feed rule). */
export function inRange(v: string, r: Range): boolean {
  if (r.from !== "*") {
    const c = compareVersions(v, r.from);
    if (c < 0 || (c === 0 && !r.fromInc)) return false;
  }
  if (r.to !== "*") {
    const c = compareVersions(v, r.to);
    if (c > 0 || (c === 0 && !r.toInc)) return false;
  }
  return true;
}
