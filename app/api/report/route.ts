import { reply, sortReport } from "../../../lib/feed.ts";
import { MAX_CHARS, MAX_PLUGINS, parseInput } from "../../../lib/parse.ts";
import { bearer } from "../../../lib/scheduler.ts";
import { checkList } from "../../../lib/source.ts";
import { fileReport, openReport } from "../../../lib/watcher.ts";

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
// Plain text, because a person reads it in a terminal.
const say = (status: number, text: string) => new Response(`${text.trimEnd()}\n`, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });

/** A client site reports its own plugins here, with the key made for that one site. */
export async function POST(req: Request) {
  if (!process.env.AMPLIFY_BACKEND_URL) return say(503, "This deployment has no database.");
  const key = bearer(req) ?? "";
  if (!UUID.test(key)) return say(401, "That key isn't right. Copy the command again from Client sites.");
  if (Number(req.headers.get("content-length") ?? 0) > MAX_CHARS) return say(413, "That list is too long.");
  const body = await req.text();
  if (body.length > MAX_CHARS) return say(413, "That list is too long.");
  const items = parseInput(body);
  // An empty list means the command failed, not that every plugin is gone.
  if (!items.length || !items.some((i) => i.slug && i.version)) return say(422, "No plugins arrived, so nothing was changed. Run the command in the folder WordPress is in.");
  if (items.length > MAX_PLUGINS) return say(422, `That is ${items.length} plugins. A site can report up to ${MAX_PLUGINS}.`);
  try {
    const open = await openReport(key);
    if (!open) return say(401, "That key isn't in use anymore. Copy the command again from Client sites.");
    if (open === "wait") return say(429, "This site reported a moment ago. Try again in 20 seconds.");
    const { results } = await checkList(items.map((i) => `${i.slug ?? i.name} ${i.version ?? ""}`.trim()).join("\n"));
    const sorted = sortReport(items, results);
    const filed = await fileReport(key, sorted, results);
    return say(200, reply(filed, sorted.plugins, results, sorted.unmatched));
  } catch (e) {
    const why = e instanceof Error ? e.message : "";
    if (/too_many_plugins/.test(why)) return say(422, "This account is full: it can hold 1,000 plugins for now.");
    console.error("report failed:", why || "unknown error");
    return say(500, "The report did not finish, and nothing was changed. It will be tried again next time.");
  }
}
