import type { IndexMeta, PluginEntry, Shard, Vuln } from "./types.ts";
import type { Range } from "./version.ts";
import { normaliseName } from "./parse.ts";
import { shardOf } from "./shard.ts";

/* eslint-disable @typescript-eslint/no-explicit-any */
const RATINGS = new Set(["Critical", "High", "Medium", "Low", "None"]);
const isUrl = (u: unknown): u is string => typeof u === "string" && /^https:\/\//.test(u);

/** Turns the Wordfence production feed (100 MB+) into small per-slug shards. */
export function compileFeed(feed: Record<string, any>) {
  const shards = new Map<string, Shard>();
  const names = new Map<string, Set<string>>();
  const notices: IndexMeta["notices"] = [];
  const noticeAt = new Map<string, number>();
  const slugs = new Set<string>();
  let records = 0;

  for (const [key, rec] of Object.entries(feed)) {
    const id = String(rec.id ?? key);
    const own: number[] = [];
    for (const c of Object.values<any>(rec.copyrights ?? {})) {
      if (!c || typeof c !== "object" || !c.notice) continue;
      const k = `${c.notice}\n${c.license_url}`;
      if (!noticeAt.has(k)) {
        noticeAt.set(k, notices.length);
        notices.push({ notice: c.notice, license: c.license ?? "", url: isUrl(c.license_url) ? c.license_url : "" });
      }
      own.push(noticeAt.get(k)!);
    }
    const refs = (rec.references ?? []).filter(isUrl);
    const link =
      refs.find((u: string) => /^https:\/\/www\.wordfence\.com\/threat-intel\//.test(u)) ??
      `https://www.wordfence.com/threat-intel/vulnerabilities/id/${encodeURIComponent(id)}`;

    // One record can list the same slug twice; merge so it counts as one hole.
    const bySlug = new Map<string, { name: string; ranges: Range[]; patched: Set<string> }>();
    for (const s of rec.software ?? []) {
      if (s.type !== "plugin" || !s.slug) continue;
      const slug = String(s.slug).toLowerCase();
      const e = bySlug.get(slug) ?? { name: String(s.name ?? slug), ranges: [], patched: new Set() };
      for (const r of Object.values<any>(s.affected_versions ?? {})) {
        e.ranges.push({
          from: String(r.from_version ?? "*"),
          fromInc: r.from_inclusive !== false,
          to: String(r.to_version ?? "*"),
          toInc: r.to_inclusive !== false,
        });
      }
      for (const p of s.patched_versions ?? []) e.patched.add(String(p));
      bySlug.set(slug, e);
    }

    for (const [slug, e] of bySlug) {
      // No range at all: treat every version as affected rather than drop it.
      if (!e.ranges.length) e.ranges.push({ from: "*", fromInc: true, to: "*", toInc: true });
      const vuln: Vuln = {
        id,
        title: String(rec.title ?? "Untitled vulnerability"),
        ranges: e.ranges,
        patched: [...e.patched],
        severity: RATINGS.has(rec.cvss?.rating) ? rec.cvss.rating : "Unrated",
        score: typeof rec.cvss?.score === "number" ? rec.cvss.score : null,
        cve: /^CVE-\d{4}-\d+$/.test(rec.cve ?? "") ? rec.cve : null,
        link,
        published: rec.published ? String(rec.published).slice(0, 10) : null,
        informational: !!rec.informational,
        notices: own,
      };
      const sh = shardOf(slug);
      const shard = shards.get(sh) ?? {};
      const entry: PluginEntry = Object.hasOwn(shard, slug) ? shard[slug] : { name: e.name, vulns: [] };
      entry.vulns.push(vuln);
      shard[slug] = entry;
      shards.set(sh, shard);
      slugs.add(slug);
      records++;
      const n = normaliseName(e.name);
      // "unknown-cve-…" is a placeholder in the feed, not a plugin anyone can install.
      if (n && !slug.startsWith("unknown-")) names.set(n, (names.get(n) ?? new Set()).add(slug));
    }
  }
  return {
    shards,
    names: Object.fromEntries([...names].map(([n, s]) => [n, [...s]])),
    notices,
    plugins: slugs.size,
    records,
  };
}
