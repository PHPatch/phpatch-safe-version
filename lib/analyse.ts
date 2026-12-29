import { compareVersions, inRange } from "./version.ts";
import type { DirectoryInfo, InputItem, PluginEntry, Result, Step, Vuln } from "./types.ts";

const affects = (vuln: Vuln, version: string) => vuln.ranges.some((r) => inRange(version, r));
const MAX_STEPS = 6;

/**
 * The version that fixes one hole can still carry another, so a target has to
 * clear every known vulnerability of the plugin, not only the ones found today.
 */
function plan(holes: Vuln[], current: string, worst: Vuln, latest?: string) {
  const known = new Set(holes.flatMap((v) => v.patched));
  if (latest) known.add(latest);
  const newer = [...known].filter((v) => compareVersions(v, current) > 0).sort(compareVersions);
  const open = (v: string) => holes.filter((x) => affects(x, v)).length;
  const at = newer.findIndex((v) => open(v) === 0);
  const path = at < 0 ? newer : newer.slice(0, at + 1);

  const first = newer.find((v) => !affects(worst, v));
  const trap = at >= 0 && first && open(first) > 0 ? { version: first, open: open(first) } : null;

  const steps: Step[] = [{ version: current, open: open(current) }];
  // Keep the steps where the number changes, the last one, and the trap: a new
  // hole can replace a closed one, which leaves the number the same.
  path.forEach((version, i) => {
    const n = open(version);
    if (i === path.length - 1 || version === trap?.version || n !== steps[steps.length - 1].open) {
      steps.push({ version, open: n });
    }
  });
  const spare = steps.length - MAX_STEPS;
  // Keep the first step, since that is the update most people would take next.
  const middle = steps.slice(2, -1).filter((s) => s.version !== trap?.version).slice(0, Math.max(0, spare));
  const shown = steps.filter((s) => !middle.includes(s));
  const target = at < 0 ? null : newer[at];
  return { target, steps: shown, trap, ...(target && reopens(holes, newer, target)) };
}

/**
 * "Or later" is only true when no version above the target has a hole of its own, as
 * when 8.3.7 is clear, 8.4.0 to 8.4.4 aren't, and 8.4.5 is again. Says from where it holds.
 */
function reopens(holes: Vuln[], newer: string[], target: string): Pick<Result, "again"> | null {
  // The target is clear, so a range that reaches past it must start above it.
  const above = holes.flatMap((v) => v.ranges).filter((r) => r.to === "*" || compareVersions(r.to, target) > 0);
  if (!above.length) return null;
  const past = (v: string) => above.every((r) => r.to !== "*" && (r.toInc ? compareVersions(v, r.to) > 0 : compareVersions(v, r.to) >= 0));
  return { again: newer.find((v) => compareVersions(v, target) > 0 && past(v)) ?? null };
}

/** A version nobody has released must not read as good news. */
function beyondReleases(version: string, holes: Vuln[], directory: DirectoryInfo): boolean {
  if (directory.latest) return compareVersions(version, directory.latest) > 0;
  // Paid plugins have no listing to compare with. A major version above every fixed one on record can't be
  // confirmed, so say that. If WordPress.org was only slow to answer, leave room for a release we can't see.
  const major = (v: string) => Number(/^\d+/.exec(v)?.[0] ?? 0);
  const top = Math.max(-1, ...holes.flatMap((v) => v.patched).map(major));
  return top >= 0 && major(version) > top + (directory.status === "missing" ? 0 : 1);
}

export function analyse(
  input: InputItem,
  slug: string | null,
  entry: PluginEntry | null,
  directory: DirectoryInfo,
): Result {
  const base: Result = {
    verdict: "clear",
    slug,
    name: entry?.name || directory.name || input.name || input.slug || "Unknown plugin",
    version: input.version,
    ...(input.typed && { typed: input.typed }),
    vulns: [],
    notes: [],
    target: null,
    steps: [],
    trap: null,
    latest: directory.latest ?? null,
    lastUpdated: directory.lastUpdated ?? null,
    directory: directory.status,
    closedReason: directory.closedReason ?? null,
  };

  // "Informational" records have little or no real-world impact, often cover every
  // version and never get a fix. Counting them would condemn healthy plugins.
  const holes = entry?.vulns.filter((v) => !v.informational) ?? [];
  if (holes.length && !input.version) {
    return { ...base, verdict: "needs-version", vulns: holes };
  }
  if (entry && input.version) {
    base.notes = entry.vulns.filter((v) => v.informational && affects(v, input.version!));
    const vulns = holes
      .filter((v) => affects(v, input.version!))
      .sort((a, b) => (b.score ?? 0) - (a.score ?? 0));
    if (vulns.length) {
      return { ...base, verdict: "vulnerable", vulns, ...plan(holes, input.version, vulns[0], directory.latest) };
    }
  }
  if (directory.status === "closed") return { ...base, verdict: "closed" };
  // Never call something clear when neither source has heard of it: it may be a
  // typo, a premium plugin or custom code.
  if (!entry && directory.status !== "listed") return { ...base, verdict: "unrecognised" };
  // A record that merely shares the name can show a hole, but can't rule one out.
  if (!slug) return { ...base, verdict: "unrecognised" };
  if (input.version && beyondReleases(input.version, holes, directory)) return { ...base, verdict: "odd-version" };
  return base.notes.length ? { ...base, verdict: "minor" } : base;
}

const ORDER = { vulnerable: 0, closed: 1, "needs-version": 2, "odd-version": 3, unrecognised: 4, minor: 5, clear: 6 };

export function sortResults(results: Result[]): Result[] {
  const worst = (r: Result) => r.vulns[0]?.score ?? 0;
  return [...results].sort(
    (a, b) => ORDER[a.verdict] - ORDER[b.verdict] || worst(b) - worst(a) || a.name.localeCompare(b.name),
  );
}
