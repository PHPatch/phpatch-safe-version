import { Checker } from "./checker.tsx";
import { getMeta } from "../lib/store.ts";

export default async function Page() {
  const meta = await getMeta();
  return (
    <main>
      <Checker meta={{ mode: meta.mode, builtAt: meta.builtAt, cveAsOf: meta.cveAsOf, plugins: meta.plugins }} />
    </main>
  );
}
