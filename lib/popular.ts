import { normaliseName } from "./parse.ts";
import { headOf, recordKey } from "./names.ts";

/**
 * The most-used plugins on WordPress.org, by display name. An obscure plugin can
 * carry a popular one's exact name in the vulnerability data, so without this
 * list "Disable Comments" was read as a small lookalike.
 */
export function popularNames(plugins: { slug: string; title: string }[]): Record<string, string> {
  const full = new Map<string, Set<string>>();
  const head = new Map<string, Set<string>>();
  const add = (m: Map<string, Set<string>>, k: string, slug: string) => k.length > 2 && m.set(k, (m.get(k) ?? new Set()).add(slug));
  for (const { slug, title } of plugins) {
    add(full, normaliseName(title), slug);
    add(head, recordKey(headOf(title)), slug);
  }
  const out: Record<string, string> = {};
  for (const m of [head, full])
    for (const [name, slugs] of m) {
      const same = name.replace(/ /g, "-");
      // Two popular plugins with one name: only a matching slug can settle it.
      const slug = slugs.size === 1 ? [...slugs][0] : slugs.has(same) ? same : null;
      if (slug) out[name] = slug;
      else delete out[name];
    }
  return out;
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
