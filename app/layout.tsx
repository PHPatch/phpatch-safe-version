import type { Metadata, Viewport } from "next";
import "@fontsource-variable/schibsted-grotesk";
import "./globals.css";
import { NAME, REPO } from "../lib/brand.ts";
import { dataMeta } from "../lib/source.ts";
import pkg from "../package.json";

export const metadata: Metadata = {
  title: NAME,
  // A preview borrows the live checker, and search engines should only list the live one.
  robots: process.env.CHECK_API ? { index: false } : undefined,
  description:
    "Find the WordPress plugin update you can stop at, and know when a client site stops being safe.",
};
export const viewport: Viewport = { themeColor: "#ffffff" };

export default async function Layout({ children }: { children: React.ReactNode }) {
  const meta = await dataMeta();
  return (
    <html lang="en">
      <body>
        {meta.mode === "sample" && (
          <p className="sample" role="status">
            Sample data. These plugins are invented, so don’t use the results for a real site.
          </p>
        )}
        <header className="top">
          <a href="/" className="brand">{NAME}</a>
          <nav>
            <a href="/#built">How it’s built</a>
            <a href="/sites">Client sites</a>
          </nav>
        </header>
        {children}
        <footer className="foot">
          <p>
            {meta.mode === "live"
              ? "Vulnerability data comes from Wordfence Intelligence, © Defiant Inc., and CVE, © The MITRE Corporation. "
              : "The sample data was made up for this demo. "}
            <a href="/licences">Data licences</a>{" "}
            <a href={REPO}>Source code</a>
          </p>
          <p>
            Independent tool by <a href="https://phpatch.com">PHPatch</a>. Not affiliated with or endorsed by WordPress, Wordfence, WP Rocket or AWS. Version {pkg.version}.
          </p>
        </footer>
      </body>
    </html>
  );
}
