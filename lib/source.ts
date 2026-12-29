import { check } from "./check.ts";
import { parseInput } from "./parse.ts";
import { getMeta } from "./store.ts";
import type { IndexMeta, Report } from "./types.ts";

/**
 * A preview has no Wordfence key of its own, because Wordfence allows about one
 * download every 30 minutes. With CHECK_API set, it asks the live checker instead.
 */
const REMOTE = process.env.CHECK_API;

export async function checkList(list: string): Promise<Report> {
  if (!REMOTE) return check(parseInput(list));
  const res = await fetch(REMOTE, {
    method: "POST", cache: "no-store", signal: AbortSignal.timeout(20_000),
    headers: { "Content-Type": "application/json" }, body: JSON.stringify({ list }),
  });
  if (!res.ok) throw new Error(`The live checker answered ${res.status}`);
  return res.json();
}

export const dataMeta = async (): Promise<IndexMeta> => (REMOTE ? (await checkList("akismet 5.0")).meta : getMeta());
