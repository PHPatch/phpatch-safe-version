import { stopAlerts } from "../../../lib/watcher.ts";

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** Turns alert emails off. The address comes from the email itself, so no sign-in is needed. */
export async function POST(req: Request) {
  const t = new URL(req.url).searchParams.get("t") ?? "";
  if (!process.env.AMPLIFY_BACKEND_URL || !UUID.test(t)) return new Response(null, { status: 303, headers: { Location: "/stop?done=no" } });
  const done = await stopAlerts(t).then(() => "yes", () => "no");
  return new Response(null, { status: 303, headers: { Location: `/stop?done=${done}` } });
}
