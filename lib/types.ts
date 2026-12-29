import type { Range } from "./version.ts";

export interface Vuln {
  id: string;
  title: string;
  ranges: Range[];
  patched: string[];
  severity: "Critical" | "High" | "Medium" | "Low" | "None" | "Unrated";
  score: number | null;
  cve: string | null;
  link: string;
  published: string | null;
  informational: boolean;
  /** Positions in IndexMeta.notices: copyright lines that must be shown with the record. */
  notices: number[];
}

/**
 * compareOnly: Wordfence holds this hole already, so only the ranges are compared.
 * shared: several plugins use this name, so only a current WordPress.org title can settle it.
 */
export type LooseVuln = Vuln & { shared: boolean; compareOnly?: boolean };

export interface PluginEntry {
  name: string;
  vulns: Vuln[];
}

export type Shard = Record<string, PluginEntry>;

export interface IndexMeta {
  mode: "live" | "sample";
  builtAt: string;
  /** Time of the newest record in the CVE List copy, or null for sample data. */
  cveAsOf: string | null;
  plugins: number;
  records: number;
  notices: { notice: string; license: string; url: string }[];
}

export interface DirectoryInfo {
  status: "listed" | "closed" | "missing" | "unavailable";
  name?: string;
  latest?: string;
  lastUpdated?: string;
  closedReason?: string;
}

export interface InputItem {
  slug: string | null;
  name: string | null;
  version: string | null;
  /** What stood where the version belongs, when it isn't one: "latest", "invalid". */
  typed?: string;
}

export type Verdict = "vulnerable" | "needs-version" | "closed" | "unrecognised" | "odd-version" | "minor" | "clear";

/** One step on the way from the installed version to the target. */
export interface Step {
  version: string;
  open: number;
}

export interface Result {
  verdict: Verdict;
  slug: string | null;
  name: string;
  version: string | null;
  typed?: string;
  vulns: Vuln[];
  /** Records the source marks informational. Shown, but they never decide the advice. */
  notes: Vuln[];
  /** Lowest version with no known vulnerability, or null when there is none. */
  target: string | null;
  /** Set when versions above the target have holes: the version from which all are clear again, or null. */
  again?: string | null;
  steps: Step[];
  /** The update that closes the worst hole but still leaves others open. */
  trap: Step | null;
  latest: string | null;
  lastUpdated: string | null;
  directory: DirectoryInfo["status"];
  closedReason: string | null;
}

export interface Report {
  results: Result[];
  meta: IndexMeta;
  checkedAt: string;
}
