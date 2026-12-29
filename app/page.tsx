import { sampleClients } from "../lib/sample.ts";
import { dataMeta } from "../lib/source.ts";
import { Checker } from "./checker.tsx";

export default async function Page() {
  const [meta, sample] = await Promise.all([dataMeta(), sampleClients()]);
  return (
    <main>
      <Checker meta={{ mode: meta.mode, builtAt: meta.builtAt, cveAsOf: meta.cveAsOf, plugins: meta.plugins }} sample={sample} />
    </main>
  );
}
