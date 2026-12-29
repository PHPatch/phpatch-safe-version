"use client";

import { useRef, useState } from "react";
import { actions, isMajorJump, reportText, totals, uncounted, updateTo, tellApart } from "../lib/report.ts";
import type { IndexMeta, Report, Result, Step, Vuln } from "../lib/types.ts";
import { NAME } from "../lib/brand.ts";
import { stopsFor } from "../lib/watch.ts";
import type { SampleClient } from "../lib/sample-view.ts";
import { About } from "./about.tsx";
import { OwnReplay, SharedNote } from "./replay.tsx";
import { Sample } from "./sample.tsx";
import { plural, Stairs } from "./stairs.tsx";

const EXAMPLES = {
  sample: `sample-forms 5.0
sample-shop 8.1.1
sample-backup 1.4
sample-gallery 2.10
my-custom-plugin 1.0`,
  live: `contact-form-7 5.3.1
wp-file-manager 6.8
akismet 5.0
my-custom-plugin 1.0`,
};
const COMMAND = "wp plugin list --fields=name,status,version --format=csv";

const day = (iso: string) =>
  new Date(iso).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
const dayEastern = (iso: string) =>
  new Date(iso).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "America/New_York" });
/** The data is only as fresh as its older source. */
const dataDate = (m: Pick<IndexMeta, "builtAt" | "cveAsOf">) => (m.cveAsOf && m.cveAsOf < m.builtAt ? m.cveAsOf : m.builtAt);

type Meta = Pick<IndexMeta, "mode" | "builtAt" | "cveAsOf" | "plugins">;

export function Checker({ meta, sample }: { meta: Meta; sample: SampleClient[] | null }) {
  const [list, setList] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [report, setReport] = useState<Report | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  async function run(text: string) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      // Plugin lists hold no HTML, and a firewall may reject a request that does.
      const body = JSON.stringify({ list: text.replace(/<[^>]*>/g, " ") });
      const send = () =>
        fetch("/api/check", { method: "POST", headers: { "Content-Type": "application/json" }, body, signal: AbortSignal.timeout(12_000) });
      // The first request after a quiet spell can be slow or get lost, so try once more.
      const res = await send().catch(send);
      const data = await res.json().catch(() => null);
      if (!res.ok || !data) throw new Error(data?.error ?? "The check did not finish. Try again in a minute.");
      setReport({ ...data, results: tellApart(data.results) });
      requestAnimationFrame(() => heading.current?.focus());
    } catch (e) {
      setReport(null);
      setError(e instanceof TypeError || e instanceof DOMException ? "Could not reach the server. Check your connection and try again." : (e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const end = dataDate(meta).slice(0, 10);
  const own = report?.results.some((r) => r.version && stopsFor(r.vulns, r.version, end).length > 1);
  return (
    <>
      <section className="ask">
        <div className="intro">
          <h1>The first update isn’t always the safe one</h1>
          <p>
            An update can fix one security hole and leave another open. Paste your WordPress plugins to find
            the version of each that closes every one on record.
          </p>
          {sample && <p>Then keep watch: a version that’s fine today can stop being safe. <a href="#sample">See it happen to a sample client</a></p>}
        </div>
        <form onSubmit={(e) => { e.preventDefault(); run(list); }}>
          <label htmlFor="list">Your plugins, one per line</label>
          <textarea
            id="list" value={list} onChange={(e) => setList(e.target.value)} rows={9}
            spellCheck={false} autoCapitalize="off" autoCorrect="off"
            placeholder={"plugin-name 1.2.3"} aria-describedby="how"
            onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); run(list); } }}
          />
          <div className="actions">
            <button type="submit" className="primary" disabled={busy}>{busy ? "Checking…" : "Check my plugins"}</button>
            <button type="button" disabled={busy} onClick={() => { setList(EXAMPLES[meta.mode]); run(EXAMPLES[meta.mode]); }}>
              Try an example
            </button>
          </div>
          {error && <p className="error" role="alert">{error}</p>}
          <div id="how" className="how">
            <p>Your list isn’t stored. Plugin names are looked up on WordPress.org.</p>
            <details>
              <summary>Where to find the list</summary>
              <p>In WordPress, open Tools, Site Health, Info, then copy the site info and paste all of it here.</p>
              <p>With command-line access, run <code>{COMMAND}</code></p>
            </details>
          </div>
        </form>
      </section>
      {report && <Results report={report} headingRef={heading} />}
      {report && own && <OwnReplay key={report.checkedAt} results={report.results} end={end} />}
      {sample ? <Sample clients={sample} end={end} invite /> : !report && <Story />}
      <About />
      {!report && (
        <p className="data">
          Checked against two sources, Wordfence and the CVE List: {meta.plugins.toLocaleString("en-US")} plugins with known vulnerabilities, data
          from {dayEastern(dataDate(meta))}.
        </p>
      )}
    </>
  );
}

