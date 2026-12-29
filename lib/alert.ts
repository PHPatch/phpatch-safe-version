import { NAME } from "./brand.ts";

export interface Due {
  id: number; email: string; stop: string; site: string; plugin: string; version: string; target: string | null;
  title: string; score: number | null; published: string | null; link: string;
  /** False when the hole was already public when the site first reported this version. */
  fresh?: boolean;
}
export interface Email { to: string; subject: string; text: string; stop: string; ids: number[] }

/** Client names are typed by people, so keep them on one line. */
const line = (s: string) => s.replace(/[\p{Cc}\u2028\u2029]+/gu, " ").trim();
const day = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "UTC" });
const byDate = (a: Due, b: Due) => (a.published ?? "").localeCompare(b.published ?? "");
const stopped = (rows: Due[]) => rows.some((d) => d.fresh !== false);
const groups = <T,>(rows: T[], key: (r: T) => string) => [...Map.groupBy(rows, key).values()];

/** One email for each agency, however many of its clients are affected. */
export function emails(due: Due[], app: string): Email[] {
  return groups(due, (d) => d.email).map((rows) => {
    const sites = groups(rows, (d) => d.site);
    return {
      to: rows[0].email,
      stop: `${app}/stop?t=${rows[0].stop}`,
      ids: rows.map((d) => d.id),
      subject: `${sites.length === 1 ? line(rows[0].site) : `${sites.length} client sites`} ${sites.every(stopped) ? "stopped being safe" : sites.length === 1 ? "needs an update" : "need an update"}`,
      text: [
        ...sites.flatMap((site) => [
          line(site[0].site),
          ...groups(site, (d) => `${d.plugin} ${d.version}`).flatMap((holes) => {
            const { plugin, version, target } = holes[0];
            return [
              `${line(plugin)} ${version} has ${holes.length} ${holes.every((h) => h.fresh !== false) ? "new known" : "known"} ${holes.length === 1 ? "hole" : "holes"}. ${target ? `Move to ${target}.` : "No fixed version is known. Turn it off and replace it."}`,
              ...[...holes].sort(byDate).map((h) => `- ${line(h.title)}${h.score === null ? "" : `, rated ${Number(h.score).toFixed(1)} out of 10`}${h.published ? `, published ${day(h.published)}` : ""}\n  ${h.link}`),
            ];
          }),
          "",
        ]),
        `When you’ve updated, record it here: ${app}/sites`,
        "",
        `You asked ${NAME} for these alerts. To stop them: ${app}/stop?t=${rows[0].stop}`,
      ].join("\n"),
    };
  });
}
