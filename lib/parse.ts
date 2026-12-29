import type { InputItem } from "./types.ts";

export const MAX_PLUGINS = 200;
export const MAX_CHARS = 100_000;

const SLUG = /^[a-z0-9][a-z0-9_-]{0,199}$/i;
const VERSION = /^v?\d[\w.+-]{0,60}$/i;

export const normaliseName = (s: string) =>
  // "Classic Editor +" and "Classic Editor" are two different plugins.
  s.toLowerCase().replace(/&amp;/g, "&").replace(/\+\s*$/, " plus").replace(/[^\p{L}\p{N}]+/gu, " ").trim();

const cleanVersion = (s: unknown): string | null => {
  const v = String(s ?? "").trim();
  return VERSION.test(v) ? v.replace(/^v/i, "") : null;
};

function item(id: string, version: unknown): InputItem | null {
  // "akismet/akismet.php" is how WordPress stores active plugins.
  const s = id.trim().replace(/^["'`]|["'`]$/g, "").replace(/\/[^/]*\.php$/i, "").replace(/\.php$/i, "");
  if (!s) return null;
  const v = cleanVersion(version);
  return SLUG.test(s)
    ? { slug: s.toLowerCase(), name: null, version: v }
    : { slug: null, name: s.slice(0, 200), version: v };
}

function fromJson(text: string): InputItem[] | null {
  if (!/^\s*[[{]/.test(text)) return null;
  try {
    const data = JSON.parse(text);
    if (!Array.isArray(data)) return null;
    return data.flatMap((p) => {
      if (typeof p === "string") return item(p, null) ?? [];
      if (!p || typeof p !== "object") return [];
      if (p.status === "dropin") return [];
      return item(String(p.slug ?? p.name ?? ""), p.version) ?? [];
    });
  } catch {
    return null;
  }
}

function fromTable(lines: string[]): InputItem[] | null {
  for (const sep of ["|", "\t", ","]) {
    const split = (l: string) =>
      l.trim().replace(/^\||\|$/g, "").split(sep).map((c) => c.trim().replace(/^"|"$/g, ""));
    const at = lines.findIndex((l) => {
      const c = split(l).map((x) => x.toLowerCase());
      return c.length > 1 && c.includes("version") && (c.includes("name") || c.includes("slug"));
    });
    if (at < 0) continue;
    const head = split(lines[at]).map((x) => x.toLowerCase());
    const id = head.includes("slug") ? head.indexOf("slug") : head.indexOf("name");
    const ver = head.indexOf("version");
    const status = head.indexOf("status");
    return lines.slice(at + 1).flatMap((l) => {
      const c = split(l);
      if (c.length < 2 || /^\s*\+?-{2,}/.test(l) || c[status] === "dropin") return [];
      return item(c[id] ?? "", c[ver]) ?? [];
    });
  }
  return null;
}

/** Tools > Site Health > Info > "Copy site info to clipboard". */
function fromSiteHealth(lines: string[]): InputItem[] | null {
  if (!lines.some((l) => /^###\s*wp-(mu-)?plugins/i.test(l))) return null;
  let inside = false;
  const out: InputItem[] = [];
  for (const l of lines) {
    const h = /^###\s*(\S+)/.exec(l);
    if (h) {
      inside = /^wp-(mu-)?plugins/i.test(h[1]);
      continue;
    }
    const m = inside && /^(.+?):\s+(?:author:.*?,\s*)?version:\s*([^,\s]+)/i.exec(l);
    // Always a display name here, even when it happens to look like a slug.
    if (m) out.push({ slug: null, name: m[1].trim().slice(0, 200), version: cleanVersion(m[2]) });
  }
  return out;
}

/** "akismet 5.3, woocommerce 8.0" is two plugins; "akismet, 5.3" is one. */
function splitLine(line: string): string[] {
  const parts = line.split(/[,;]/).map((p) => p.trim()).filter(Boolean);
  return parts.length > 1 && parts.every((p) => /^[^\d\s].*[\s=:@]v?\d[\w.+-]*$/.test(p)) ? parts : [line];
}

function fromLines(lines: string[]): InputItem[] {
  return lines.flatMap(splitLine).flatMap((raw) => {
    const l = raw.trim().replace(/^[-*•]\s+/, "").replace(/[,;]+$/, "");
    if (!l || /^(#|\/\/|\+-)/.test(l)) return [];
    // "wp-rocket latest" names a plugin but no usable version, so ask for the version.
    const noVersion = /^([a-z0-9]+(?:-[a-z0-9]+)+)\s+(?!v?\d)(\S+)$/.exec(l);
    if (noVersion) {
      const found = item(noVersion[1], null);
      return found ? { ...found, typed: noVersion[2].slice(0, 40) } : [];
    }
    const m = /^(.*?)(?:\s*(?:==|[:=@,;|\t])\s*|\s+)(?:version:?\s*)?(v?\d[\w.+-]*)$/i.exec(l);
    return (m && m[1].trim() ? item(m[1], m[2]) : item(l, null)) ?? [];
  });
}

export function parseInput(text: string): InputItem[] {
  const lines = text.replace(/\r/g, "").split("\n").filter((l) => l.trim());
  const items = fromJson(text) ?? fromSiteHealth(lines) ?? fromTable(lines) ?? fromLines(lines);
  const seen = new Set<string>();
  return items.filter((i) => {
    const key = `${i.slug ?? normaliseName(i.name ?? "")}@${i.version}`;
    return seen.has(key) ? false : (seen.add(key), true);
  });
}