function Results({ report, headingRef }: { report: Report; headingRef: React.RefObject<HTMLHeadingElement | null> }) {
  const { results, meta } = report;
  const count = (v: Result["verdict"]) => results.filter((r) => r.verdict === v).length;
  const bad = count("vulnerable");
  const unsure = count("needs-version") + count("unrecognised") + count("odd-version");
  const clear = results.filter((r) => r.verdict === "clear");
  const rest = results.filter((r) => r.verdict !== "clear");
  const updates = results.filter((r) => r.target && r.slug && r.directory !== "missing");
  const vendor = results.filter((r) => r.target && (!r.slug || r.directory === "missing"));
  const age = Math.floor((Date.parse(report.checkedAt) - Date.parse(dataDate(meta))) / 86_400_000);
  const summary = [
    `${plural(results.length, "plugin")} in your list`,
    count("closed") && `${count("closed")} removed from WordPress.org`,
    unsure && `${unsure} couldn’t be checked`,
    count("minor") && `${count("minor")} with low-impact notes only`,
    clear.length && `${clear.length} with nothing known`,
  ].filter(Boolean).join(", ");

  return (
    <section className="results" aria-labelledby="results">
      <h2 id="results" ref={headingRef} tabIndex={-1}>
        {bad ? `${plural(bad, "plugin")} with known vulnerabilities` : unsure === results.length ? "None of these plugins could be checked" : "No known vulnerabilities in the plugins we could check"}
      </h2>
      <p className="sum">{summary}. Data from {dayEastern(dataDate(meta))}.</p>
      {age >= 3 && <p className="error" role="status">This data is {age} days old. Newer vulnerabilities may be missing.</p>}
      {updates.length > 0 && <Commands key={report.checkedAt} updates={updates} />}
      <ClientReport key={`client-${report.checkedAt}`} results={results} date={dayEastern(dataDate(meta))} />
      {vendor.length > 0 && (
        <p className="vendor">
          Not on WordPress.org, so update from the vendor: {[...new Set(vendor.map((r) => `${r.name} ${r.target}`))].join(", ")}.
        </p>
      )}
      <ul className="rows">{rest.map((r, i) => <Row key={`${report.checkedAt}-${i}`} r={r} meta={meta} />)}</ul>
      {bad > 0 && (
        <p className="offer">
          Plugins run on PHP, which needs updates too. <a href="https://phpatch.com">Scan your site’s PHP for free</a>
        </p>
      )}
      {clear.length > 0 && (
        <div className="clear">
          <h3>Nothing known</h3>
          <p>No published vulnerability matches these versions. That isn’t proof they are safe.</p>
          <ul>{clear.map((r, i) => (
            <li key={i}><span>{r.name}</span> <span className="v">{r.version ?? "no version given"}</span></li>
          ))}</ul>
        </div>
      )}
    </section>
  );
}

