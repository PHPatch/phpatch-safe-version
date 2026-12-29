/**
 * Sets up one agency with a real inbox on a deployed app, to check the confirmation
 * email and what is due. Open the emailed link, then run in `db query`: select * from due_alerts();
 *
 *   APP=... EMAIL=... AMPLIFY_BACKEND_URL=... AMPLIFY_BACKEND_PUBLISHABLE_KEY=... \
 *     node --experimental-strip-types scripts/alert-check.ts
 *
 * The password is random and never printed. Delete the user afterwards.
 */
import { randomBytes } from "node:crypto";
import { createClient } from "@aws-amplifygen3/backend-client-js";

const { APP, EMAIL, AMPLIFY_BACKEND_URL: URL_, AMPLIFY_BACKEND_PUBLISHABLE_KEY: KEY } = process.env;
if (!APP || !EMAIL || !URL_ || !KEY ) throw new Error("Set APP, EMAIL, AMPLIFY_BACKEND_URL and AMPLIFY_BACKEND_PUBLISHABLE_KEY.");
if (!/preview/.test(APP) && process.env.ON_LIVE !== "yes") throw new Error("This makes a test account. To run it on a live app, set ON_LIVE=yes.");
const c = createClient<any>(URL_, KEY);
const say = (what: string, error: unknown) => console.log(error ? `FAIL ${what} ${JSON.stringify(error)}` : `PASS ${what}`);
say("sign-up", (await c.auth.signUp.email({ email: EMAIL, password: randomBytes(18).toString("base64url"), name: "alert check" })).error);
say("alerts on", (await c.from("alerts").insert({})).error);
const site = await c.from("sites").insert({ name: "Bluebird Bakery" }).select("id").single();
say("pick", (await c.from("picks").insert({ site_id: (site.data as { id: number }).id, slug: "wp-rocket", name: "WP Rocket", version: "3.24.2", known: [], chosen_at: "2026-12-10T12:00:00Z" })).error);
const { data } = await c.auth.getSession();
const w = await fetch(`${APP}/api/watch`, { method: "POST", headers: { Authorization: `Bearer ${data.session!.access_token}` } });
say("recheck", w.ok ? null : w.status);
say("confirmation email", (await c.auth.resendVerificationEmail({ email: EMAIL, callbackURL: `${APP}/sites` })).error);
