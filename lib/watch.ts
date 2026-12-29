import type { Result, Verdict, Vuln } from "./types.ts";
import { inRange } from "./version.ts";

export interface Pick {
  id: number;
  owner_id: string;
  slug: string;
  version: string;
  known: string[];
}

export interface Change {
  owner_id: string;
  pick_id: number;
  version: string;
  hole: string;
  title: string;
  score: number | null;
  published: string | null;
  link: string;
  target: string | null;
}

/** The same hole has a different id in each source, so go by its CVE number when it has one. */
export const holeId = (v: { cve: string | null; id: string }) => v.cve ?? v.id;

/** Answers that say nothing about the version. Silence must never read as "still fine". */
const NO_ANSWER: Verdict[] = ["unrecognised", "needs-version"];
export const answered = (r: Result) => !NO_ANSWER.includes(r.verdict) && r.directory !== "unavailable";

/** Holes on record now that weren't when the agency chose this version. Null: we couldn't check. */
export function changesFor(pick: Pick, r: Result | undefined): Change[] | null {
  if (!r) return null;
  // A hole we did find is worth reporting even when WordPress.org was slow to answer.
  if (!answered(r) && !r.vulns.length) return null;
  const known = new Set(pick.known);
  const seen = new Set<string>();
  return r.vulns.flatMap((v) => {
    const hole = holeId(v);
    if (known.has(hole) || known.has(v.id) || seen.has(hole)) return [];
    seen.add(hole);
    return [{
      owner_id: pick.owner_id, pick_id: pick.id, version: pick.version, hole, title: v.title,
      score: v.score, published: v.published ? v.published.slice(0, 10) : null, link: v.link, target: r.target,
    }];
  });
}

export const keyOf = (p: { slug: string | null; version: string | null }) => `${p.slug} ${p.version}`;

/** Many sites run the same plugin at the same version, so ask about each pair once. */
export function batches(picks: Pick[], size = 200): string[] {
  const lines = [...new Set(picks.map(keyOf))];
  return Array.from({ length: Math.ceil(lines.length / size) }, (_, i) => lines.slice(i * size, (i + 1) * size).join("\n"));
}

/** Holes in a version that were public knowledge on a given day (YYYY-MM-DD). */
export const knownOn = (vulns: Vuln[], version: string, day: string) =>
  vulns.filter((v) => v.published !== null && v.published.slice(0, 10) <= day && v.ranges.some((r) => inRange(version, r)));

/** The days worth showing in a replay: the day before the first hole came out, each day one did, and today. */
export function stopsFor(vulns: Vuln[], version: string, end: string): string[] {
  const days = [...new Set(knownOn(vulns, version, end).map((v) => v.published!.slice(0, 10)))].sort();
  if (!days.length) return [];
  const before = new Date(Date.parse(days[0]) - 86_400_000).toISOString().slice(0, 10);
  return [...new Set([before, ...days, end])];
}