function ClientReport({ results, date }: { results: Result[]; date: string }) {
  const [site, setSite] = useState("");
  const [state, setState] = useState("");
  const t = totals(results);
  const need = results.filter((r) => r.verdict !== "clear" && r.verdict !== "minor");
  const quiet = results.length - need.length;
  const copy = () =>
    navigator.clipboard.writeText(reportText(results, site.trim(), date)).then(() => setState("Copied"), () => setState("Copying was blocked. Print it instead."));
  return (
    <details className="client">
      <summary>Report for a client</summary>
      <div className="setup">
        <label htmlFor="site">Site or client name (optional)</label>
        <input id="site" value={site} onChange={(e) => setSite(e.target.value)} maxLength={80} autoComplete="off" />
        <p className="soft">The name stays in your browser.</p>
      </div>
      <article className="sheet">
        <h3>Plugin security report{site.trim() && ` for ${site.trim()}`}</h3>
        <p className="soft">{plural(results.length, "plugin")} in the list. Vulnerability data from {date}.</p>
        {t.now > 0 && (
          <table>
            <caption>Known security holes on this site</caption>
            <tbody>
              <tr><th scope="row">Today</th><td>{t.now}</td></tr>
              <tr><th scope="row">If each plugin stops at the fix for its worst hole</th><td>{t.firstFix}</td></tr>
              <tr className="best"><th scope="row">After the updates below{uncounted(results)}</th><td>{t.target}</td></tr>
            </tbody>
          </table>
        )}
        <ul>{need.map((r, i) => <li key={i}><strong>{r.name}{r.version && ` ${r.version}`}</strong> {actions(r)}</li>)}</ul>
        {quiet > 0 && <p>Nothing significant is known for {need.length ? "the other " : ""}{plural(quiet, "plugin")}.</p>}
        <p className="soft">
          This covers published plugin vulnerabilities only. “Nothing known” isn’t proof that a plugin is safe.
          Made with {NAME}, phpatch-safe-version.amplify.app
        </p>
      </article>
      <div className="actions">
        <button type="button" onClick={copy}>Copy as text</button>
        <button type="button" onClick={() => window.print()}>Print or save as PDF</button>
        <span role="status">{state}</span>
      </div>
    </details>
  );
}

function Commands({ updates }: { updates: Result[] }) {
  const [state, setState] = useState<"" | "Copied" | "Select the text to copy it">("");
  const text = updates.map((r) => `wp plugin update ${r.slug} --version=${r.target}`).join("\n");
  return (
    <details className="commands">
      <summary>Update commands for {plural(updates.length, "plugin")}</summary>
      <p>Back up the site first, then run these with WP-CLI.</p>
      <pre tabIndex={0}>{text}</pre>
      <button type="button" onClick={() =>
        navigator.clipboard.writeText(text).then(() => setState("Copied"), () => setState("Select the text to copy it"))}>
        Copy commands
      </button>
      <span role="status">{state}</span>
    </details>
  );
}

function advice(r: Result): React.ReactNode {
  switch (r.verdict) {
    case "vulnerable":
      return r.target ? <>Update to <strong>{r.target}</strong>{updateTo(r).slice(r.target.length)}</> : <>No safe version is known. Turn it off and replace it.</>;
    case "closed":
      return <>Removed from WordPress.org{r.closedReason ? ` (${r.closedReason.toLowerCase()})` : ""}. It won’t get updates, so plan to replace it.</>;
    case "needs-version":
      return <>Add its version as a number, such as 3.2.1. {plural(r.vulns.length, "vulnerability is", "vulnerabilities are")} on record for this plugin.</>;
    case "odd-version":
      return r.latest
        ? <>Check the version: {r.version} is newer than the latest release, {r.latest}</>
        : <>Check the version: we couldn’t confirm that {r.version} exists. It’s newer than every version in our records.</>;
    case "minor":
      return <>No significant vulnerability is known for this version</>;
    default:
      return r.directory === "unavailable"
        ? <>Couldn’t check this one: WordPress.org didn’t answer. Try again shortly.</>
        : <>We can’t tell which plugin this is. Enter its folder name from wp-content/plugins, such as classic-editor. If it’s a paid or custom plugin, ask its author.</>;
  }
}

