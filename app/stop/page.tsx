import type { Metadata } from "next";
import { NAME } from "../../lib/brand.ts";

export const metadata: Metadata = { title: `Stop alert emails | ${NAME}`, robots: { index: false }, referrer: "no-referrer" };

export default async function Page({ searchParams }: { searchParams: Promise<{ t?: string; done?: string }> }) {
  const { t, done } = await searchParams;
  return (
    <main className="prose">
      <h1>{done === "yes" ? "Alert emails are off" : "Stop alert emails"}</h1>
      {done === "yes" ? <p>Your client sites are still being checked. You can turn the emails on again under <a href="/sites">Client sites</a>.</p>
        : typeof t === "string" ? (
          <form method="post" action={`/api/stop?t=${encodeURIComponent(t)}`}>
            <p>Your client sites stay saved, and they’re still checked every eight hours.</p>
            <button type="submit" className="primary">Stop the emails</button>
          </form>
        ) : <p>That didn’t work. Open the link from the email again, or turn the emails off under <a href="/sites">Client sites</a>.</p>}
    </main>
  );
}
