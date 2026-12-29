"use client";

import { createClient } from "@aws-amplifygen3/backend-client-js";
import { useCallback, useEffect, useState } from "react";
import type { Report, Result } from "../../lib/types.ts";
import { answered, holeId, knownOn } from "../../lib/watch.ts";
import { command, cronLine } from "../../lib/feed.ts";
import { daysOpen, dayOf, type Past } from "../../lib/history.ts";
import type { SampleClient } from "../../lib/sample-view.ts";
import { History } from "../history.tsx";
import { Sample } from "../sample.tsx";
import { plural } from "../stairs.tsx";

interface Change { id: number; pick_id: number; version: string; hole: string; title: string; score: number | null; published: string | null; link: string; target: string | null; found_at: string }
interface Pick { id: number; site_id: number; slug: string; name: string; version: string; known: string[]; chosen_at: string; checked_at: string | null; by_site: boolean; gone_at: string | null }
interface Feed { site_id: number; key: string; last_at: string | null; skipped: number }
interface Site { id: number; name: string }

let client: ReturnType<typeof createClient<any>> | undefined;
const backend = () => (client ??= createClient<any>(process.env.AMPLIFY_BACKEND_URL!, process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY!));

const SAY: Record<string, string> = {
  INVALID_EMAIL_OR_PASSWORD: "That email and password don’t match an account.",
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: "That email already has an account. Sign in instead.",
  PASSWORD_TOO_SHORT: "Use a password of at least 10 characters.",
  INVALID_EMAIL: "Check the email address.",
};
const today = () => new Date().toISOString().slice(0, 10);
const nice = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: iso.length === 10 ? "UTC" : undefined });
const time = (iso: string) => new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

async function ask(list: string): Promise<Report> {
  const res = await fetch("/api/check", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ list: list.replace(/<[^>]*>/g, " ") }) });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data) throw new Error(data?.error ?? "The check did not finish. Try again in a minute.");
  return data;
}
/** The recheck runs on the server. It reads only the rows this agency may see. */
async function recheck() {
  const { data } = await backend().auth.getSession();
  const res = await fetch("/api/watch", { method: "POST", headers: { Authorization: `Bearer ${data.session?.access_token ?? ""}` } });
  if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? "The recheck did not finish. Try again in a minute.");
}

export function Sites({ sample, end, mail }: { sample: SampleClient[] | null; end: string; mail: boolean }) {
  const [user, setUser] = useState<{ email?: string; emailVerified?: boolean } | null | undefined>(undefined);
  const look = useCallback(() => backend().auth.getSession().then(({ data }) => setUser(data.session?.user ?? null), () => setUser(null)), []);
  useEffect(() => { look(); }, [look]);
  if (user === undefined) return <p className="wait">Checking sign-in…</p>;
  return user ? <Desk email={user.email ?? ""} confirmed={!!user.emailVerified} mail={mail} onOut={() => setUser(null)} /> : <><Door onIn={look} />{sample && <Sample clients={sample} end={end} />}</>;
}

function Door({ onIn }: { onIn: () => void }) {
  const [fresh, setFresh] = useState(true);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function go(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const { auth } = backend();
    const { error } = await (fresh ? auth.signUp.email({ email, password, name: email.split("@")[0] }) : auth.signIn.email({ email, password }));
    setBusy(false);
    if (error) return setError(SAY[error.code ?? ""] ?? "That didn’t work. Try again in a minute.");
    onIn();
  }
  return (
    <section className="ask">
      <div className="intro">
        <h1>Know which client sites stopped being safe</h1>
        <p>
          Save each client’s plugins and the versions you stopped at. When a new hole turns up in one of them, you see which
          client it affects and the version to move to. Every site is checked again every six hours. Type the versions once, or let
          each site report its own with one command.
        </p>
      </div>
      <form onSubmit={go}>
        <label htmlFor="email">Email</label>
        <input id="email" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        <label htmlFor="password">Password</label>
        <input id="password" type="password" required minLength={fresh ? 10 : 1} autoComplete={fresh ? "new-password" : "current-password"}
          value={password} onChange={(e) => setPassword(e.target.value)} aria-describedby="rule" />
        {fresh && <p id="rule" className="soft">At least 10 characters. Only your account can read the sites you save.</p>}
        <div className="actions">
          <button type="submit" className="primary" disabled={busy}>{busy ? "One moment…" : fresh ? "Create account" : "Sign in"}</button>
          <button type="button" onClick={() => { setFresh(!fresh); setError(""); }}>{fresh ? "I have an account" : "Create an account"}</button>
        </div>
        {error && <p className="error" role="alert">{error}</p>}
      </form>
    </section>
  );
}

