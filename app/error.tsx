"use client";
export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <main className="prose">
      <h1>This page didn’t load</h1>
      <p>Nothing you pasted was saved. Load it again, and if it still fails, try in a few minutes.</p>
      <button className="primary" onClick={reset}>Load again</button>
    </main>
  );
}
