import { analyse, sortResults } from "./analyse.ts";
import { check } from "./check.ts";
import { parseInput } from "./parse.ts";
import { getMeta } from "./store.ts";
import type { IndexMeta, Report } from "./types.ts";

/**
 * A preview has no Wordfence key of its own, because Wordfence allows about one
 * download every 30 minutes. With CHECK_API set, it asks the live checker instead.
 */
const REMOTE = process.env.CHECK_API;

export async function checkList(list: string): Promise<Report> {
  if (!REMOTE) return check(parseInput(list));
  const res = await fetch(REMOTE, {
    method: "POST", cache: "no-store", signal: AbortSignal.timeout(20_000),
    headers: { "Content-Type": "application/json" }, body: JSON.stringify({ list }),
  });
  if (!res.ok) throw new Error(`The live checker answered ${res.status}`);
  return settle(await res.json(), list);
}

/** Preview only: the live checker may still run the last release, so apply this release's version rules to its answers. */
async function settle(report: Report, list: string): Promise<Report> {
  const items = parseInput(list);
  const paid = report.results.filter((r) => r.verdict === "clear" && r.version && r.directory === "missing" && r.slug);
  const known = !paid.length ? [] : ((await (await fetch(REMOTE!, {
    method: "POST", cache: "no-store", signal: AbortSignal.timeout(20_000),
    headers: { "Content-Type": "application/json" }, body: JSON.stringify({ list: [...new Set(paid.map((r) => r.slug))].join("\n") }),
  })).json()) as Report).results;
  const results = report.results.map((r) => {
    const typed = r.version ? undefined : items.find((i) => i.slug === r.slug && !i.version)?.typed;
    if (typed) return { ...r, typed };
    const k = paid.includes(r) && known.find((x) => x.slug === r.slug);
    if (!k) return r;
    return analyse({ slug: r.slug, name: r.name, version: r.version }, r.slug, { name: r.name, vulns: k.vulns }, { status: r.directory });
  });
  return { ...report, results: sortResults(results) };
}

export const dataMeta = async (): Promise<IndexMeta> => (REMOTE ? (await checkList("akismet 5.0")).meta : getMeta());
