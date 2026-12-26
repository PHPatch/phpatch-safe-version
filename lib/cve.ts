import type { IndexMeta, LooseVuln, PluginEntry, Shard, Vuln } from "./types.ts";
import type { Range } from "./version.ts";
import { compareVersions } from "./version.ts";
import { aliasSlug } from "./aliases.ts";
import { recordKey } from "./names.ts";
import { normaliseName } from "./parse.ts";
import { shardOf } from "./shard.ts";

/* eslint-disable @typescript-eslint/no-explicit-any */

/** A recent plugin record from the public CVE List, before it is matched to a slug. */
export type CveRecord = Omit<Vuln, "link" | "notices" | "informational"> & { slug: string | null; name: string };
export interface CveFile {
  asOf: string;
  records: CveRecord[];
}

const RATING: Record<string, Vuln["severity"]> = { CRITICAL: "Critical", HIGH: "High", MEDIUM: "Medium", LOW: "Low", NONE: "None" };
const SLUG = /^[a-z0-9][a-z0-9_-]*$/;
const any = (v: unknown) => (!v || v === "0" || v === "n/a" ? "*" : String(v));

/** Some records put a whole rule, such as ">= 2.3.7, < 5.8.1", in the version field. */
export function readRule(r: Range): { range: Range; fix: string | null } {
  if (!/[<>]/.test(r.from)) return { range: r, fix: null };
  const range: Range = { from: "*", fromInc: true, to: "*", toInc: true };
  let fix: string | null = null;
  for (const part of r.from.split(",")) {
    const m = /^\s*(<=|>=|<|>)\s*v?(\d\S*)\s*$/.exec(part);
    // A rule we can't read must not hide the hole, so it stays open-ended.
    if (!m) continue;
    if (m[1][0] === ">") Object.assign(range, { from: m[2], fromInc: m[1] === ">=" });
    else {
      Object.assign(range, { to: m[2], toInc: m[1] === "<=" });
      if (m[1] === "<") fix = m[2];
    }
  }
  return { range, fix };
}

function versions(a: any): { ranges: Range[]; patched: string[] } {
  const ranges: Range[] = [];
  const patched = new Set<string>();
  const unaffected: string[] = [];
  for (const v of a.versions ?? []) {
    if (v.status === "unaffected") {
      if (any(v.version) !== "*") unaffected.push(String(v.version));
      continue;
    }
    if (v.status !== "affected") continue;
    const before = v.lessThan ?? null;
    const through = v.lessThanOrEqual ?? null;
    if (before === null && through === null) {
      ranges.push({ from: any(v.version), fromInc: true, to: any(v.version), toInc: true });
    } else {
      ranges.push({ from: any(v.version), fromInc: true, to: any(before ?? through), toInc: before === null });
      if (before !== null && any(before) !== "*") patched.add(String(before));
    }
    for (const c of v.changes ?? []) if (c.status === "unaffected" && any(c.at) !== "*") patched.add(String(c.at));
  }
  if (!ranges.length && a.defaultStatus === "affected") {
    const fix = unaffected.sort(compareVersions)[0];
    ranges.push({ from: "*", fromInc: true, to: fix ?? "*", toInc: !fix });
    if (fix) patched.add(fix);
  }
  return { ranges, patched: [...patched] };
}

/** Reads one CVE List file. Returns nothing unless it is clearly about a WordPress plugin. */
export function readCve(rec: any): CveRecord[] {
  const m = rec?.cveMetadata;
  const c = rec?.containers?.cna;
  if (m?.state !== "PUBLISHED" || !/^CVE-\d{4}-\d+$/.test(m.cveId ?? "") || !c) return [];
  // Wordfence publishes its own finds in its feed, with better version data.
  if (m.assignerShortName === "Wordfence") return [];
  const title = String(c.title ?? "");
  const text = String(c.descriptions?.find((d: any) => d.lang?.startsWith("en"))?.value ?? "");
  const metric = (c.metrics ?? []).map((x: any) => x.cvssV3_1 ?? x.cvssV3_0 ?? x.cvssV4_0).find(Boolean);
  const out = new Map<string, CveRecord>();
  for (const a of c.affected ?? []) {
    const pkg = String(a.packageName ?? "").toLowerCase();
    const listed = /^https:\/\/wordpress\.org\/plugins\/?$/.test(a.collectionURL ?? "");
    const wordpress = listed || /wordpress/i.test(title + " " + text);
    // Some theme records carry the plugin directory's address, so the title decides.
    const theme = /\btheme\b/i.test(title) && !/\bplugin\b/i.test(title);
    const plugin = !theme && (listed || /\bplugin\b/i.test(title + " " + text)) && !/\/themes/.test(a.collectionURL ?? "");
    if (!wordpress || !plugin) continue;
    const slug = SLUG.test(pkg) ? pkg : null;
    const name = String(a.product ?? "");
    if (!slug && !normaliseName(name)) continue;
    const { ranges, patched } = versions(a);
    if (!ranges.length) continue;
    const key = slug ?? name;
    const old = out.get(key);
    if (old) {
      old.ranges.push(...ranges);
      old.patched = [...new Set([...old.patched, ...patched])];
      continue;
    }
    out.set(key, {
      id: m.cveId,
      slug,
      name,
      title: title || `${name}: ${m.cveId}`,
      ranges,
      patched,
      severity: RATING[String(metric?.baseSeverity ?? "").toUpperCase()] ?? "Unrated",
      score: typeof metric?.baseScore === "number" ? metric.baseScore : null,
      cve: m.cveId,
      published: m.datePublished ? String(m.datePublished).slice(0, 10) : null,
    });
  }
  return [...out.values()];
}

