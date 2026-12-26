/**
 * Runs at the start of every live Amplify build: collects the newest plugin
 * records from the public CVE List. If that fails, the build goes on with the
 * copy in data/cve-recent.json, and the site shows that copy's date.
 * Skipped without WORDFENCE_API_KEY, because sample builds don't use the records.
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const MAX_AGE_DAYS = 14;
const LIST = "https://github.com/CVEProject/cvelistV5";
const file = new URL("../data/cve-recent.json", import.meta.url);

if (process.env.WORDFENCE_API_KEY) {
  const dir = mkdtempSync(join(tmpdir(), "cves-"));
  const git = (...args: string[]) => execFileSync("git", args, { stdio: "pipe", timeout: 300_000 });
  const year = new Date().getUTCFullYear();
  const started = Date.now();
  try {
    git("clone", "-q", "--depth", "1", "--filter=blob:none", "--no-checkout", LIST, dir);
    git("-C", dir, "sparse-checkout", "set", `cves/${year}`, `cves/${year - 1}`);
    git("-C", dir, "checkout", "-q");
    execFileSync(process.execPath, ["--experimental-strip-types", fileURLToPath(new URL("update-cves.ts", import.meta.url)), dir], { stdio: "inherit" });
    console.log(`CVE List collected in ${Math.round((Date.now() - started) / 1000)} s.`);
  } catch (e) {
    console.warn(`Could not collect the CVE List, so this build uses the saved copy. ${e instanceof Error ? e.message.split("\n")[0] : ""}`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  const { asOf } = JSON.parse(readFileSync(file, "utf8")) as { asOf: string };
  const age = (Date.now() - Date.parse(asOf)) / 86_400_000;
  // Better to keep serving the last good version than to publish this as fresh.
  if (!(age < MAX_AGE_DAYS)) throw new Error(`The saved CVE records are ${Math.round(age)} days old.`);
}
