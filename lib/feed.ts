import type { InputItem, Result } from "./types.ts";
import { answered, holeId } from "./watch.ts";

const plainCount = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

export interface Reported { slug: string; name: string; version: string }
export interface Filed { site: number; name: string; added: number; moved: number; removed: number }

/** What a site reported, sorted into what we can watch and what is only known to be there. */
export function sortReport(items: InputItem[], results: Result[]) {
  const plugins = new Map<string, Reported>();
  for (const r of results)
    if (r.slug && r.version && (r.vulns.length || answered(r))) plugins.set(r.slug, { slug: r.slug, name: r.name, version: r.version });
  const present = [...new Set([...items, ...results].flatMap((x) => x.slug ?? []))];
  return { plugins: [...plugins.values()], present, unmatched: Math.max(0, results.length - plugins.size) };
}

/** The lines a person sees in the terminal after running the command. */
export function reply(filed: Filed, plugins: Reported[], results: Result[], unmatched: number): string {
  const of = new Map(results.map((r) => [`${r.slug} ${r.version}`, r]));
  const bad = plugins.flatMap((p) => of.get(`${p.slug} ${p.version}`) ?? []).filter((r) => r.vulns.length);
  return [
    `${filed.name}: ${plainCount(plugins.length, "plugin")} reported.`,
    ...(filed.moved ? [`${plainCount(filed.moved, "version")} changed since the last report.`] : []),
    ...(filed.removed ? [`${plainCount(filed.removed, "plugin")} no longer on the site.`] : []),
    ...(unmatched ? [`${plainCount(unmatched, "plugin")} couldn't be matched to a public record, so not watched.`] : []),
    ...(bad.length ? bad.map((r) => {
      const n = new Set(r.vulns.map(holeId)).size;
      return `! ${r.name} ${r.version} has ${plainCount(n, "known hole")}. ${r.target ? `Move to ${r.target}.` : "No fixed version is known. Turn it off and replace it."}`;
    }) : ["Nothing known against any of them."]),
    "",
  ].join("\n");
}

/** The command a client site runs, on the machine WordPress is on. */
export const command = (origin: string, key: string) =>
  `wp plugin list --fields=name,version,status --format=json --skip-plugins --skip-themes | curl -sS -H "Authorization: Bearer ${key}" --data-binary @- ${origin}/api/report`;
/** The same, three times a day, at a minute taken from the key so sites don't all call at once. */
export const cronLine = (origin: string, key: string) =>
  `${parseInt(key.slice(0, 4), 16) % 60} */8 * * * cd /path/to/wordpress && ${command(origin, key)} >/dev/null`;