function Desk({ email, confirmed, mail, onOut }: { email: string; confirmed: boolean; mail: boolean; onOut: () => void }) {
  const [sites, setSites] = useState<Site[] | null>(null);
  const [picks, setPicks] = useState<Pick[]>([]);
  const [changes, setChanges] = useState<Change[]>([]);
  const [past, setPast] = useState<Past[]>([]);
  const [alerts, setAlerts] = useState(false);
  const [feeds, setFeeds] = useState<Feed[]>([]);
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    const [s, p, c, m, a, f] = await Promise.all([
      backend().from("sites").select("id, name").order("name"),
      backend().from("picks").select("id, site_id, slug, name, version, known, chosen_at, checked_at, by_site, gone_at").order("name").limit(1000),
      backend().from("changes").select("id, pick_id, version, hole, title, score, published, link, target, found_at").order("published", { ascending: false }).limit(1000),
      backend().from("moves").select("pick_id, version, known, chosen_at, until, by_site").order("until", { ascending: false }).limit(1000),
      backend().from("alerts").select("on_since"),
      backend().from("feeds").select("site_id, key, last_at, skipped"),
    ]);
    if (s.error || p.error || c.error || m.error || a.error || f.error) return setError("Your sites couldn’t be loaded. Refresh the page to try again.");
    setSites(s.data as Site[]);
    setPicks(p.data as Pick[]);
    setChanges(c.data as Change[]);
    setPast(m.data as Past[]);
    setAlerts(!!a.data?.length);
    setFeeds(f.data as Feed[]);
  }, []);
  useEffect(() => { load(); }, [load]);

  async function doing(what: string, work: () => Promise<unknown>) {
    setBusy(what);
    setError("");
    try { await work(); } catch (e) { setError(e instanceof TypeError ? "Could not reach the server. Check your connection and try again." : (e as Error).message); }
    await load();
    setBusy("");
  }

  const news = (p: Pick) => (p.gone_at ? [] : changes.filter((c) => c.pick_id === p.id && c.version === p.version && !p.known.includes(c.hole))
    .sort((a, b) => (a.published ?? "").localeCompare(b.published ?? "")));
  const ever = (s: Site) => picks.filter((p) => p.site_id === s.id);
  const of = (s: Site) => ever(s).filter((p) => !p.gone_at);
  const hit = (s: Site) => of(s).some((p) => news(p).length > 0);

  const now = dayOf(new Date().toISOString());
  const exposed = (s: Site) => daysOpen(ever(s), past, changes, now);
  const setFeed = (s: Site, on: boolean) => doing(`feed-${s.id}`, async () => {
    const { error } = on ? await backend().from("feeds").insert({ site_id: s.id }) : await backend().from("feeds").delete().eq("site_id", s.id);
    if (error) throw new Error("That couldn’t be saved. Try again in a minute.");
  });
  const setMail = (on: boolean) => doing("mail", async () => {
    const { error } = on ? await backend().from("alerts").insert({}) : await backend().from("alerts").delete().gt("on_since", "2000-01-01");
    if (error) throw new Error("That couldn’t be saved. Try again in a minute.");
    if (on && !confirmed) await confirmMail();
  });
  const confirmMail = async () => {
    const { error } = await backend().auth.resendVerificationEmail({ email, callbackURL: `${location.origin}/sites` });
    if (error) throw new Error("The confirmation email couldn’t be sent. Try again in a minute.");
  };

  /** Records the move to the new version, with whatever is already known about it. */
  const moved = (p: Pick, target: string) => doing(`move-${p.id}`, async () => {
    const r = (await ask(`${p.slug} ${target}`)).results[0];
    if (!r || !answered(r)) throw new Error(`${p.name} ${target} couldn’t be checked just now. Try again shortly.`);
    const { error } = await backend().from("picks").update({ version: target, known: r.vulns.map(holeId), chosen_at: new Date().toISOString() }).eq("id", p.id);
    if (error) throw new Error("The new version couldn’t be saved. Try again in a minute.");
  });

  if (!sites) return error ? <p className="error" role="alert">{error}</p> : <p className="wait">Loading your sites…</p>;
  const bad = sites.filter(hit);
  const ranked = [...sites].sort((a, b) => Number(hit(b)) - Number(hit(a)) || exposed(b) - exposed(a));
  // A site can report a version that already had holes. That one never "stopped" being safe.
  const stopped = bad.every((s) => of(s).some((p) => news(p).some((c) => fresh(p, c))));
  const count = bad.length === 1 && sites.length === 1 ? sites[0].name : `${bad.length} of your ${sites.length} client sites`;
  const checked = picks.map((p) => p.checked_at).filter((x): x is string => !!x).sort().at(-1);
  return (
    <>
      <div className="deskbar">
        <span>{email}</span>
        <button type="button" onClick={() => backend().auth.signOut().then(onOut)}>Sign out</button>
      </div>
      <h1 aria-live="polite">
        {!sites.length ? "Add your first client site" : bad.length ? `${count} ${stopped ? "stopped being safe" : bad.length === 1 ? "needs an update" : "need an update"}` : !picks.length ? "Waiting for the first plugins" : "No version you chose has a new known hole"}
      </h1>
      <p className="sum">
        {sites.length > 0 && (checked ? `Last checked ${time(checked)}. ` : "Not checked yet. ")}
        {sites.length > 0 && "Checked again every six hours. "}
        “No new hole” isn’t proof that a site is safe.
      </p>
      <div className="actions">
        <button type="button" className="primary" onClick={() => setAdding(!adding)} aria-expanded={adding}>{adding ? "Close" : "Add a client site"}</button>
        {picks.length > 0 && <button type="button" disabled={!!busy} onClick={() => doing("recheck", recheck)}>{busy === "recheck" ? "Checking…" : "Check now"}</button>}
      </div>
      {mail && sites.length > 0 && (
        <p className="alerts">
          {!alerts ? "Get an email when a client site stops being safe." : confirmed ? `Alerts go to ${email}.` : `Open the link we sent to ${email} to start the alerts.`}{" "}
          <button type="button" className="quiet" disabled={!!busy} onClick={() => setMail(!alerts)}>{alerts ? "Turn off" : "Turn on"}</button>
          {alerts && !confirmed && <> <button type="button" className="quiet" disabled={!!busy} onClick={() => doing("mail", confirmMail)}>Send the link again</button></>}
        </p>
      )}
      {error && <p className="error" role="alert">{error}</p>}
      {(adding || !sites.length) && <Add onSaved={() => { setAdding(false); doing("recheck", recheck); }} onEmpty={() => { setAdding(false); load(); }} />}
      {sites.length > 1 && sites.some(exposed) && (
        <table className="rank">
          <caption>Longest with a known hole first</caption>
          <thead><tr><th scope="col">Client site</th><th scope="col">Days with a known hole</th><th scope="col">New holes</th></tr></thead>
          <tbody>
            {[...sites].sort((a, b) => exposed(b) - exposed(a)).map((s) => (
              <tr key={s.id}>
                <th scope="row"><a href={`#site-${s.id}`}>{s.name}</a></th>
                <td>{exposed(s)}</td>
                <td className={hit(s) ? "open" : ""}>{hit(s) ? of(s).flatMap(news).length : "None"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <ul className="sites">
        {ranked.map((s) => (
          <li key={s.id} id={`site-${s.id}`} className={hit(s) ? "changed" : ""}>
            <div className="what">
              <h2>{s.name}</h2>
              <p className="v">{plural(of(s).length, "plugin")}</p>
              {exposed(s) > 0 && <p className="v">{plural(exposed(s), "day")} with a known hole</p>}
              <button type="button" className="quiet" disabled={!!busy} onClick={() => {
                if (confirm(`Remove ${s.name} and its saved plugins?`)) doing(`drop-${s.id}`, async () => {
                  const { error } = await backend().from("sites").delete().eq("id", s.id);
                  if (error) throw new Error("The site couldn’t be removed. Try again in a minute.");
                });
              }}>Remove</button>
            </div>
            <ul>
              {of(s).sort((a, b) => news(b).length - news(a).length).map((p) => <Row key={p.id} p={p} news={news(p)} busy={busy} onMoved={moved} auto={p.by_site && feeds.some((f) => f.site_id === s.id && !!f.last_at)} />)}
              {ever(s).length > 0 && <li><History site={s.name} picks={ever(s)} past={past} found={changes} today={now} /></li>}
              <li><Reports feed={feeds.find((f) => f.site_id === s.id)} site={s} empty={!ever(s).length} busy={!!busy} onSet={(on) => setFeed(s, on)} onLook={() => doing("look", async () => {})} /></li>
            </ul>
          </li>
        ))}
      </ul>
    </>
  );
}

/** The hole came out after this version was chosen or first reported. */
const fresh = (p: Pick, c: Change) => !p.by_site || (c.published ?? c.found_at.slice(0, 10)) >= p.chosen_at.slice(0, 10);

function Reports({ feed, site, empty, busy, onSet, onLook }: { feed?: Feed; site: Site; empty: boolean; busy: boolean; onSet: (on: boolean) => void; onLook: () => void }) {
  const [state, setState] = useState("");
  const copy = (text: string) => navigator.clipboard.writeText(text).then(() => setState("Copied"), () => setState("Copying was blocked. Select it instead."));
  const waiting = !!feed && !feed.last_at;
  return (
    <details className="reports" open={waiting || (empty && !feed) || undefined}>
      <summary>{feed ? (feed.last_at ? `Reports its own versions. Last report ${time(feed.last_at)}` : "Waiting for the first report") : "Let this site report its own versions"}</summary>
      {!feed ? (
        <>
          <p>You run one command on the site’s server. It sends the plugin names, versions and whether each is active, and nothing else. It needs WP-CLI, which many hosts include.</p>
          <button type="button" disabled={busy} onClick={() => onSet(true)}>Make the command for {site.name}</button>
        </>
      ) : (
        <>
          <p>Run this in the folder WordPress is in:</p>
          <pre>{command(location.origin, feed.key)}</pre>
          <div className="actions">
            <button type="button" onClick={() => copy(command(location.origin, feed.key))}>Copy the command</button>
            <button type="button" disabled={busy} onClick={onLook}>See if it arrived</button>
            <span role="status">{state}</span>
          </div>
          <p>To report every six hours, add this line to the server’s crontab, with your own path:</p>
          <pre>{cronLine(location.origin, feed.key)}</pre>
          <div className="actions"><button type="button" onClick={() => copy(cronLine(location.origin, feed.key))}>Copy the crontab line</button></div>
          {feed.last_at && feed.skipped > 0 && <p>{plural(feed.skipped, "plugin")} in the last report couldn’t be matched to a public record, so {feed.skipped === 1 ? "it isn’t" : "they aren’t"} being watched.</p>}
          <p className="soft">The key in this command can only report versions for {site.name}. It can’t read anything. If it leaks, turn it off and make a new one.</p>
          <button type="button" className="quiet" disabled={busy} onClick={() => onSet(false)}>Turn off reports</button>
        </>
      )}
    </details>
  );
}

function Row({ p, news, busy, onMoved, auto }: { auto: boolean; p: Pick; news: Change[]; busy: string; onMoved: (p: Pick, target: string) => void }) {
  const target = news[0]?.target;
  return (
    <li className={news.length ? "news" : ""}>
      <p className="advice">
        <strong>{p.name} {p.version}</strong>{" "}
        {news.length > 0
          ? <>{news.every((c) => fresh(p, c))
                ? <>{p.by_site ? "was first reported" : "was your choice"} on {nice(p.chosen_at)}. Since then, {plural(news.length, "new hole")} came out.</>
                : <>has {plural(news.length, "known hole")}.</>}{" "}
              {target ? <>Move to <strong>{target}</strong>.</> : <>No fixed version is known. Turn it off and replace it.</>}</>
          : p.known.length ? <>had {plural(p.known.length, "known hole")} when you saved it. Nothing new since.</>
          : p.checked_at ? <>has nothing known against it.</> : <>hasn’t been checked yet.</>}
      </p>
      {news.length > 0 && (
        <ul className="vulns">
          {news.map((c) => (
            <li key={c.id}>
              <a href={c.link} target="_blank" rel="noreferrer">{c.title}</a>
              <p>{c.score === null ? "Not rated" : `Rated ${Number(c.score).toFixed(1)} out of 10`}{c.published && `, published ${nice(c.published)}`}</p>
            </li>
          ))}
        </ul>
      )}
      {target && auto && <p className="soft">Update it on the site. The next report will show it here.</p>}
      {target && !auto && (
        <button type="button" disabled={!!busy} onClick={() => onMoved(p, target)}>
          {busy === `move-${p.id}` ? "Saving…" : `I’ve updated it to ${target}`}
        </button>
      )}
    </li>
  );
}

function Add({ onSaved, onEmpty }: { onSaved: () => void; onEmpty: () => void }) {
  const [name, setName] = useState("");
  const [how, setHow] = useState<"type" | "report">("type");
  const [list, setList] = useState("");
  const [since, setSince] = useState(today());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const makeSite = async () => {
    const site = await backend().from("sites").insert({ name: name.trim() }).select("id").single();
    if (site.error) throw new Error(/too_many/.test(site.error.message) ? "An account can hold 50 sites for now." : "The site couldn’t be saved. Try again in a minute.");
    return (site.data as { id: number }).id;
  };
  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      if (how === "report") {
        const { error } = await backend().from("feeds").insert({ site_id: await makeSite() });
        if (error) throw new Error("The site is saved, but its command couldn’t be made. Refresh the page and make it there.");
        return onEmpty();
      }
      const { results } = await ask(list);
      const usable = new Map<string, Result>();
      for (const r of results) if (r.slug && r.version && (r.vulns.length || answered(r))) usable.set(r.slug, r);
      if (!usable.size) throw new Error("None of these plugins could be matched. Use the folder name and version, such as wp-rocket 3.24.2.");
      const id = await makeSite();
      const rows = [...usable.values()].map((r) => ({
        site_id: id, slug: r.slug, name: r.name, version: r.version,
        // What was public on the day the version was chosen. Anything later is news.
        known: (since >= today() ? r.vulns : r.vulns.filter((v) => v.published === null || knownOn([v], r.version!, since).length > 0)).map(holeId),
        chosen_at: since >= today() ? new Date().toISOString() : `${since}T12:00:00Z`,
      }));
      const saved = await backend().from("picks").insert(rows);
      if (saved.error) {
        await backend().from("sites").delete().eq("id", id);
        throw new Error(/too_many/.test(saved.error.message) ? "An account can hold 1,000 plugins for now." : "The plugins couldn’t be saved. Try again in a minute.");
      }
      const missed = results.length - usable.size;
      if (missed) alert(`${plural(missed, "plugin")} couldn’t be matched to a public record, so ${missed === 1 ? "it isn’t" : "they aren’t"} being watched.`);
      onSaved();
    } catch (e) {
      setError(e instanceof TypeError ? "Could not reach the server. Check your connection and try again." : (e as Error).message);
      setBusy(false);
    }
  }
  return (
    <form className="add" onSubmit={save}>
      <label htmlFor="name">Client or site name</label>
      <input id="name" required maxLength={80} autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} />
      <fieldset>
        <legend>Where do its plugin versions come from?</legend>
        <label><input type="radio" name="how" checked={how === "type"} onChange={() => setHow("type")} /> I’ll paste them</label>
        <label><input type="radio" name="how" checked={how === "report"} onChange={() => setHow("report")} /> The site reports them, with one command on its server</label>
      </fieldset>
      {how === "type" && <>
      <label htmlFor="plugins">Plugins and the versions you stopped at, one per line</label>
      <textarea id="plugins" required rows={5} spellCheck={false} autoCapitalize="off" placeholder="plugin-name 1.2.3" value={list} onChange={(e) => setList(e.target.value)} />
      <label htmlFor="since">When did you choose these versions?</label>
      <input id="since" type="date" max={today()} value={since} onChange={(e) => setSince(e.target.value || today())} />
      <p className="soft">Pick an earlier date to see what has come out since then.</p>
      </>}
      <div className="actions"><button type="submit" className="primary" disabled={busy}>{busy ? "Saving…" : how === "type" ? "Save and watch" : "Save and get the command"}</button></div>
      {error && <p className="error" role="alert">{error}</p>}
    </form>
  );
}
