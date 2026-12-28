"use client";

import { useEffect, useState } from "react";
import type { Vuln } from "../lib/types.ts";
import { knownOn } from "../lib/watch.ts";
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
        <h2 id="story">A version you called safe can stop being safe</h2>
        <p>
          WP Rocket 3.24.2 fixed a hole rated 9.8 out of 10, and nothing else was known about it. Weeks later, that changed.
          Move the date to see what was public each day.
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
