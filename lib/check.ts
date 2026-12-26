import { aliasSlug } from "./aliases.ts";
import { analyse, sortResults } from "./analyse.ts";
import { findSlug, lookup } from "./directory.ts";
import { getEntry, getMeta, looseVulns, slugForName } from "./store.ts";
import type { DirectoryInfo, InputItem, Report, Result } from "./types.ts";

const PARALLEL = 20;
const DIRECTORY_BUDGET = 2200;

export async function check(items: InputItem[], fetcher: typeof fetch = fetch): Promise<Report> {
  const meta = await getMeta();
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
        aliasSlug(name) ??
        (await slugForName(name)) ??
        (Date.now() - started > DIRECTORY_BUDGET ? null : await findSlug(name, fetcher));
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
      // The same hole has another id in Wordfence's feed, so compare CVE numbers.
      const had = new Set(entry?.vulns.flatMap((v) => v.cve ?? []));
      const fresh = extra.filter((v) => !v.cve || !had.has(v.cve));
      const all = fresh.length
        ? { name: entry?.name ?? directory.name ?? name ?? slug, vulns: [...(entry?.vulns ?? []), ...fresh] }
        : entry;
      results[i] = analyse(input, slug, all, directory);
    }
  }
  await Promise.all(Array.from({ length: Math.min(PARALLEL, items.length) }, worker));
  return { results: sortResults(results), meta, checkedAt: new Date().toISOString() };
}
