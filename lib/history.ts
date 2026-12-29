export interface Past { pick_id: number; version: string; known: string[]; chosen_at: string; until: string; by_site?: boolean }
export interface Now { id: number; name: string; version: string; known: string[]; chosen_at: string; by_site?: boolean; gone_at?: string | null }
export interface Found { pick_id: number; version: string; hole: string; title: string; published: string | null; found_at: string }
export interface Line { day: string; text: string; bad?: boolean }

const DAY = 86_400_000;
const pad = (n: number) => String(n).padStart(2, "0");
/** The calendar day where the reader is. A plain date stays as it is. */
export const dayOf = (iso: string) => {
  if (iso.length === 10) return iso;
  const d = new Date(iso);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
const apart = (a: string, b: string) => Math.max(0, Math.round((Date.parse(b) - Date.parse(a)) / DAY));
const days = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;

/** How long after the first known hole in a version something happened. */
const since = (from: string, to: string, version: string) =>
  apart(from, to) ? `, ${days(apart(from, to))} after the first known hole in ${version}` : `, the same day as the first known hole in ${version}`;

/** Each version a plugin was on, when, and the days it spent there with a known hole. */
function spells(pick: Now, past: Past[], found: Found[], today: string) {
  const rows = [
    ...past.filter((m) => m.pick_id === pick.id).sort((a, b) => a.until.localeCompare(b.until))
      .map((m) => ({ version: m.version, known: m.known, bySite: !!m.by_site, from: dayOf(m.chosen_at), to: dayOf(m.until) as string | null })),
    { version: pick.version, known: pick.known, bySite: !!pick.by_site, from: dayOf(pick.chosen_at), to: pick.gone_at ? dayOf(pick.gone_at) : null },
  ];
  return rows.map((r) => {
    const all = found
      .filter((c) => c.pick_id === pick.id && c.version === r.version && !r.known.includes(c.hole))
      .map((c) => ({ title: c.title, day: c.published ?? dayOf(c.found_at) }))
      .filter((h) => h.day <= (r.to ?? today))
      .sort((a, b) => a.day.localeCompare(b.day));
    // A site can report a version whose holes were already public. Those count from the report.
    const holes = r.bySite ? all.filter((h) => h.day >= r.from) : all;
    const already = r.known.length + all.length - holes.length;
    const first = already ? r.from : holes[0] ? (holes[0].day > r.from ? holes[0].day : r.from) : null;
    return { ...r, holes, already, open: first ? { from: first, to: r.to ?? today } : null };
  });
}

/** What the agency chose, what came out, and what it did, in order. */
export function linesFor(pick: Now, past: Past[], found: Found[], today: string): Line[] {
  const all = spells(pick, past, found, today);
  return all.flatMap((s, i) => {
    const before = all[i - 1];
    const back = before && before.to! < s.from;
    const start = s.bySite ? `The site reported ${i ? "" : `${pick.name} `}${s.version}` : i === 0 ? `Chose ${pick.name} ${s.version}` : `Moved to ${s.version}`;
    const after = back ? ", after a time without the plugin" : before?.open ? since(before.open.from, s.from, before.version) : "";
    const state = s.already ? `It already had ${s.already} known ${s.already === 1 ? "hole" : "holes"}.` : "Nothing was known against it.";
    return [
      { day: s.from, text: `${start}${after}. ${state}`, bad: s.already > 0 },
      ...s.holes.map((h) => ({ day: h.day, text: `A hole in ${s.version} was published: ${h.title}`, bad: true })),
      ...(s.to !== null && (i === all.length - 1 || all[i + 1].from > s.to)
        ? [{ day: s.to, text: `The site reported the plugin was gone${s.open ? since(s.open.from, s.to, s.version) : ""}.` }] : []),
      ...(s.to === null && s.open ? [{ day: today, text: `Still on ${s.version}, ${days(apart(s.open.from, today))} so far.`, bad: true }] : []),
    ];
  });
}

/** Days on which any plugin of a site had a known hole. Overlapping days count once. */
export function daysOpen(picks: Now[], past: Past[], found: Found[], today: string): number {
  const open = picks.flatMap((p) => spells(p, past, found, today).flatMap((s) => s.open ?? [])).sort((a, b) => a.from.localeCompare(b.from));
  let total = 0;
  let end = "";
  for (const o of open) {
    const from = o.from > end ? o.from : end;
    if (o.to > from) total += apart(from, o.to);
    if (o.to > end) end = o.to;
  }
  return total;
}

export const LIMITS =
  "Choices and moves are dated as the agency entered them, or as the site reported them. Holes are dated as their public records are. This doesn’t show whether a site was attacked.";
const nice = (day: string) => new Date(day).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });

export function historyText(site: string, plugins: { name: string; lines: Line[] }[], open: number, today: string): string {
  return [
    `Plugin history for ${site}`,
    `As of ${nice(today)}: ${days(open)} with a known hole`,
    ...plugins.flatMap((p) => ["", p.name, ...p.lines.map((l) => `- ${nice(l.day)}: ${l.text}`)]),
    "",
    LIMITS,
  ].join("\n");
}
