import { MAX_CHARS, MAX_PLUGINS, parseInput } from "../../../lib/parse.ts";
import { checkList } from "../../../lib/source.ts";

// Anyone may call this from their own site: it holds no accounts, cookies or secrets.
const OPEN = { "Cache-Control": "no-store", "Access-Control-Allow-Origin": "*" };

export const OPTIONS = () =>
  new Response(null, { status: 204, headers: { ...OPEN, "Access-Control-Allow-Methods": "POST", "Access-Control-Allow-Headers": "Content-Type", "Access-Control-Max-Age": "86400" } });

const fail = (status: number, error: string) =>
  Response.json({ error }, { status, headers: OPEN });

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
    return Response.json(await checkList(list), { headers: OPEN });
  } catch (e) {
    console.error("check failed:", e instanceof Error ? e.message : "unknown error");
    return fail(500, "The check did not finish. Try again in a minute.");
  }
}
