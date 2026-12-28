import type { Metadata, Viewport } from "next";
import "@fontsource-variable/schibsted-grotesk";
import "./globals.css";
import { getMeta } from "../lib/store.ts";
import pkg from "../package.json";

export const metadata: Metadata = {
  title: "PHPatch Safe Version",
  description:
    "Find the WordPress plugin update that closes every known security hole, not just the first one.",
};
export const viewport: Viewport = { themeColor: "#ffffff" };

export default async function Layout({ children }: { children: React.ReactNode }) {
  const meta = await getMeta();
  return (
    <html lang="en">
      <body>
        {meta.mode === "sample" && (
          <p className="sample" role="status">
            Sample data. These plugins are invented, so don’t use the results for a real site.
          </p>
        )}
        <header className="top">
          <a href="/" className="brand">PHPatch Safe Version</a>
          <a href="https://phpatch.com">phpatch.com</a>
        </header>
        {children}
        <footer className="foot">
          <p>
            {meta.mode === "live"
              ? "Vulnerability data comes from Wordfence Intelligence, © Defiant Inc., and CVE, © The MITRE Corporation. "
              : "The sample data was made up for this demo. "}
            <a href="/licences">Data licences</a>{" "}
            <a href="https://github.com/PHPatch/phpatch-safe-version">Source code</a>
          </p>
          <p>
            Independent tool by PHPatch. Not affiliated with or endorsed by WordPress, Wordfence, WP Rocket or AWS. Version {pkg.version}.
          </p>
        </footer>
      </body>
    </html>
  );
}
