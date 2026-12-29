import { bearer, isScheduler } from "../../../lib/scheduler.ts";
import { asAgency, watch } from "../../../lib/watcher.ts";

const answer = (status: number, body: object) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

/**
 * AWS calls this on a schedule with WATCH_TOKEN, to recheck every agency. A signed-in
 * agency can call it with its own token, and the database then shows it only its own rows.
 */
export async function POST(req: Request) {
  if (!process.env.AMPLIFY_BACKEND_URL) return answer(503, { error: "This deployment has no database." });
  const token = bearer(req);
  if (!token) return answer(401, { error: "Sign in first." });
  const scheduled = isScheduler(req);
  if (!scheduled && token.split(".").length !== 3) return answer(401, { error: "Sign in first." });
  try {
    const done = await watch(scheduled ? undefined : asAgency(token));
    return answer(200, done);
  } catch (e) {
    console.error("watch failed:", e instanceof Error ? e.message : "unknown error");
    return answer(500, { error: "The recheck did not finish. Try again in a minute." });
  }
}
