import { createClient } from "@aws-amplifygen3/backend-client-js";
import { fromNodeProviderChain } from "@aws-sdk/credential-providers";
import { APP } from "./brand.ts";
import { type Due, type Email, emails } from "./alert.ts";
import { checkList } from "./source.ts";
import type { Result } from "./types.ts";
import { batches, changesFor, keyOf } from "./watch.ts";
import type { Change, Pick } from "./watch.ts";

const PAGE = 1000;
const FIELDS = "id, owner_id, slug, version, known";
const url = () => process.env.AMPLIFY_BACKEND_URL!;

type Client = ReturnType<typeof createClient<any>>;
/** Signs with this deployment's AWS role and bypasses row level security: server code only. */
const watcher = (): Client => createClient<any>(url(), { awsCredentialsProvider: fromNodeProviderChain() });
/** Acts as one signed-in agency, so the database decides which rows it may see. */
export const asAgency = (token: string): Client =>
  createClient<any>(url(), process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY!, { webTokenProvider: () => token });

function must<T>({ data, error }: { data: T; error: { code?: string; message: string } | null }): T {
  if (error) throw new Error(`${error.code ?? ""} ${error.message}`.trim());
  return data;
}

async function everyPick(reader: Client): Promise<Pick[]> {
  const all: Pick[] = [];
  for (let last = 0; ; ) {
    const page = must(await reader.from("picks").select(FIELDS).gt("id", last).order("id").limit(PAGE)) as Pick[];
    if (!page.length) return all;
    all.push(...page);
    last = page[page.length - 1].id;
  }
}

/** Rechecks the versions agencies chose, and records holes that weren't known when they chose them. */
export async function watch(reader: Client = watcher()) {
  const picks = await everyPick(reader);
  const found = new Map<string, Result>();
  for (const list of batches(picks)) for (const r of (await checkList(list)).results) found.set(keyOf(r), r);

  const changes: Change[] = [];
  const checked: number[] = [];
  for (const p of picks) {
    const c = changesFor(p, found.get(keyOf(p)));
    if (!c) continue;
    checked.push(p.id);
    changes.push(...c);
  }
  const writer = watcher();
  for (let i = 0; i < changes.length; i += 500)
    must(await writer.from("changes").upsert(changes.slice(i, i + 500), { onConflict: "pick_id,version,hole", ignoreDuplicates: true }));
  const now = new Date().toISOString();
  for (let i = 0; i < checked.length; i += 200)
    must(await writer.from("picks").update({ checked_at: now }).in("id", checked.slice(i, i + 200)));
  return { picks: picks.length, checked: checked.length, changes: changes.length };
}

/** The emails to send now, one for each agency with something new. */
export async function dueAlerts(): Promise<Email[]> {
  return emails(must(await watcher().rpc("due_alerts")) as Due[], APP);
}

export async function alertsSent(ids: number[]) {
  const writer = watcher();
  const now = new Date().toISOString();
  for (let i = 0; i < ids.length; i += 200) must(await writer.from("changes").update({ emailed_at: now }).in("id", ids.slice(i, i + 200)));
}

export async function stopAlerts(stop: string) {
  must(await watcher().from("alerts").delete().eq("stop", stop));
}
