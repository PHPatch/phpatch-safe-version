import { checkList } from "./source.ts";
import type { SampleClient } from "./sample-view.ts";

/** Invented clients. The plugins and versions are real, and were out by the day they were chosen. */
const CLIENTS: [client: string, slug: string, version: string][] = [
  ["Bluebird Bakery", "wp-rocket", "3.24.2"],
  ["Oak Street Dental", "redirection", "5.10.1"],
  ["Riverside Yoga", "duplicate-page", "4.5.9"],
];

/** The sample clients with today's records, or null when the data can't tell the story (invented sample data). */
export async function sampleClients(): Promise<SampleClient[] | null> {
  const { results } = await checkList(CLIENTS.map(([, slug, version]) => `${slug} ${version}`).join("\n"));
  const clients = CLIENTS.flatMap(([client, slug, version]) => {
    const r = results.find((x) => x.slug === slug);
    if (!r || !["vulnerable", "clear", "minor"].includes(r.verdict)) return [];
    return [{ client, plugin: r.name, version, target: r.target, vulns: r.vulns }];
  });
  return clients[0]?.vulns.length ? clients : null;
}
