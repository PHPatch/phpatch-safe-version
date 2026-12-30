"use client";

import { useEffect, useState } from "react";
import type { Vuln } from "../lib/types.ts";
import { ALERTS, APP, NAME } from "../lib/brand.ts";
import { emails } from "../lib/alert.ts";
import { CHOSEN, newSince, type SampleClient } from "../lib/sample-view.ts";
import { daysOpen } from "../lib/history.ts";
import { reply } from "../lib/feed.ts";
import { History } from "./history.tsx";
import { Rank } from "./rank.tsx";
import { plural } from "./stairs.tsx";

const DAY = 86_400_000;
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
const words = (day: string) => new Date(day).toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "UTC" });

const mail = (c: SampleClient, holes: Vuln[]) => {
  const [m] = emails(holes.map((v, i) => ({ id: i, email: "", stop: "sample", site: c.client, plugin: c.plugin, version: c.version, target: c.target,
    title: v.title, score: v.score, published: v.published!.slice(0, 10), link: v.link })), APP);
  return `From: ${NAME} <${ALERTS}>\nTo: you@youragency.example\nSubject: ${m.subject}\n\n${m.text.split("\n\nYou asked")[0]}`;
};

/** The same client as the watch list would store it, before or after the move. */
const record = (c: SampleClient, day: string, how?: "typed" | "site") => ({
  picks: [{ id: 1, name: c.plugin, version: how ? c.target! : c.version, known: [], chosen_at: how ? day : CHOSEN, by_site: how === "site" }],
  past: how ? [{ pick_id: 1, version: c.version, known: [], chosen_at: CHOSEN, until: day }] : [],
  found: newSince(c, day).map((v) => ({ pick_id: 1, version: c.version, hole: v.id, title: v.title, published: v.published!.slice(0, 10), found_at: day })),
});
/** What the reporting command prints on the client's server once the plugin is on the new version. */
const printed = (c: SampleClient) => {
  const now = { slug: "sample", name: c.plugin, version: c.target! };
  return reply({ site: 1, name: c.client, added: 0, moved: 1, removed: 0 }, [now], [], 0).trim();
};

/** Three invented clients and their real plugin records, day by day. Needs no account. */
export function Sample({ clients, end, invite }: { clients: SampleClient[]; end: string; invite?: boolean }) {
  const first = Date.parse(CHOSEN);
  const last = Math.max(1, Math.round((Date.parse(end) - first) / DAY));
  const [at, setAt] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [updated, setUpdated] = useState<Record<string, "typed" | "site">>({});
  const day = iso(first + at * DAY);
  const news = (c: SampleClient) => (updated[c.client] ? [] : newSince(c, day));

  useEffect(() => {
    if (!playing) return;
    if (at >= last) return setPlaying(false);
    const dates = clients.flatMap((c) => newSince(c, end).map((v) => v.published!.slice(0, 10)));
    // Linger on a day when a record came out, and skip ahead to today once there is nothing left to show.
    const linger = dates.includes(day);
    const next = dates.some((d) => d > day) ? at + 1 : last;
    const t = setTimeout(() => setAt(next), linger ? 2200 : 150);
    return () => clearTimeout(t);
  }, [playing, at, last, day, end, clients]);

  const move = (to: number) => { setPlaying(false); setUpdated({}); setAt(to); };
  const bad = clients.filter((c) => news(c).length);
  return (
    <section className="story replay" id="sample" aria-labelledby="sample-title">
      <div>
        <h2 id="sample-title">Sample: watch a client site stop being safe</h2>
        <p>
          This is a sample agency. Its clients are invented, but the plugins and security records are real.
          On {words(CHOSEN)} the agency chose WP Rocket 3.24.2 for one client, and nothing was known against it.
        </p>
        <div className="scrub">
          <label htmlFor="sample-day">{words(day)}</label>
          <input id="sample-day" type="range" min={0} max={last} value={at} aria-valuetext={words(day)} onChange={(e) => move(Number(e.target.value))} />
          <button type="button" className="primary" onClick={() => {
            if (playing) return setPlaying(false);
            if (at >= last) move(0);
            setPlaying(true);
          }}>
            {playing ? "Pause" : at >= last ? "Play the sample again" : "Play the sample"}
          </button>
        </div>
        {invite && <p className="next"><a href="/sites">Watch your own client sites</a></p>}
      </div>
      <div>
        <p className={`verdict ${bad.length ? "bad" : "good"}`} aria-live="polite">
          {bad.length
            ? <><strong>{bad.length} of {clients.length} client sites stopped being safe.</strong> Nothing on {bad.length === 1 ? "that site" : "those sites"} changed. {plural(bad.flatMap(news).length, "new hole")} came out.</>
            : Object.keys(updated).length
            ? <><strong>All {clients.length} are back to nothing known.</strong> The new version is the one being watched now.</>
            : <><strong>Nothing known against any version it chose.</strong> This is how its {plural(clients.length, "client site")} looked on {words(day)}.</>}
        </p>
        <ul className="trio">
          {clients.map((c) => {
            const list = news(c);
            const moved = updated[c.client];
            return (
              <li key={c.client} className={list.length ? "hit" : ""}>
                <h3>{c.client}</h3>
                <p>
                  <strong>{c.plugin} {moved ? c.target : c.version}</strong>{" "}
                  {list.length
                    ? <>was the choice on {words(CHOSEN)}. Since then, {plural(list.length, "new hole")} came out.{c.target && <> Move to <strong>{c.target}</strong>.</>}</>
                    : <>has nothing known against it.</>}
                </p>
                {list.length > 0 && (
                  <ul className="vulns">
                    {list.map((v) => (
                      <li key={v.id}>
                        <a href={v.link} target="_blank" rel="noreferrer">{v.title}</a>
                        <p>{v.score === null ? "Not rated" : `Rated ${v.score.toFixed(1)} out of 10`}, published {words(v.published!.slice(0, 10))}</p>
                      </li>
                    ))}
                  </ul>
                )}
                {list.length > 0 && at >= last && (
                  <details>
                    <summary>The email the agency would get</summary>
                    <pre className="mail letter">{mail(c, list).replaceAll("\n  https:", "\nhttps:").split(/(https:\S+)/).map((s, i) => (i % 2 ? <span key={i} className="url">{s}</span> : s))}</pre>
                  </details>
                )}
                {moved === "site" && <><p>The site’s command would print this:</p><pre className="mail">{printed(c)}</pre></>}
                {moved && <History site={c.client} open today={day} {...record(c, day, moved)} />}
                {list.length > 0 && c.target && at >= last && (
                  <div className="actions">
                    <button type="button" onClick={() => setUpdated({ ...updated, [c.client]: "typed" })}>I’ve updated it to {c.target}</button>
                    <button type="button" onClick={() => setUpdated({ ...updated, [c.client]: "site" })}>Let the site report {c.target}</button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
        {at >= last && (
          <Rank sites={clients.map((c) => {
            const r = record(c, day, updated[c.client]);
            return { id: c.client, name: c.client, open: news(c).length, days: daysOpen(r.picks, r.past, r.found, day) };
          })} />
        )}
      </div>
    </section>
  );
}
