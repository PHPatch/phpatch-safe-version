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
| No database: the app keeps nothing about visitors | our choice |

Contest proof still to add: a screenshot of the skill in use while deploying.
