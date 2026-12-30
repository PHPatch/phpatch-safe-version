import { byNeed, type Ranked } from "../lib/rank.ts";

/** Which client site to deal with first. */
export function Rank({ sites, link }: { sites: Ranked[]; link?: boolean }) {
  return (
    <table className="rank">
      <caption>Sites with an open hole first</caption>
      <thead><tr><th scope="col">Client site</th><th scope="col">Open holes now</th><th scope="col">Days with a known hole, past ones included</th></tr></thead>
      <tbody>
        {[...sites].sort(byNeed).map((s) => (
          <tr key={s.id}>
            <th scope="row">{link ? <a href={`#site-${s.id}`}>{s.name}</a> : s.name}</th>
            <td className={s.open ? "open" : ""}>{s.open || "None"}</td>
            <td>{s.days}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
