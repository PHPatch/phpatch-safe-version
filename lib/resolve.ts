import { AMBIGUOUS, aliasSlug } from "./aliases.ts";
import { findSlug, lookup, titleMatches } from "./directory.ts";
import { recordKey } from "./names.ts";
import { normaliseName } from "./parse.ts";

export interface NameTables {
  /** Popular plugins on WordPress.org: name to slug. */
  popular: Record<string, string>;
  /** Names in the vulnerability data: name to every slug that has it. */
  recorded: Record<string, string[]>;
}

const own = <T>(o: Record<string, T>, k: string): T | null => (Object.hasOwn(o, k) ? o[k] : null);

/**
 * Finds the plugin behind a display name, or null when that isn't certain.
 * The vulnerability data only names plugins that had a hole, so a match there
 * proves nothing by itself: a healthy or better-known plugin can share the name.
 */
export async function resolveName(name: string, tables: NameTables, fetcher: typeof fetch, mayAsk: () => boolean): Promise<string | null> {
  const key = normaliseName(name);
  if (!key) return null;
  const short = recordKey(name);
  const alias = aliasSlug(name);
  if (!alias && AMBIGUOUS.has(key)) return null;
  const known = alias ?? own(tables.popular, key) ?? own(tables.popular, short);
  if (known !== null) return known || null;

  const recorded = own(tables.recorded, key) ?? [];
  const same = key.replace(/ /g, "-");
  if (recorded.includes(same)) return same;

  if (!mayAsk()) return null;
  const direct = await lookup(same, fetcher);
  if (direct.name && titleMatches(direct.name, name)) return same;
  const found = await findSlug(name, fetcher);
  // WordPress.org didn't answer, or several plugins there have this name.
  if (direct.status === "unavailable" || found.status === "unavailable" || found.status === "several") return null;
  if (found.slug) return !recorded.length || recorded.includes(found.slug) ? found.slug : null;
  return recorded.length === 1 ? recorded[0] : null;
}
