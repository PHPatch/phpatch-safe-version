"use client";

import { useEffect, useState } from "react";
import type { Vuln } from "../lib/types.ts";
import { APP } from "../lib/brand.ts";
import { emails } from "../lib/alert.ts";
import { CHOSEN, newSince, type SampleClient } from "../lib/sample-view.ts";
import { History } from "./history.tsx";
import { plural } from "./stairs.tsx";

const DAY = 86_400_000;
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
const words = (day: string) => new Date(day).toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "UTC" });

const mail = (c: SampleClient, holes: Vuln[]) => {
  const [m] = emails(holes.map((v, i) => ({ id: i, email: "", stop: "sample", site: c.client, plugin: c.plugin, version: c.version, target: c.target,
    title: v.title, score: v.score, published: v.published!.slice(0, 10), link: v.link })), APP);
  return `Subject: ${m.subject}\n\n${m.text.split("\n\nYou asked")[0]}`;
};

/** Three invented clients and their real plugin records, day by day. Needs no account. */
export function Sample({ clients, end, invite }: { clients: SampleClient[]; end: string; invite?: boolean }) {
  const first = Date.parse(CHOSEN);
  const last = Math.max(1, Math.round((Date.parse(end) - first) / DAY));
  const [at, setAt] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [updated, setUpdated] = useState<string[]>([]);
  const day = iso(first + at * DAY);
  const news = (c: SampleClient) => (updated.includes(c.client) ? [] : newSince(c, day));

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

  const move = (to: number) => { setPlaying(false); setUpdated([]); setAt(to); };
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
            : updated.length
            ? <><strong>All {clients.length} are back to nothing known.</strong> The new version is the one being watched now.</>
            : <><strong>Nothing known against any version it chose.</strong> This is how its {plural(clients.length, "client site")} looked on {words(day)}.</>}
        </p>
        <ul className="trio">
          {clients.map((c) => {
            const list = news(c).sort((a, b) => b.published!.localeCompare(a.published!));
            const moved = updated.includes(c.client);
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
                    <pre className="mail">{mail(c, list)}</pre>
                  </details>
                )}
                {moved && <History site={c.client} open today={day} past={[{ pick_id: 1, version: c.version, known: [], chosen_at: CHOSEN, until: day }]}
                  picks={[{ id: 1, name: c.plugin, version: c.target!, known: [], chosen_at: day }]}
                  found={newSince(c, day).map((v) => ({ pick_id: 1, version: c.version, hole: v.id, title: v.title, published: v.published!.slice(0, 10), found_at: day }))} />}
                {list.length > 0 && c.target && at >= last && (
                  <button type="button" onClick={() => setUpdated([...updated, c.client])}>I’ve updated it to {c.target}</button>
                )}
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
