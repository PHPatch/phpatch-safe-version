import { knownOn } from "./watch.ts";
import type { Vuln } from "./types.ts";

/** The day the sample agency chose its versions. WP Rocket 3.24.4 didn't exist yet, so 3.24.2 was the one to stop at. */
export const CHOSEN = "2026-12-01";

export interface SampleClient {
  client: string;
  plugin: string;
  version: string;
  target: string | null;
  vulns: Vuln[];
}

/** Holes that came out after the version was chosen and were public by this day. */
export const newSince = (c: SampleClient, day: string) => {
  const before = new Set(knownOn(c.vulns, c.version, CHOSEN).map((v) => v.id));
  return knownOn(c.vulns, c.version, day).filter((v) => !before.has(v.id)).sort((a, b) => a.published!.localeCompare(b.published!));
};
