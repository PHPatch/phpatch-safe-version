import { REPO } from "../lib/brand.ts";

const PARTS: [string, string][] = [
  ["AWS Amplify", "The website, the Postgres database and the sign-in are one app, set up in one file and released together."],
  ["Amazon EventBridge", "Every six hours, a schedule starts the next two steps."],
  ["AWS Lambda", "It starts a build that collects the newest records. Half an hour later, it has the app recheck every client site."],
  ["Row-level security", "The database itself decides who can read each row, so one agency can’t see another’s clients."],
];

export function About() {
  return (
    <section className="story" id="built" aria-labelledby="built-title">
      <div>
        <h2 id="built-title">How it’s built</h2>
        <p>
          Answers come from two public sources, matched by CVE number. If either can’t be collected, the last good
          version stays up, with the date of its data.
        </p>
        <p>
          <a href={`${REPO}#how-it-works`}>Read the code</a>, or{" "}
          <a href="https://builder.aws.com/content/3NztywsgXpkoGxvateM43cKseMv/the-safe-version-that-stopped-being-safe">the story of building it</a>.
        </p>
      </div>
      <dl className="parts">
        {PARTS.map(([name, does]) => <div key={name}><dt>{name}</dt><dd>{does}</dd></div>)}
      </dl>
    </section>
  );
}
