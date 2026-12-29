import type { Metadata } from "next";
import { NAME } from "../../lib/brand.ts";
import { sampleClients } from "../../lib/sample.ts";
import { dataMeta } from "../../lib/source.ts";
import { Sites } from "./sites.tsx";

export const metadata: Metadata = { title: `Client sites | ${NAME}` };

export default async function Page() {
  const [meta, sample] = await Promise.all([dataMeta(), sampleClients()]);
  const end = (meta.cveAsOf && meta.cveAsOf < meta.builtAt ? meta.cveAsOf : meta.builtAt).slice(0, 10);
  return (
    <main className="desk">
      {process.env.AMPLIFY_BACKEND_URL ? <Sites sample={sample} end={end} mail={process.env.ALERTS_READY === "yes"} /> : <p className="prose">Accounts aren’t set up on this copy. The free check on the home page still works.</p>}
    </main>
  );
}
