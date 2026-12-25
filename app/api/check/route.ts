import { check } from "../../../lib/check.ts";
import { MAX_CHARS, MAX_PLUGINS, parseInput } from "../../../lib/parse.ts";

const fail = (status: number, error: string) =>
  Response.json({ error }, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(req: Request) {
  const body = await req.text();
  if (body.length > MAX_CHARS * 2) return fail(413, "That list is too long. Paste only the plugin list.");
  let list: unknown;
  try {
    list = JSON.parse(body)?.list;
  } catch {
    return fail(400, 'Send JSON like {"list": "akismet 5.3"}.');
  }
  if (typeof list !== "string" || !list.trim()) return fail(400, "Paste at least one plugin to check.");
  if (list.length > MAX_CHARS) return fail(413, "That list is too long. Paste only the plugin list.");

  const items = parseInput(list);
  if (!items.length) return fail(422, "No plugins found in that text. Put one plugin and its version on each line.");
  if (items.length > MAX_PLUGINS)
    return fail(422, `That is ${items.length} plugins. Check up to ${MAX_PLUGINS} at a time.`);
  try {
    // The list is used for this answer only. It is never logged or stored.
    return Response.json(await check(items), { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("check failed:", e instanceof Error ? e.message : "unknown error");
    return fail(500, "The check did not finish. Try again in a minute.");
  }
}
