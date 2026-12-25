import { readFile } from "node:fs/promises";
import path from "node:path";
import type { IndexMeta, PluginEntry, Shard } from "./types.ts";
import { normaliseName } from "./parse.ts";
import { shardOf } from "./shard.ts";

const DIR = path.join(process.cwd(), "data", "index");
const cache = new Map<string, Promise<unknown>>();

function load<T>(file: string): Promise<T> {
  let p = cache.get(file) as Promise<T> | undefined;
  if (!p) {
    p = readFile(path.join(DIR, file), "utf8").then((t) => JSON.parse(t) as T);
    p.catch(() => cache.delete(file));
    cache.set(file, p);
  }
  return p;
}

export const getMeta = () => load<IndexMeta>("meta.json");

export async function getEntry(slug: string): Promise<PluginEntry | null> {
  const shard = await load<Shard>(`${shardOf(slug)}.json`);
  return Object.hasOwn(shard, slug) ? shard[slug] : null;
}

/** Only answers when a display name belongs to exactly one plugin. */
export async function slugForName(name: string): Promise<string | null> {
  const names = await load<Record<string, string[]>>("names.json");
  const key = normaliseName(name);
  const hit = Object.hasOwn(names, key) ? names[key] : [];
  return hit.length === 1 ? hit[0] : null;
}
