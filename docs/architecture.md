# Architecture

Orrery is a local-first web app. It is one Node process serving a Hono API and a built React UI.

## Pieces

| Area | Files | Role |
| --- | --- | --- |
| CLI | `bin/orrery.js` | Starts the server, binds a host, prints the token URL, serves `web/dist` |
| API | `server/app.js` | Routes for projects, loops, runs, triage, jobs, cadence, and setup |
| Security | `server/middleware.js` | Host/Origin guard, bearer auth, JSON-only mutations, confirm tokens, headers |
| Config | `server/config.js` | Local config at `~/.claude/loop-builder.json` |
| Discovery | `server/lib/discovery.js` | Finds projects and loop specs under configured roots |
| Understand | `server/lib/understand.js` | Runs reader agents, writes briefs, questions, answers, and proposals |
| Runner | `server/lib/runner.js` | Starts Claude Code loop runs with clamped tools and a per-loop lock |
| Scheduler | `server/lib/scheduler/launchd.js` | Generates, installs, loads, and unloads macOS launchd plists |
| UI | `web/src/` | Fleet view, loop detail, run theater, triage, and understand flow |

## Data Model

Orrery intentionally uses files instead of a database.

```text
~/.claude/loop-builder.json       # Orrery config and access token
~/.claude/loops/ledger.jsonl      # global run ledger
~/.claude/loops/DISABLED          # global kill switch marker

<project>/.claude/orrery/         # understand artifacts
<project>/.claude/loops/*.md      # loop specs
<project>/TRIAGE.md               # findings and actions
```

That makes the system easy to inspect and easy to back up. It also means generated artifacts can contain private project details. Review them before committing.

## Request Flow

1. The browser calls `/api/*` with a bearer token.
2. Middleware checks Host, Origin, auth, content type, and security headers.
3. Mutating routes that run or schedule loops use a second confirmation token.
4. The runner starts `claude -p "/loop-run <name>"` in the project directory.
5. Events stream into the Run Theater and are also available by polling.
6. Results land in `TRIAGE.md` and the run ledger.

## Trust Model

Earned Orbit is computed from the ledger and triage decisions. A loop starts read-only, can earn promotion through clean runs and accepted drafts, and is capped by the project's declared risk ceiling.

The trust model is advisory plus confirm-gated. It does not silently grant autonomy.
