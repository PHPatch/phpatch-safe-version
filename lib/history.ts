export interface Past { pick_id: number; version: string; known: string[]; chosen_at: string; until: string }
export interface Now { id: number; name: string; version: string; known: string[]; chosen_at: string }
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

/** Each version a plugin was on, when, and the days it spent there with a known hole. */
function spells(pick: Now, past: Past[], found: Found[], today: string) {
  const rows = [
    ...past.filter((m) => m.pick_id === pick.id).sort((a, b) => a.until.localeCompare(b.until))
      .map((m) => ({ version: m.version, known: m.known, from: dayOf(m.chosen_at), to: dayOf(m.until) as string | null })),
    { version: pick.version, known: pick.known, from: dayOf(pick.chosen_at), to: null },
  ];
  return rows.map((r) => {
    const holes = found
      .filter((c) => c.pick_id === pick.id && c.version === r.version && !r.known.includes(c.hole))
      .map((c) => ({ title: c.title, day: c.published ?? dayOf(c.found_at) }))
      .filter((h) => h.day <= (r.to ?? today))
      .sort((a, b) => a.day.localeCompare(b.day));
    const first = r.known.length ? r.from : holes[0] ? (holes[0].day > r.from ? holes[0].day : r.from) : null;
    return { ...r, holes, open: first ? { from: first, to: r.to ?? today } : null };
  });
}

/** What the agency chose, what came out, and what it did, in order. */
export function linesFor(pick: Now, past: Past[], found: Found[], today: string): Line[] {
  const all = spells(pick, past, found, today);
  return all.flatMap((s, i) => {
    const before = all[i - 1];
    const start = i === 0 ? `Chose ${pick.name} ${s.version}` : `Moved to ${s.version}`;
    const after = before?.open ? `, ${days(apart(before.open.from, s.from))} after the first known hole in ${before.version}` : "";
    const state = s.known.length ? `It already had ${s.known.length} known ${s.known.length === 1 ? "hole" : "holes"}.` : "Nothing was known against it.";
    return [
      { day: s.from, text: `${start}${after}. ${state}`, bad: s.known.length > 0 },
      ...s.holes.map((h) => ({ day: h.day, text: `A hole in ${s.version} was published: ${h.title}`, bad: true })),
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
  "Choices and moves are dated as the agency entered them. Holes are dated as their public records are. This doesn’t show whether a site was attacked.";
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
