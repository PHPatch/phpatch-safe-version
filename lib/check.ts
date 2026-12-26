import { aliasSlug } from "./aliases.ts";
import { analyse, sortResults } from "./analyse.ts";
import { lookup } from "./directory.ts";
import { resolveName } from "./resolve.ts";
import { getEntry, getMeta, getTables, looseVulns } from "./store.ts";
import { widen } from "./cve.ts";
import type { DirectoryInfo, InputItem, LooseVuln, PluginEntry, Report, Result } from "./types.ts";

const PARALLEL = 20;
const DIRECTORY_BUDGET = 2200;
// Finding the right plugin matters more than speed, so names may take longer.
const NAME_BUDGET = 8000;

/** Adds the holes that only the CVE List holds, and widens those both sources hold. */
export function merge(entry: PluginEntry | null, extra: LooseVuln[], name: string): PluginEntry | null {
  if (!extra.length) return entry;
  const vulns = [...(entry?.vulns ?? [])];
  for (const { shared: _s, compareOnly, ...v } of extra) {
    // The same hole has another id in Wordfence's feed, so compare CVE numbers.
    const at = v.cve ? vulns.findIndex((x) => x.cve === v.cve) : -1;
    if (at >= 0) vulns[at] = widen(vulns[at], v);
    else if (!compareOnly) vulns.push(v);
  }
  return vulns.length ? { name, vulns } : entry;
}

export async function check(items: InputItem[], fetcher: typeof fetch = fetch): Promise<Report> {
  const meta = await getMeta();
  const tables = await getTables();
  const started = Date.now();
  const results: Result[] = new Array(items.length);
  let next = 0;

  async function worker() {
    while (next < items.length) {
      const i = next++;
      const input = items[i];
      const name = input.name ?? "";
      let slug =
        input.slug ??
        (await resolveName(name, tables, fetcher, () => Date.now() - started < NAME_BUDGET));
      // The directory only adds detail, so a slow one must not hold up the answer.
      const ask = async (s: string | null): Promise<DirectoryInfo> =>
        !s ? { status: "missing" } : Date.now() - started > DIRECTORY_BUDGET ? { status: "unavailable" } : lookup(s, fetcher);
      let entry = slug ? await getEntry(slug) : null;
      let directory = await ask(slug);
      // "yoast-seo" is what people type, but the plugin's real slug is "wordpress-seo".
      const other = input.slug && !entry && directory.status === "missing" ? aliasSlug(input.slug) : null;
      if (other && other !== slug) {
        slug = other;
        entry = await getEntry(slug);
        directory = await ask(slug);
      }
      const extra = await looseVulns(slug, [entry?.name, directory.name, input.name], directory.name);
      const all = merge(entry, extra, entry?.name ?? directory.name ?? (name || slug || ""));
      results[i] = analyse(input, slug, all, directory);
    }
  }
  await Promise.all(Array.from({ length: Math.min(PARALLEL, items.length) }, worker));
  return { results: sortResults(results), meta, checkedAt: new Date().toISOString() };
}
