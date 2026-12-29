"use client";

import { useRef, useState } from "react";
import { daysOpen, type Found, historyText, LIMITS, linesFor, type Now, type Past } from "../lib/history.ts";
import { plural } from "./stairs.tsx";

const nice = (day: string) => new Date(day).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });

/** One client's dated record: what was chosen, what came out, and what was done about it. */
export function History({ site, picks, past, found, today, open }: { site: string; picks: Now[]; past: Past[]; found: Found[]; today: string; open?: boolean }) {
  const [state, setState] = useState("");
  const box = useRef<HTMLDetailsElement>(null);
  const plugins = picks.map((p) => ({ id: p.id, name: p.name, lines: linesFor(p, past, found, today) }));
  const total = daysOpen(picks, past, found, today);
  const copy = () => navigator.clipboard.writeText(historyText(site, plugins, total, today)).then(() => setState("Copied"), () => setState("Copying was blocked. Print it instead."));
  function print() {
    // Print a copy on its own, so nothing else on the page can end up on the client's sheet.
    const sheet = box.current?.querySelector(".sheet")?.cloneNode(true);
    if (!sheet) return;
    const copy = document.createElement("div");
    copy.className = "print-copy history";
    copy.append(sheet);
    document.body.append(copy);
    document.body.classList.add("one-sheet");
    window.print();
    document.body.classList.remove("one-sheet");
    copy.remove();
  }
  return (
    <details className="history" ref={box} open={open}>
      <summary>History for {site}</summary>
      <article className="sheet">
        <h3>Plugin history for {site}</h3>
        <p><strong>{plural(total, "day")} with a known hole</strong>, as of {nice(today)}</p>
        {plugins.map((p) => (
          <section key={p.id}>
            <h4>{p.name}</h4>
            <ol>{p.lines.map((l, i) => <li key={i} className={l.bad ? "bad" : ""}><time dateTime={l.day}>{nice(l.day)}</time><span>{l.text}</span></li>)}</ol>
          </section>
        ))}
        <p className="soft">{LIMITS}</p>
      </article>
      <div className="actions">
        <button type="button" onClick={copy}>Copy as text</button>
        <button type="button" onClick={print}>Print or save as PDF</button>
        <span role="status">{state}</span>
      </div>
    </details>
  );
}
