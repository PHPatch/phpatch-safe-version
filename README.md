# Patch Doublecheck

**[Try the live app](https://phpatch-safe-version.amplify.app)** or [watch the 1:55 demo](https://youtu.be/LTz4Dh6HDMQ).

![The answer for WP Rocket 3.24.1: update to 3.24.4, with a chart of 3 holes, 2 holes, then none](docs/answer.png)

Finds the WordPress plugin version you can stop at, then tells you when that changes.

- **Check, with no account:** paste a plugin list and get the update that closes every known vulnerability, not just the first one.
- **Watch your client sites:** sign in, save each client's plugins and the versions you chose. Every six hours the app rechecks them, and shows which client stopped being safe and the version to move to. Each client has a dated history to print or copy: what was chosen, when a hole was published, when it was updated, and how many days that took.
- **Let sites report themselves:** one WP-CLI command on a client's server sends its plugin versions, and a crontab line keeps them up to date. Updates and removals then appear in the history by themselves, marked as reported by the site. Client sites with an open hole come first, then the ones with the most days with a known hole.
- **Sample agency, with no account:** press Play on the home page and see one of three invented clients stop being safe, from WP Rocket's real published records. Then update it, or let the site report its new version, and see the dated history and the ranking change. Check your own list and Play works on your plugins too.

The fix for one vulnerability can still carry another. WP Rocket 3.24.2 closed a critical hole (CVE-2026-125812) while two more stayed open until 3.24.4. Patch Doublecheck tests every candidate version against every record for that plugin, and shows how many holes are left at each step.

## Run it

Needs Node.js 22.12 or later.

```bash
npm ci
npm run dev
```

Without an API key it uses invented sample plugins, and says so on every page. For real data, make a free key in your Wordfence account under Integrations, then:

```bash
WORDFENCE_API_KEY=... npm run dev
```

`npm test` runs the tests. With PHP installed, they also compare the version logic with PHP's own `version_compare` on 40,000 pairs.

## Deploy to AWS Amplify

Needs the latest AWS CLI v2, signed in (`aws login`).

```bash
aws amplifygen3 app list                                   # checks your sign-in
aws amplifygen3 create --name phpatch-safe-version         # keeps the amplify.jsonc here
printf %s "$WORDFENCE_API_KEY" | aws amplifygen3 var set WORDFENCE_API_KEY --secret -e preview -e production
aws amplifygen3 deploy                                     # prints the preview URL
aws amplifygen3 deploy -e production                       # after checking the preview
```

The first deploy to each environment also creates its database and sign-in from the `backend` block and applies `migrations/`. After that, every deploy applies new migrations by itself.

To refresh the data every six hours, connect the repository so that production follows the `live` branch, and stop preview from building on every push:

```bash
aws amplifygen3 app edit --git . --git-branch live
aws amplifygen3 env edit --env preview --git-branch ""     # preview deploys from the CLI only
```

Then run `bash infra/refresh.sh` in AWS CloudShell. Amazon EventBridge Scheduler then runs a small AWS Lambda function at 4:17 and 10:17, morning and evening, Eastern time. It starts a production build that collects fresh data, watches `/api/data` until that data is up, then has the app recheck every client site. Half an hour later it rechecks once more, in case the build was slow. An alert already sent isn't sent again. It can only start builds of this one environment. If a source can't be fetched, the last good version stays live. To release new code, merge `main` into `live`.

Every live build downloads the Wordfence feed, which allows about one download per 30 minutes. Leave that long between builds.

To update the CVE records by hand, clone [cvelistV5](https://github.com/CVEProject/cvelistV5) and run `npm run update-cves -- <that folder>`.

## How it works

1. **Build:** `scripts/build-index.ts` turns the Wordfence Intelligence feed, plus recent records from the public CVE List, into 256 small files, so a check reads a few kilobytes instead of the whole feed.
2. **Check:** `/api/check` reads the list (plain lines, WP-CLI output or Site Health info), matches each version, and asks WordPress.org whether the plugin is still listed.
3. **Answer:** a plugin that no source knows is reported as "not found", never as clear.

### Why two sources

Wordfence is the main source, but holes that other companies publish can take a week or more to reach it. In December 2026 its feed didn't have two WP Rocket holes yet, so with that feed alone the app called 3.24.2 safe when the answer was 3.24.4. `scripts/update-cves.ts` collects plugin records from the last 90 days of the CVE List into `data/cve-recent.json`. The build adds the ones Wordfence doesn't hold, matched by CVE number, so nothing is counted twice. When both hold a hole but give different fixes, the later fix counts. About a third of the recent records give only a plugin name, no slug. Those are kept by name and compared with the plugin's WordPress.org title at check time, never dropped.

`npm run audit` asks the app about every one of those recent records and lists the answers that miss.

### Which plugin is it?

Site Health shows display names, not slugs, and an obscure plugin can carry a popular one's name. Each build fetches the names of WordPress.org's 1,200 most-used plugins. Any other name is checked with WordPress.org first. When it still isn't clear which plugin is meant, the app asks for the slug instead of guessing.

A list pasted into the free check is used for the answer only. It isn't logged or stored. Plugin names are sent to WordPress.org to look them up.

### Use it from another site

`POST /api/check` with `{"list": "wp-rocket 3.24.1"}` answers any website, with no key. Show the notices in `meta.notices` next to the records, as the data's terms ask.

### Client sites and privacy

Six Postgres tables hold what an agency saves: `sites`, `picks` (a plugin and the version chosen), `changes` (holes published since), `moves` (each version it left, filed by the database itself), `alerts` (who wants emails) and `feeds` (a key for each site that reports its own versions). The rules are in the database, in `migrations/`, not only in the app's code:

- Row level security lets an account reach its own rows only, even with a direct call to the data API.
- No account can write or edit its own history.
- No account can write its own alerts. Only the app's server role can, and it can't change what an agency saved.
- A signed-in "Check now" reads through the agency's own token, so it sees that agency's rows and no others.
- Deleting an account deletes everything it saved.

`scripts/privacy-check.ts` proves this against a deployed preview: it signs up two agencies and has one try to read, change, delete and pose as the other.

An answer of "couldn't check" is never recorded as "still fine".

### Reports from a client site

"Let this site report its own versions" makes a command with a key for that one site:

```bash
wp plugin list --fields=name,version,status --format=json --skip-plugins --skip-themes \
  | curl -sS -H "Authorization: Bearer <key>" --data-binary @- https://phpatch-safe-version.amplify.app/api/report
```

It prints what is known about each version. The report holds plugin folder names, versions and status, and nothing else about the site. The key can file reports for its one site. It can't read anything, and it stops working when the agency turns it off. An empty or broken report changes nothing, and a plugin that couldn't be checked is never taken for removed. Someone who controls the client's server could send a false report, so the history says "the site reported", not that it was verified.

### Email alerts

Off until an agency turns them on, and sent only to an address it has confirmed. After each recheck, the AWS Lambda function asks the app what is due, sends one email for each agency with Amazon SES, and reports back. The app itself has no permission to send email. Every email has a link that stops them without signing in. To set it up, confirm a sender in Amazon SES, run `ALERT_FROM=<sender> ALERT_REPLY_TO=<your inbox> bash infra/refresh.sh`, and set `ALERTS_READY=yes` on production.

### Report for a client

"Report for a client" turns the result into a page an agency can print, save as a PDF or copy into an email. It counts the known holes today, after each plugin's fix for its worst hole, and after the versions the app names. It is made in the browser, and the client's name is never sent.

## Limits

- It suggests the lowest version named in the vulnerability records or listed as latest on WordPress.org. An unnamed version in between may also be safe.
- Records that Wordfence marks informational are shown as notes. They don't change the advice.
- CVE records without a plugin slug are matched by name, and skipped when the name isn't an exact match for one plugin.
- It knows published vulnerabilities only. "Nothing known" isn't proof that a plugin is safe.
- Plugins only, not themes or WordPress itself. Up to 200 at a time.

## Related work

PHPatch published `wpchecker`, a beta command-line tool, in October 2026, and has since discontinued it. It read plugin versions from a live site and looked them up in a small bundled dataset. Patch Doublecheck, first called PHPatch Safe Version, is a separate app written from scratch in December 2026. It shares no code or data with wpchecker, and answers a different question: which update is actually safe to land on.

## Data and licence

Code: MIT. Vulnerability data: Wordfence Intelligence, © Defiant Inc., under its [terms](https://www.wordfence.com/wordfence-intelligence-terms-and-conditions/), which allow display and redistribution when the copyright line and licence are kept. CVE, © The MITRE Corporation. The app links every record and shows its notice.

Not affiliated with or endorsed by WordPress, Wordfence, WP Rocket or AWS.