function Row({ r, meta }: { r: Result; meta: IndexMeta }) {
  return (
    <li className={`row ${r.verdict}`}>
      <div className="what">
        <h3>{r.name}</h3>
        <p className="v">{r.version ? `${r.verdict === "odd-version" ? "You entered" : "Installed"}: ${r.version}` : r.typed ? `“${r.typed}” isn’t a version number` : "No version given"}</p>
      </div>
      <div className="do">
        <p className="advice">{advice(r)}</p>
        {r.trap && (
          <p className="trap">
            Don’t stop at {r.trap.version}. It fixes the worst hole but leaves {plural(r.trap.open, "other")} open.
          </p>
        )}
        {isMajorJump(r) && <p className="trap">This is a major update, so test it on a copy of the site first.</p>}
        {r.steps.length > 1 && r.target && <Stairs steps={r.steps} />}
        {r.verdict === "vulnerable" && (
          <>
            <details>
              <summary>{plural(r.vulns.length, "known vulnerability", "known vulnerabilities")}, worst {worst(r.vulns)}</summary>
              <ul className="vulns">{r.vulns.map((v) => <Hole key={v.id} v={v} plugin={r.name} meta={meta} />)}</ul>
            </details>
          </>
        )}
        {r.notes.length > 0 && (
          <details>
            <summary>{plural(r.notes.length, "low-impact note")}, not counted above</summary>
            <ul className="vulns">{r.notes.map((v) => <Hole key={v.id} v={v} plugin={r.name} meta={meta} />)}</ul>
          </details>
        )}
      </div>
    </li>
  );
}

const worst = (v: Vuln[]) => (v[0].score === null ? "not rated" : `${v[0].severity.toLowerCase()} (${v[0].score.toFixed(1)})`);

/** Counts come from the three published records listed under the chart. */
const STORY: Step[] = [
  { version: "3.24.1", open: 3 },
  { version: "3.24.2", open: 2 },
  { version: "3.24.4", open: 0 },
];
const STORY_CVES = ["CVE-2026-125812", "CVE-2026-147316", "CVE-2026-147313"];

function Story() {
  return (
    <section className="story" aria-labelledby="story">
      <div>
        <h2 id="story">It happened to WP Rocket in late 2026</h2>
        <p>
          Version 3.24.2 closed a critical hole, rated 9.8 out of 10. Sites that updated were still exposed
          to two more until 3.24.4 came out on December 10.
        </p>
      </div>
      <div>
        <Stairs steps={STORY} first="" />
        <p className="notice">
          From the published records:{" "}
          {STORY_CVES.map((id, i) => (
            <span key={id}>{i > 0 && ", "}<a href={`https://www.cve.org/CVERecord?id=${id}`} target="_blank" rel="noreferrer">{id}</a></span>
          ))}
        </p>
      </div>
    </section>
  );
}

function Hole({ v, plugin, meta }: { v: Vuln; plugin: string; meta: IndexMeta }) {
  return (
    <li>
      <a href={v.link} target="_blank" rel="noreferrer">{v.title}</a>
      <SharedNote title={v.title} plugin={plugin} />
      <p>
        {v.score === null ? "Not rated" : `${v.severity} ${v.score.toFixed(1)}`}
        {v.cve && <>, <a href={`https://www.cve.org/CVERecord?id=${v.cve}`} target="_blank" rel="noreferrer">{v.cve}</a></>}
        {v.published && `, published ${day(v.published)}`}
        {v.informational && ", little real-world impact"}
      </p>
      <p className="notice">{v.notices.map((n) => meta.notices[n]?.notice).filter(Boolean).join("; ")}</p>
    </li>
  );
}
