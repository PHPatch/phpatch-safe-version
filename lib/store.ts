import { readFile } from "node:fs/promises";
import path from "node:path";
import { namesOf } from "./names.ts";
import type { IndexMeta, LooseVuln, PluginEntry, Shard } from "./types.ts";
import type { NameTables } from "./resolve.ts";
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

/** Recent holes whose record names this plugin without giving its slug. */
export async function looseVulns(slug: string | null, titles: (string | null | undefined)[], current?: string): Promise<LooseVuln[]> {
  const loose = await load<Record<string, LooseVuln[]>>("loose.json");
  const pick = (keys: Set<string>, shared: boolean) =>
    [...keys].flatMap((k) => (Object.hasOwn(loose, k) ? loose[k] : [])).filter((v) => shared || !v.shared);
  const found = [...pick(namesOf(slug, titles), false), ...pick(namesOf(null, [current]), true)];
  return [...new Map(found.map((v) => [v.id, v])).values()];
}

export const getTables = async (): Promise<NameTables> => ({
  popular: await load<Record<string, string>>("popular.json"),
  recorded: await load<Record<string, string[]>>("names.json"),
});
