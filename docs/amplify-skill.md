# Built with the AWS Amplify skill

The skill was installed from the Agent Toolkit for AWS before any code was written, on December 25, 2026:

```bash
npx skills add aws/agent-toolkit-for-aws/skills --skill aws-amplify --agent claude-code -y
```

`skills-lock.json` is the installer's own record, and the installed copy is in `.claude/skills/aws-amplify/` (Apache-2.0, © its authors).

What the skill decided in this project:

| Decision | Where it came from |
|---|---|
| Gen 3 with `amplify.jsonc`, not Gen 2 | `SKILL.md`, "Gen 3 or Gen 2" |
| `deploy.build` runs `@aws-amplifygen3/adapter-nextjs`, output `.amplify` | `references/getting-started.md`, "Framework Adapters" |
| `package.json` keeps `next build`; the adapter runs that script itself | same file, "When `.amplify` is missing" |
| The API key is an Amplify secret, never a `NEXT_PUBLIC_` variable | `references/core-var.md` |
| Security headers come from `next.config.ts` | `SKILL.md`, "Security Considerations" |
| The database and sign-in come from a `backend` block, and were added to the live app with `app edit --backend add` | `references/backend-add.md` |
| Each table's migration also grants it, turns on row level security and adds its policies | `SKILL.md`, "Backend Rules" |
| The server signs in to the database with its AWS role; only the publishable key reaches a browser | `references/backend-sdk-server.md`, `SKILL.md` |
| Preview first, then production, with a person's yes | `SKILL.md`, "Critical Rules" |

## Check it yourself

`npx skills list` in this repository, on December 26, 2026:

```text
Project Skills

aws-amplify  modified  .claude/skills/aws-amplify
  Agents: Claude Code  ·  Source: aws/agent-toolkit-for-aws
```

It says "modified" because we added the toolkit's `LICENSE` file to the folder. Every other file is identical to commit `554ab0a` of `aws/agent-toolkit-for-aws`, the version named in `skills-lock.json`. To compare:

```bash
git clone https://github.com/aws/agent-toolkit-for-aws /tmp/toolkit
git -C /tmp/toolkit checkout 554ab0a7d67c5f12181c09873c1cf19afa3b270a
diff -r /tmp/toolkit/skills/core-skills/aws-amplify .claude/skills/aws-amplify
```

The skill has been in the repository since its first commit (`136b155`), and the app was deployed with the commands it teaches: `aws amplifygen3 create`, `var set --secret`, `deploy` to preview, then `deploy -e production`.
