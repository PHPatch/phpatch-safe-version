/**
 * Runs two agencies against a deployed preview and proves neither can reach the other's clients.
 *
 *   APP=https://<preview> AMPLIFY_BACKEND_URL=... AMPLIFY_BACKEND_PUBLISHABLE_KEY=... \
 *     node --experimental-strip-types scripts/privacy-check.ts
 *
 * Passwords are random and never printed. Delete the two printed users afterwards:
 *   aws amplifygen3 backend user delete --env preview --email <email> --yes
 */
import { randomBytes } from "node:crypto";
import { createClient } from "@aws-amplifygen3/backend-client-js";

const { APP, AMPLIFY_BACKEND_URL: URL_, AMPLIFY_BACKEND_PUBLISHABLE_KEY: KEY } = process.env;
if (!APP || !URL_ || !KEY) throw new Error("Set APP, AMPLIFY_BACKEND_URL and AMPLIFY_BACKEND_PUBLISHABLE_KEY.");
if (!/preview/.test(APP) && process.env.ON_LIVE !== "yes") throw new Error("This makes test accounts. To run it on a live app, set ON_LIVE=yes.");

let failed = 0;
const ok = (what: string, pass: boolean, saw: unknown = "") => {
  if (!pass) failed++;
  console.log(`${pass ? "PASS" : "FAIL"} ${what}${pass ? "" : ` (${JSON.stringify(saw)})`}`);
};
const run = randomBytes(3).toString("hex");
async function agency(name: string) {
  const c = createClient<any>(URL_!, KEY!);
  const email = `test-${name}-${run}@example.com`;
  const password = randomBytes(18).toString("base64url");
  const up = await c.auth.signUp.email({ email, password, name });
  if (up.error) throw new Error(`sign-up ${up.error.code}`);
  console.log(`USER ${email}`);
  await c.auth.signOut();
  const wrong = await c.auth.signIn.email({ email, password: "not-the-password" });
  ok(`${name}: a wrong password is refused`, wrong.error?.code === "INVALID_EMAIL_OR_PASSWORD", wrong.error?.code);
  const back = await c.auth.signIn.email({ email, password });
  ok(`${name}: can sign in again`, !back.error, back.error?.code);
  const { data } = await c.auth.getSession();
  return { c, id: data.session!.user.id as string, token: data.session!.access_token as string };
}
const watch = (token: string) =>
  fetch(`${APP}/api/watch`, { method: "POST", headers: { Authorization: `Bearer ${token}` } }).then(async (r) => ({ status: r.status, body: await r.json() }));

const a = await agency("a");
const b = await agency("b");

// Agency A saves a client that chose WP Rocket 3.24.2 before its two later holes were public.
const site = await a.c.from("sites").insert({ name: "Bluebird Bakery" }).select("id").single();
ok("A saves a client site", !site.error, site.error);
const siteId = (site.data as { id: number }).id;
const pick = await a.c.from("picks").insert({ site_id: siteId, slug: "wp-rocket", name: "WP Rocket", version: "3.24.2", known: [], chosen_at: "2026-12-10T12:00:00Z" }).select("id").single();
ok("A saves a plugin", !pick.error, pick.error);
const pickId = (pick.data as { id: number }).id;

const w = await watch(a.token);
ok("A's recheck finds 2 new holes", w.status === 200 && w.body.picks === 1 && w.body.changes === 2, w);
const found = await a.c.from("changes").select("hole, target").order("hole");
ok("A sees both, with 3.24.4 to move to", JSON.stringify(found.data) === JSON.stringify([{ hole: "CVE-2026-147313", target: "3.24.4" }, { hole: "CVE-2026-147316", target: "3.24.4" }]), found);
await watch(a.token);
ok("Checking again adds no duplicates", (await a.c.from("changes").select("id")).data?.length === 2);

ok("A turns alerts on", !(await a.c.from("alerts").insert({})).error);
ok("A moves to 3.24.4", !(await a.c.from("picks").update({ version: "3.24.4", known: [], chosen_at: new Date().toISOString() }).eq("id", pickId)).error);
const past = await a.c.from("moves").select("version, next_version");
ok("The move is in A's history", JSON.stringify(past.data) === JSON.stringify([{ version: "3.24.2", next_version: "3.24.4" }]), past);
ok("Nobody can write their own history", !!(await a.c.from("moves").insert({ pick_id: pickId, version: "1", known: [], chosen_at: new Date().toISOString(), until: new Date().toISOString(), next_version: "2" })).error);
ok("Nobody can edit their history", !!(await a.c.from("moves").update({ version: "1" }).gt("id", 0)).error);
ok("Nobody can list who gets emailed", !!(await a.c.rpc("due_alerts")).error);
const asked = await fetch(`${APP}/api/alerts`, { method: "POST", headers: { Authorization: `Bearer ${a.token}`, "Content-Type": "application/json" }, body: '{"do":"due"}' });
ok("The email list needs the server's secret", asked.status === 401, asked.status);

