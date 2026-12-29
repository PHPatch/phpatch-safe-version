import type { Step } from "../lib/types.ts";

export const plural = (n: number, one: string, many = one + "s") => `${n} ${n === 1 ? one : many}`;

/** Each step is a version; its height is how many known holes that version still has. */
export function Stairs({ steps, first = " now", max = Math.max(...steps.map((s) => s.open)) }: { steps: Step[]; first?: string; max?: number }) {
  return (
    <ol className="stairs" aria-label="Known vulnerabilities left at each version">
      {steps.map((s, i) => (
        <li key={s.version} className={s.open ? "" : "done"}>
          <span className="n">{s.open ? plural(s.open, "hole") : "None known"}</span>
          <span className="bar" style={{ height: s.open ? 10 + Math.round((s.open / max) * 46) : 4 }} aria-hidden="true" />
          <span className="v">{s.version}{i === 0 && <small>{first}</small>}</span>
        </li>
      ))}
    </ol>
  );
}
