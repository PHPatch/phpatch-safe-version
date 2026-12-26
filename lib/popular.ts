import { normaliseName } from "./parse.ts";
import { headOf, recordKey } from "./names.ts";

/**
 * The most-used plugins on WordPress.org, by display name, from the most used down.
 * "" marks a name that several of them share, when nothing shows which one is meant.
 */
export function popularNames(plugins: { slug: string; title: string }[]): Record<string, string> {
  const names = new Map<string, string[]>();
  for (const { slug, title } of plugins)
    for (const name of new Set([normaliseName(title), recordKey(headOf(title))])) {
      const slugs = names.get(name) ?? [];
      if (name.length > 2 && !slugs.includes(slug)) names.set(name, [...slugs, slug]);
    }
  // "Disable Comments" is the start of one title and all of another. The plugin with
  // the matching slug has the name, but only when it is also the most used.
  return Object.fromEntries([...names].map(([name, slugs]) =>
    [name, slugs.length === 1 || slugs[0] === name.replace(/ /g, "-") ? slugs[0] : ""]));
}

const PAGES = 6;

/** Asks WordPress.org for its 1,200 most-used plugins. */
export async function fetchPopular(fetcher: typeof fetch = fetch): Promise<{ slug: string; title: string }[]> {
  const out: { slug: string; title: string }[] = [];
  for (let page = 1; page <= PAGES; page++) {
    const q = new URLSearchParams({ action: "query_plugins", "request[browse]": "popular", "request[per_page]": "200", "request[page]": String(page) });
    for (const f of ["description", "sections", "versions", "ratings", "icons", "banners", "screenshots", "tags"]) q.set(`request[fields][${f}]`, "0");
    const res = await fetcher(`https://api.wordpress.org/plugins/info/1.2/?${q}`, { signal: AbortSignal.timeout(30_000) });
    if (!res.ok) throw new Error(`WordPress.org answered ${res.status}`);
    for (const p of (await res.json())?.plugins ?? [])
      if (/^[a-z0-9_-]+$/.test(p?.slug ?? "") && p.name) out.push({ slug: p.slug, title: decode(String(p.name)) });
  }
  return out;
}

export const decode = (s: string) =>
  s.replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n))).replace(/&quot;/g, '"').replace(/&amp;/g, "&");