// The site reports its own plugins, as the command on its server would.
const report = (key: string, list: unknown) =>
  fetch(`${APP}/api/report`, { method: "POST", headers: { Authorization: `Bearer ${key}` }, body: typeof list === "string" ? list : JSON.stringify(list) }).then(async (r) => ({ status: r.status, body: await r.text() }));
const pause = () => new Promise((r) => setTimeout(r, 21_000));
const other = (await a.c.from("sites").insert({ name: "Oak Street Dental" }).select("id").single()).data as { id: number };
const feed = await a.c.from("feeds").insert({ site_id: other.id }).select("key").single();
ok("A makes a report key for one site", !feed.error, feed.error);
const key = (feed.data as { key: string }).key;
const first = await report(key, [{ name: "wp-rocket", version: "3.24.2", status: "active" }, { name: "redirection", version: "5.10.1", status: "active" }]);
ok("The site reports 2 plugins and hears what to update", first.status === 200 && /2 plugins reported/.test(first.body) && /Move to 3\.24\.4/.test(first.body), first);
const got = await a.c.from("picks").select("slug, version, by_site").eq("site_id", other.id).order("slug");
ok("A sees them, marked as reported by the site", JSON.stringify(got.data) === JSON.stringify([{ slug: "redirection", version: "5.10.1", by_site: true }, { slug: "wp-rocket", version: "3.24.2", by_site: true }]), got);
ok("A second report straight away has to wait", (await report(key, [{ name: "wp-rocket", version: "1.0" }])).status === 429);
ok("A made-up key is refused", (await report("00000000-0000-4000-8000-000000000000", [{ name: "x", version: "1" }])).status === 401);
await pause();
ok("An empty report changes nothing", (await report(key, "[]")).status === 422 && (await a.c.from("picks").select("id").eq("site_id", other.id).is("gone_at", null)).data?.length === 2);
const second = await report(key, [{ name: "wp-rocket", version: "3.24.4", status: "active" }]);
ok("An update and a removal arrive by themselves", second.status === 200 && /1 version changed/.test(second.body) && /1 plugin no longer/.test(second.body), second);
const filed = await a.c.from("moves").select("version, next_version, by_site").eq("by_site", true);
ok("The update is in the history as reported by the site", JSON.stringify(filed.data) === JSON.stringify([{ version: "3.24.2", next_version: "3.24.4", by_site: true }]), filed);
ok("The key didn't touch A's other site", ((await a.c.from("picks").select("version").eq("id", pickId).single()).data as { version: string }).version === "3.24.4");
ok("A can't pass off typing as a report", !!(await a.c.from("picks").insert({ site_id: siteId, slug: "x", name: "x", version: "1", by_site: true })).error);
ok("A can't pick its own key", !!(await a.c.from("feeds").insert({ site_id: siteId, key })).error);
ok("Nobody can file a report around the app", !!(await a.c.rpc("file_report", { report_key: key, plugins: [], present: ["x"], unmatched: 0 })).error);
ok("B can't make a key for A's site", !!(await b.c.from("feeds").insert({ site_id: siteId })).error);

for (const t of ["sites", "picks", "changes", "moves", "alerts", "feeds"]) {
  const r = await b.c.from(t).select("owner_id");
  ok(`B sees none of A's ${t}`, !r.error && r.data?.length === 0, r);
}
const wb = await watch(b.token);
ok("B's recheck touches nothing of A's", wb.status === 200 && wb.body.picks === 0, wb);
const up = await b.c.from("picks").update({ version: "1.0" }).eq("id", pickId).select("id");
ok("B can't change A's plugin", !up.data?.length, up);
const del = await b.c.from("sites").delete().eq("id", siteId).select("id");
ok("B can't delete A's site", !del.data?.length, del);
ok("B can't add to A's site", !!(await b.c.from("picks").insert({ site_id: siteId, slug: "x", name: "x", version: "1" })).error);
ok("B can't save as A", !!(await b.c.from("sites").insert({ name: "x", owner_id: a.id })).error);
ok("Nobody can write their own alerts", !!(await a.c.from("changes").insert({ pick_id: pickId, version: "3.24.2", hole: "x", title: "x", link: "x" })).error);
const still = await a.c.from("picks").select("version").eq("id", pickId).single();
ok("A's data is unchanged", (still.data as { version: string } | null)?.version === "3.24.4", still);

await a.c.from("feeds").delete().eq("site_id", other.id);
ok("A key that was turned off stops working", (await report(key, [{ name: "wp-rocket", version: "1.0" }])).status === 401);

console.log(failed ? `${failed} FAILED` : "ALL PASSED");
process.exitCode = failed ? 1 : 0;
