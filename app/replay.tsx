"use client";

import { useEffect, useState } from "react";
import type { Result, Vuln } from "../lib/types.ts";
import { knownOn, stopsFor } from "../lib/watch.ts";
import { plural, Stairs } from "./stairs.tsx";

const DAY = 86_400_000;
const START = "2026-11-23"; // the day the critical hole that 3.24.2 fixes was published
const FIXED = "2026-12-10"; // the day 3.24.4 came out
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
const words = (day: string) => new Date(day).toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "UTC" });

/** Plays back WP Rocket's published records, day by day. */
export function Replay({ vulns, end }: { vulns: Vuln[]; end: string }) {
  const first = Date.parse(START);
  const last = Math.round((Date.parse(end) - first) / DAY);
  const [at, setAt] = useState(0);
  const [playing, setPlaying] = useState(false);
  const day = iso(first + at * DAY);

  useEffect(() => {
    if (!playing) return;
    if (at >= last) return setPlaying(false);
    // Linger on a day when a record came out, so the change can be read.
    const news = vulns.some((v) => v.published?.slice(0, 10) === day) && at > 0;
    const t = setTimeout(() => setAt(at + 1), news ? 1800 : 160);
    return () => clearTimeout(t);
  }, [playing, at, last, day, vulns]);

  const open = (v: string) => knownOn(vulns, v, day).length;
  const chosen = open("3.24.2");
  const steps = ["3.24.1", "3.24.2", ...(day >= FIXED ? ["3.24.4"] : [])].map((version) => ({ version, open: open(version) }));

  return (
    <section className="story replay" aria-labelledby="story">
      <div>
        <h2 id="story">Real example: how WP Rocket 3.24.2 stopped being safe</h2>
        <p>
          It fixed a hole rated 9.8 out of 10, and nothing else was known about it. Weeks later, that changed. Press Play to
          watch it happen. This example is always WP Rocket. To replay your own plugins, check your list above.
        </p>
        <div className="scrub">
          <label htmlFor="day">{words(day)}</label>
          <input id="day" type="range" min={0} max={last} value={at} aria-valuetext={words(day)}
            onChange={(e) => { setPlaying(false); setAt(Number(e.target.value)); }} />
          <button type="button" onClick={() => { if (!playing && at >= last) setAt(0); setPlaying(!playing); }}>
            {playing ? "Pause" : at >= last ? "Play again" : "Play"}
          </button>
        </div>
      </div>
      <div>
        <p className={`verdict ${chosen ? "bad" : "good"}`} aria-live="polite">
          {chosen
            ? <><strong>3.24.2 isn’t safe to stop at anymore.</strong> {plural(chosen, "hole is", "holes are")} now public. Move to 3.24.4.</>
            : <><strong>You can stop at 3.24.2.</strong> No hole in it is public yet.</>}
        </p>
        <Stairs steps={steps} first="" max={3} />
        <p className="notice">
          From the published records:{" "}
          {vulns.filter((v) => v.cve).map((v, i) => (
            <span key={v.id}>{i > 0 && ", "}<a href={`https://www.cve.org/CVERecord?id=${v.cve}`} target="_blank" rel="noreferrer">{v.cve}</a></span>
          ))}
        </p>
      </div>
    </section>
  );
}

const full = (day: string) => new Date(day).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
const SHOWN = 4;

/** Plays back the published records of the plugins the visitor just checked. */
export function OwnReplay({ results, end }: { results: Result[]; end: string }) {
  const plugins = results.filter((r) => r.version && stopsFor(r.vulns, r.version, end).length > 1).sort((a, b) => b.vulns.length - a.vulns.length);
  const [slug, setSlug] = useState(plugins[0]?.slug);
  const r = plugins.find((p) => p.slug === slug) ?? plugins[0];
  const stops = r ? stopsFor(r.vulns, r.version!, end) : [];
  const last = stops.length - 1;
  const [at, setAt] = useState(0);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    if (!playing) return;
    if (at >= last) return setPlaying(false);
    const t = setTimeout(() => setAt(at + 1), 1200);
    return () => clearTimeout(t);
  }, [playing, at, last]);

  if (!r) return null;
  const day = stops[Math.min(at, last)];
  const open = knownOn(r.vulns, r.version!, day).sort((a, b) => b.published!.localeCompare(a.published!));
  const undated = r.vulns.filter((v) => v.published === null).length;
  return (
    <section className="story replay" aria-labelledby="own">
      <div>
        <h2 id="own">How {r.name} {r.version} stopped being safe</h2>
        <p>This is from your list. Press Play to see each hole in {r.version} on the day it became public.</p>
        {plugins.length > 1 && (
          <p className="which">
            <label htmlFor="which">Plugin</label>
            <select id="which" value={r.slug ?? ""} onChange={(e) => { setSlug(e.target.value); setAt(0); setPlaying(false); }}>
              {plugins.map((p) => <option key={p.slug} value={p.slug ?? ""}>{p.name} {p.version}</option>)}
            </select>
          </p>
        )}
        <div className="scrub">
          <label htmlFor="own-day">{full(day)}</label>
          <input id="own-day" type="range" min={0} max={last} value={Math.min(at, last)} aria-valuetext={full(day)}
            onChange={(e) => { setPlaying(false); setAt(Number(e.target.value)); }} />
          <button type="button" onClick={() => { if (!playing && at >= last) setAt(0); setPlaying(!playing); }}>
            {playing ? "Pause" : at >= last ? "Play again" : "Play"}
          </button>
        </div>
      </div>
      <div>
        <p className={`verdict ${open.length ? "bad" : "good"}`} aria-live="polite">
          {open.length
            ? <><strong>{plural(open.length, "hole")} in {r.version} {at >= last ? (open.length === 1 ? "is" : "are") : open.length === 1 ? "was" : "were"} public.</strong>{" "}
                {at >= last ? (r.target ? `Move to ${r.target} or later.` : "No fixed version is known.") : "It wasn’t safe to stay on it anymore."}</>
            : <><strong>No hole in {r.version} was public yet.</strong> The first came out the next day.</>}
        </p>
        <ul className="vulns came">
          {open.slice(0, SHOWN).map((v) => (
            <li key={v.id}>
              <a href={v.link} target="_blank" rel="noreferrer">{v.title}</a>
              <p>{v.score === null ? "Not rated" : `Rated ${v.score.toFixed(1)} out of 10`}, published {full(v.published!.slice(0, 10))}</p>
            </li>
          ))}
        </ul>
        {open.length > SHOWN && <p className="soft">And {open.length - SHOWN} earlier.</p>}
        {undated > 0 && <p className="soft">{plural(undated, "more record")} {undated === 1 ? "has" : "have"} no date, so {undated === 1 ? "it isn’t" : "they aren’t"} shown here.</p>}
      </div>
    </section>
  );
}
