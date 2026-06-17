# Orrery

Orrery is a local-first cockpit for loop engineering. Point it at a project, let
it read the real code, then build small scheduled Claude Code jobs that watch,
check, and report back.

The interface is an orrery: your machine is the star, projects are planets, and
loops are satellites. Each satellite's orbit shows its schedule and status, so
you can scan a fleet without reading a cron table.

## What It Does

- Reads a project with focused Claude Code agents before proposing automation.
- Writes plain-English project briefs and loop proposals you can edit.
- Stores loops as Markdown files under each project's `.claude/loops/` folder.
- Runs selected loops through headless Claude Code with a tool allow-list.
- Shows loop status, run history, and triage findings in a local web UI.
- Keeps loop trust visible with Earned Orbit: loops start read-only and require
  confirmation before gaining more autonomy.

## Current Status

This is early local-first software. It is designed for a trusted machine and a
private network, not for direct exposure to the public internet.

The current scheduler adapter targets macOS `launchd`. The rest of the app is
plain Node, Hono, React, and Vite, so other scheduler adapters can be added later.

## Requirements

- Node.js 20 or newer
- Claude Code CLI installed and logged in
- macOS for scheduled launchd loops

## Quickstart

```sh
npm install
npm run build
npm start
```

`npm start` binds to `127.0.0.1:4144` by default and prints a local URL with an
access token in the fragment.

To make the cockpit reachable from another device on your private Tailscale
network:

```sh
npm start -- --tailscale
```

Do not bind Orrery to a public interface. Anyone who can reach the server and has
the token can trigger local actions that are intended only for the owner.

## How the Loop Flow Works

1. Add a project folder.
2. Orrery reads the project from several angles: purpose, architecture, phase,
   risk, and checks.
3. You review and correct the brief.
4. Orrery proposes loops matched to that project.
5. You choose which specs to write.
6. Loops appear in the fleet and can be run manually or scheduled.

## Security Model

Orrery is built around local ownership, not hosted multi-tenant security.

The app includes:

- Bearer-token authentication for `/api/*` routes.
- Host and Origin checks to reduce DNS rebinding risk.
- JSON-only mutating requests.
- Confirmation prompts for higher-impact actions.
- A browser CSP and matching server security headers.
- Tool clamping before Claude Code loop runs.
- A global kill switch for loop execution.

Important limits:

- A local authenticated user can add projects under configured roots and ask
  Claude Code to read them.
- Project briefs, answers, proposals, loop specs, triage files, and ledgers are
  plain local files. Review them before committing them to any repo.
- Do not store API keys, credentials, private databases, or personal logs inside
  demo projects used with Orrery unless you intend Claude Code to see them.
- Do not expose Orrery directly to the internet.

See [SECURITY.md](SECURITY.md) for reporting and operating guidance.

## Project Files

- `bin/orrery.js` starts the server and serves the built UI.
- `server/` contains the Hono API, auth middleware, loop runner, discovery,
  scheduler adapter, and parsers.
- `web/` contains the React UI.
- `test/` contains unit tests for parsers, cadence, triage, and trust.
- `launchd/` contains a template for running the app with macOS launchd.

## Development

```sh
npm install
npm run dev:server
npm run dev:web
```

Run tests:

```sh
npm test
```

Build the frontend:

```sh
npm run build
```

## License

MIT
