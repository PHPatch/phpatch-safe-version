import type { DirectoryInfo } from "./types.ts";
import { headOf } from "./names.ts";
import { normaliseName } from "./parse.ts";
import { decode } from "./popular.ts";

const TTL = 60 * 60 * 1000;
const TIMEOUT = 1500;
const cache = new Map<string, { at: number; info: DirectoryInfo }>();

/** The whole title, or the title without its tagline, is this name. */
export const titleMatches = (title: string, name: string) =>
  [title, headOf(title)].some((t) => normaliseName(t) === normaliseName(name));

export type Found = { status: "found" | "none" | "several" | "unavailable"; slug: string | null };

/** Asks the WordPress.org directory whether a plugin exists, is closed, and its latest version. */
export async function lookup(slug: string, fetcher: typeof fetch = fetch): Promise<DirectoryInfo> {
  const hit = cache.get(slug);
  if (hit && Date.now() - hit.at < TTL) return hit.info;
  const q = new URLSearchParams({ action: "plugin_information", "request[slug]": slug });
  for (const f of ["sections", "versions", "screenshots", "reviews", "contributors", "tags", "banners"]) {
    q.set(`request[fields][${f}]`, "0");
  }
  let info: DirectoryInfo;
  try {
    const res = await fetcher(`https://api.wordpress.org/plugins/info/1.2/?${q}`, {
      signal: AbortSignal.timeout(TIMEOUT),
      cache: "no-store",
    });
    const d = await res.json();
    if (d?.closed || d?.error === "closed") {
      info = {
        status: "closed",
        name: d.name ? decode(String(d.name)) : undefined,
        closedReason: d.reason_text ? String(d.reason_text) : undefined,
      };
    } else if (typeof d?.error === "string" && /not found/i.test(d.error)) {
      info = { status: "missing" };
    } else if (typeof d?.version === "string") {
      info = {
        status: "listed",
        name: decode(String(d.name ?? slug)),
        latest: d.version,
        lastUpdated: /^\d{4}-\d\d-\d\d/.exec(d.last_updated ?? "")?.[0],
      };
    } else {
      return { status: "unavailable" };
    }
  } catch {
    return { status: "unavailable" };
  }
  if (cache.size > 5000) cache.clear();
  cache.set(slug, { at: Date.now(), info });
  return info;
}

/**
 * Site Health lists display names, not slugs. Accepts a match only when exactly
 * one directory plugin carries that name, so a lookalike is never reported on.
 * A title with a tagline ("Foo Forms – Contact Form Builder") counts only when
 * the slug is that same name too ("foo-forms").
 */
export async function findSlug(name: string, fetcher: typeof fetch = fetch): Promise<Found> {
  const q = new URLSearchParams({
    action: "query_plugins",
    "request[search]": name,
    "request[per_page]": "10",
    "request[fields][description]": "0",
    "request[fields][sections]": "0",
  });
  try {
    const res = await fetcher(`https://api.wordpress.org/plugins/info/1.2/?${q}`, {
      signal: AbortSignal.timeout(TIMEOUT),
      cache: "no-store",
    });
    const d = await res.json();
    const want = normaliseName(name);
    if (!Array.isArray(d?.plugins)) return { status: "unavailable", slug: null };
    const all: { name?: string; slug?: string }[] = d.plugins;
    const title = (p: { name?: string }) => decode(String(p?.name ?? ""));
    const exact = all.filter((p) => normaliseName(title(p)) === want);
    const hits = exact.length
      ? exact
      : all.filter((p) => p?.slug === want.replace(/ /g, "-") && titleMatches(title(p), name));
    if (hits.length > 1) return { status: "several", slug: null };
    const slug = hits[0]?.slug ?? "";
    return /^[a-z0-9_-]+$/.test(slug) ? { status: "found", slug } : { status: "none", slug: null };
  } catch {
    return { status: "unavailable", slug: null };
  }
}
