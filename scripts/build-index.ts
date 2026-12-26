/**
 * Compiles the Wordfence Intelligence feed into data/index/.
 * With WORDFENCE_API_KEY: live data, and any failure fails the build, so the
 * previous deployment stays up instead of one with missing data.
 * Without it: invented sample plugins, and the site says so on every page.
 */
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { compileFeed } from "../lib/compile.ts";
import { addRecentCves } from "../lib/cve.ts";
import type { CveFile } from "../lib/cve.ts";
import { cleanKey } from "../lib/key.ts";
import { fetchPopular, popularNames } from "../lib/popular.ts";
import type { IndexMeta } from "../lib/types.ts";

const FEED = "https://www.wordfence.com/api/intelligence/v3/vulnerabilities/production";
const OUT = new URL("../data/index/", import.meta.url);
const key = cleanKey(process.env.WORDFENCE_API_KEY);

async function live() {
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(FEED, {
      headers: { Authorization: `Bearer ${key}` },
      signal: AbortSignal.timeout(300_000),
    });
    if (res.ok) return res.json();
    // Never retry a 429: Wordfence allows about one download per 30 minutes, and
    // asking again can get the key suspended.
    if (res.status === 429) {
      throw new Error("Wordfence's download limit is reached (429). Wait at least 30 minutes before building again.");
    }
    if (attempt === 3 || res.status < 500) {
      throw new Error(`Wordfence feed answered ${res.status}. Check WORDFENCE_API_KEY.`);
    }
    await new Promise((r) => setTimeout(r, attempt * 30_000));
  }
}

const feed = key
  ? await live()
  : JSON.parse(await readFile(new URL("../tests/fixtures/sample-feed.json", import.meta.url), "utf8"));
const built = compileFeed(feed as Record<string, unknown>);
if (key && built.plugins < 1000) throw new Error(`Feed holds only ${built.plugins} plugins; refusing to publish it.`);

const cves: CveFile | null = key
  ? JSON.parse(await readFile(new URL("../data/cve-recent.json", import.meta.url), "utf8"))
  : null;

let popular: Record<string, string> = {};
if (key) {
  try {
    popular = popularNames(await fetchPopular());
  } catch (e) {
    // Names are then checked one by one with WordPress.org, and doubtful ones aren't answered.
    console.warn(`Could not get the list of popular plugins: ${e instanceof Error ? e.message : e}`);
  }
}
const added = cves ? addRecentCves(built, cves, popular) : 0;

const meta: IndexMeta = {
  mode: key ? "live" : "sample",
  builtAt: new Date().toISOString(),
  cveAsOf: cves?.asOf ?? null,
  plugins: built.plugins,
  records: built.records,
  notices: built.notices,
};
await rm(OUT, { recursive: true, force: true });
await mkdir(OUT, { recursive: true });
const write = (name: string, data: unknown) => writeFile(new URL(name, OUT), JSON.stringify(data));
for (let i = 0; i < 256; i++) {
  const id = i.toString(16).padStart(2, "0");
  await write(`${id}.json`, built.shards.get(id) ?? {});
}
await write("names.json", built.names);
await write("popular.json", popular);
await write("loose.json", (built as { loose?: object }).loose ?? {});
await write("meta.json", meta);
console.log(`Index: ${meta.mode} data, ${Object.keys(popular).length} popular names, ${meta.plugins} plugins, ${meta.records} vulnerability entries, ${added} of them only in the CVE List, ${Object.keys((built as { loose?: object }).loose ?? {}).length} more names to match on request.`);
