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
      const slug =
        input.slug ??
        aliasSlug(name) ??
        (await slugForName(name)) ??
        (Date.now() - started > DIRECTORY_BUDGET ? null : await findSlug(name, fetcher));
      const entry = slug ? await getEntry(slug) : null;
      // The directory only adds detail, so a slow one must not hold up the answer.
      const late = Date.now() - started > DIRECTORY_BUDGET;
      const directory: DirectoryInfo = !slug
        ? { status: "missing" }
        : late
          ? { status: "unavailable" }
          : await lookup(slug, fetcher);
      const extra = await looseVulns(slug, [entry?.name, directory.name, input.name], directory.name);
      const had = new Set(entry?.vulns.map((v) => v.id));
      const fresh = extra.filter((v) => !had.has(v.id));
      const all = fresh.length
        ? { name: entry?.name ?? directory.name ?? name ?? slug, vulns: [...(entry?.vulns ?? []), ...fresh] }
        : entry;
      results[i] = analyse(input, slug, all, directory);
    }
  }
  await Promise.all(Array.from({ length: Math.min(PARALLEL, items.length) }, worker));
  return { results: sortResults(results), meta, checkedAt: new Date().toISOString() };
}
