import { checkList, dataMeta } from "../lib/source.ts";
import { Checker } from "./checker.tsx";

/** The records behind the replay. Sample data has none, and the page then shows the plain story. */
async function rocket() {
  const { results } = await checkList("wp-rocket 3.24.1");
  return results[0]?.vulns ?? [];
}

export default async function Page() {
  const [meta, vulns] = await Promise.all([dataMeta(), rocket()]);
  return (
    <main>
      <Checker meta={{ mode: meta.mode, builtAt: meta.builtAt, cveAsOf: meta.cveAsOf, plugins: meta.plugins }} rocket={vulns} />
    </main>
  );
}
