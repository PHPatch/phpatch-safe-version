import { normaliseName } from "./parse.ts";

/** "New User Approve Plugin" and "All-In-One Security (AIOS)" as other sources write them. */
export function recordKey(name: string): string {
  return normaliseName(name.replace(/\([^)]*\)/g, " ")).replace(/ (for )?(wordpress )?plugin$/, "") || normaliseName(name);
}

/** The title without its tagline: "Foo Forms – Contact Form Builder" is "Foo Forms". */
export const headOf = (title: string) => title.split(/\s[–—|-]\s|:\s/)[0];

/** Every name a record might use for one plugin: its slug, its full title, and the title without the tagline. */
export function namesOf(slug: string | null, titles: (string | null | undefined)[]): Set<string> {
  const out = new Set<string>();
  const words = slug ? normaliseName(slug) : "";
  if (words) out.add(words);
  for (const title of titles) {
    if (!title) continue;
    out.add(recordKey(title));
    const head = recordKey(headOf(title));
    // One generic word, as in "Forms: The Plugin", counts only when the slug has it too.
    if (head.includes(" ") || (head && words.includes(head))) out.add(head);
  }
  out.delete("");
  return out;
}
