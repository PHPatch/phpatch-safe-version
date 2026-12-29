"use client";

import { useEffect, useState } from "react";
import type { Result, Vuln } from "../lib/types.ts";
import { knownOn, stopsFor } from "../lib/watch.ts";
import { updateTo } from "../lib/report.ts";
import { plural } from "./stairs.tsx";

const full = (day: string) => new Date(day).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
const SHOWN = 4;

/** One record can cover many plugins. Without this, its title looks like a mistake. */
export const SharedNote = ({ title, plugin }: { title: string; plugin: string }) =>
  /^(wordpress )?multiple\b|\(multiple versions\)/i.test(title) ? <p>This record covers several plugins, and {plugin} is one of them.</p> : null;

function Came({ v, plugin }: { v: Vuln; plugin: string }) {
  return (
    <li>
      <a href={v.link} target="_blank" rel="noreferrer">{v.title}</a>
      <SharedNote title={v.title} plugin={plugin} />
      <p>{v.score === null ? "Not rated" : `Rated ${v.score.toFixed(1)} out of 10`}, published {full(v.published!.slice(0, 10))}</p>
    </li>
  );
}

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
                {at >= last ? (r.target ? `Move to ${updateTo(r)}.` : "No fixed version is known.") : "It wasn’t safe to stay on it anymore."}</>
            : <><strong>No hole in {r.version} was public yet.</strong> The first came out the next day.</>}
        </p>
        <ul className="vulns came">
          {open.slice(0, SHOWN).map((v) => <Came key={v.id} v={v} plugin={r.name} />)}
        </ul>
        {open.length > SHOWN && (
          <details>
            <summary>And {open.length - SHOWN} earlier</summary>
            <ul className="vulns">{open.slice(SHOWN).map((v) => <Came key={v.id} v={v} plugin={r.name} />)}</ul>
          </details>
        )}
        {undated > 0 && <p className="soft">{plural(undated, "more record")} {undated === 1 ? "has" : "have"} no date, so {undated === 1 ? "it isn’t" : "they aren’t"} shown here.</p>}
      </div>
    </section>
  );
}
