import { NAME } from "./brand.ts";
import type { Result } from "./types.ts";

const major = (v: string) => Number(/^\d+/.exec(v)?.[0] ?? 0);
export const isMajorJump = (r: Pick<Result, "version" | "target">) =>
  !!r.version && !!r.target && major(r.target) > major(r.version);

/** Known holes on the whole site today, after the usual first fix, and at the versions we name. */
export function totals(results: Result[]) {
  const bad = results.filter((r) => r.verdict === "vulnerable");
  const sum = (f: (r: Result) => number) => bad.reduce((n, r) => n + f(r), 0);
  return {
    plugins: bad.length,
    now: sum((r) => r.vulns.length),
    // The first version that closes a plugin's worst hole. With no trap, that version is already the target.
    firstFix: sum((r) => (r.target ? (r.trap?.open ?? 0) : r.vulns.length)),
    target: sum((r) => (r.target ? 0 : r.vulns.length)),
  };
}

const UNSURE = ["needs-version", "odd-version", "unrecognised"];
/** "0 left" is only true for the plugins we could check. */
export function uncounted(results: Result[]): string {
  const n = results.filter((r) => UNSURE.includes(r.verdict)).length;
  return n ? `, not counting ${n} we couldn’t check` : "";
}

/** The advice in words, true for every version it covers. */
export const updateTo = (r: Pick<Result, "target" | "again">) =>
  r.again === undefined ? `${r.target} or later` : r.again ? `${r.target}, or to ${r.again} or later` : `${r.target} exactly, because later versions have known holes`;

const holes = (n: number) => `${n} known security ${n === 1 ? "hole" : "holes"}`;

/** What a client needs to read: what is wrong, what to do, and what we couldn't check. */
export function actions(r: Result): string {
  switch (r.verdict) {
    case "vulnerable":
      if (!r.target) return `${holes(r.vulns.length)}. No fixed version is known, so turn it off and replace it.`;
      return `${holes(r.vulns.length)}. Update to ${updateTo(r)}.${
        r.trap ? ` Version ${r.trap.version} isn’t enough: it still has ${r.trap.open}.` : ""}${
        isMajorJump(r) ? " This is a major update, so test it on a copy of the site first." : ""}`;
    case "closed":
      return "Removed from WordPress.org. It won’t get updates, so plan to replace it.";
    case "needs-version":
      return r.typed ? `Not checked: “${r.typed}” isn’t a version number.` : "Not checked: its version is missing.";
    case "odd-version":
      return "Not checked: its version doesn’t match a known release.";
    case "unrecognised":
      return "Not checked: we couldn’t tell which plugin this is, or it has no public record.";
    case "minor":
      return "Only low-impact notes are known for this version.";
    default:
      return "Nothing known for this version.";
  }
}

export function reportText(results: Result[], site: string, date: string): string {
  const t = totals(results);
  const need = results.filter((r) => r.verdict === "vulnerable" || r.verdict === "closed");
  const unsure = results.filter((r) => UNSURE.includes(r.verdict));
  const fine = results.length - need.length - unsure.length;
  const line = (r: Result) => `- ${r.name}${r.version ? ` ${r.version}` : ""}: ${actions(r)}`;
  return [
    `Plugin security report${site ? ` for ${site}` : ""}`,
    `Vulnerability data from ${date}`,
    "",
    t.now
      ? `${results.length} plugins checked. ${holes(t.now)} in ${t.plugins} of them. After the updates below: ${t.target}${uncounted(results)}.`
      : `${results.length} plugins checked. No known security holes in the ones we could check.`,
    ...(need.length ? ["", "What to do", ...need.map(line)] : []),
    ...(unsure.length ? ["", "Not checked", ...unsure.map(line)] : []),
    ...(fine ? ["", `Nothing significant is known for the other ${fine}.`] : []),
    "",
    "This covers published plugin vulnerabilities only. “Nothing known” isn’t proof that a plugin is safe.",
    `Made with ${NAME}: https://phpatch-safe-version.amplify.app`,
  ].join("\n");
}

/** Two plugins can share a name, like the two called File Manager. Then the folder name tells them apart. */
export function tellApart<T extends Pick<Result, "name" | "slug">>(results: T[]): T[] {
  const slugs = Map.groupBy(results, (r) => r.name);
  return results.map((r) => (r.slug && new Set(slugs.get(r.name)!.map((x) => x.slug)).size > 1 ? { ...r, name: `${r.name} (${r.slug})` } : r));
}