export const CVE_NOTICE = {
  notice: "Copyright 1999-2026 The MITRE Corporation",
  license:
    "CVE Usage: MITRE hereby grants you a perpetual, worldwide, non-exclusive, no-charge, royalty-free, irrevocable copyright license to reproduce, prepare derivative works of, publicly display, publicly perform, sublicense, and distribute Common Vulnerabilities and Exposures (CVE®). Any copy you make for such purposes is authorized provided that you reproduce MITRE's copyright designation and this license in any such copy.",
  url: "https://www.cve.org/Legal/TermsOfUse",
};

/**
 * Two sources can give one hole different ranges. Count it once, and treat a
 * version as affected when either source says so, which means the later fix.
 * A CVE record without an end says nothing about the fix, so it changes nothing.
 */
export function widen(vuln: Vuln, other: Pick<Vuln, "ranges" | "patched">): Vuln {
  if (!other.ranges.length || other.ranges.some((r) => r.to === "*")) return vuln;
  return { ...vuln, ranges: [...vuln.ranges, ...other.ranges], patched: [...new Set([...vuln.patched, ...other.patched])] };
}

interface Built {
  shards: Map<string, Shard>;
  names: Record<string, string[]>;
  notices: IndexMeta["notices"];
  plugins: number;
  records: number;
  /** Recent records that name a plugin we couldn't tie to a slug, by that name. */
  loose?: Record<string, LooseVuln[]>;
}

/**
 * Wordfence can take weeks to add a hole that another company published. This adds
 * recent CVE records it doesn't hold yet. Where it does, its own record wins.
 */
export function addRecentCves(built: Built, file: CveFile, popular: Record<string, string> = {}): number {
  const held = new Set<string>();
  for (const shard of built.shards.values())
    for (const entry of Object.values(shard)) for (const v of entry.vulns) if (v.cve) held.add(v.cve);

  let notice = built.notices.findIndex((n) => n.notice === CVE_NOTICE.notice);
  let added = 0;
  built.loose = {};
  // One CVE can cover several plugins, while Wordfence may list it for only one of them.
  const plugins = new Map<string | null, number>();
  for (const r of file.records) plugins.set(r.cve, (plugins.get(r.cve) ?? 0) + 1);
  for (const { slug: given, name, ...raw } of file.records) {
    // Wordfence holds this hole, and it concerns one plugin: only compare the ranges.
    const compareOnly = !!raw.cve && held.has(raw.cve) && plugins.get(raw.cve) === 1;
    const rules = raw.ranges.map(readRule);
    const fixes = rules.flatMap((r) => r.fix ?? []);
    const rec = { ...raw, ranges: rules.map((r) => r.range), patched: [...new Set([...raw.patched, ...fixes])] };
    const key = normaliseName(name);
    const byName = Object.hasOwn(built.names, key) ? built.names[key] : [];
    // Some records give only a display name. Tie it to a slug only when that is certain:
    // a lookalike in the feed can carry the same name.
    const same = key.replace(/ /g, "-");
    const slug = given ?? aliasSlug(name) ?? (Object.hasOwn(popular, key) ? popular[key] || null : byName.includes(same) ? same : null);
    if (notice < 0) notice = built.notices.push(CVE_NOTICE) - 1;
    const vuln: Vuln = { ...rec, link: `https://www.cve.org/CVERecord?id=${rec.id}`, informational: false, notices: [notice] };
    if (!slug) {
      // Never drop a hole silently: keep it by name, to compare with the plugin's
      // WordPress.org title when someone asks about it.
      const loose = recordKey(name);
      const kept: LooseVuln = { ...vuln, shared: byName.length > 1, ...(compareOnly && { compareOnly }) };
      if (Object.hasOwn(built.loose, loose)) built.loose[loose].push(kept);
      else built.loose[loose] = [kept];
      continue;
    }
    const id = shardOf(slug);
    const shard = built.shards.get(id) ?? {};
    const known = Object.hasOwn(shard, slug);
    const at = known && rec.cve ? shard[slug].vulns.findIndex((v) => v.cve === rec.cve) : -1;
    if (at >= 0) {
      shard[slug].vulns[at] = widen(shard[slug].vulns[at], vuln);
      continue;
    }
    if (compareOnly && !given) continue;
    const entry: PluginEntry = known ? shard[slug] : { name: name || slug, vulns: [] };
    entry.vulns.push(vuln);
    shard[slug] = entry;
    built.shards.set(id, shard);
    if (!known) {
      built.plugins++;
      if (key && !byName.includes(slug)) built.names[key] = [...byName, slug];
    }
    built.records++;
    added++;
  }
  return added;
}
