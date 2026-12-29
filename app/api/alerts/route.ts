import { alertsSent, dueAlerts } from "../../../lib/watcher.ts";
import { isScheduler } from "../../../lib/scheduler.ts";

const answer = (status: number, body: object) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

/**
 * The scheduled AWS Lambda function asks what to email, sends it with Amazon SES,
 * and reports back. The app itself holds no permission to send email.
 */
export async function POST(req: Request) {
  if (!process.env.AMPLIFY_BACKEND_URL) return answer(503, { error: "This deployment has no database." });
  if (!isScheduler(req)) return answer(401, { error: "Not allowed." });
  const body = await req.json().catch(() => null);
  try {
    if (body?.do === "due") return answer(200, { emails: await dueAlerts() });
    if (body?.do === "sent" && Array.isArray(body.ids) && body.ids.length <= 2000 && body.ids.every(Number.isSafeInteger)) {
      await alertsSent(body.ids);
      return answer(200, { ok: true });
    }
    return answer(400, { error: "Say what to do: due or sent." });
  } catch (e) {
    console.error("alerts failed:", e instanceof Error ? e.message : "unknown error");
    return answer(500, { error: "The alerts could not be read." });
  }
}
