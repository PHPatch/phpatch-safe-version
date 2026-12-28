import type { Metadata } from "next";
import { NAME } from "../../lib/brand.ts";
import { dataMeta } from "../../lib/source.ts";

export const metadata: Metadata = { title: `Data licences | ${NAME}` };

export default async function Licences() {
  const { notices } = await dataMeta();
  const groups = new Map<string, { url: string; notices: string[] }>();
  for (const n of notices) {
    const g = groups.get(n.license) ?? { url: n.url, notices: [] };
    g.notices.push(n.notice);
    groups.set(n.license, g);
  }
  return (
    <main className="prose">
      <h1>Data licences</h1>
      <p>
        Each result links to its own vulnerability record and shows that record’s copyright line. These
        are the licences the records come under.
      </p>
      {[...groups].map(([license, g]) => (
        <section key={license}>
          <h2>{[...new Set(g.notices)].join("; ")}</h2>
          <p>{license}</p>
          {g.url && <p><a href={g.url}>{g.url}</a></p>}
        </section>
      ))}
    </main>
  );
}
