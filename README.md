<p align="center">
  <img src="assets/orrery-header.svg" alt="Orrery banner" width="100%">
</p>

<h1 align="center">Orrery</h1>

<p align="center">
  <strong>A local-first cockpit for Claude Code loops.</strong>
  <br>
  Understand a project, design small scheduled jobs, and watch the fleet as an orbiting system instead of a cron table.
</p>

<p align="center">
  <a href="#quickstart">Quickstart</a>
  ·
  <a href="#how-it-works">How it works</a>
  ·
  <a href="#security-model">Security</a>
  ·
  <a href="docs/architecture.md">Architecture</a>
  ·
  <a href="docs/loop-spec.md">Loop specs</a>
</p>

<p align="center">
  <img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-56d3ff">
  <img alt="Node.js 20+" src="https://img.shields.io/badge/node-%3E%3D20-4ade80">
  <img alt="Local first" src="https://img.shields.io/badge/local--first-yes-a78bfa">
  <img alt="Scheduler: launchd" src="https://img.shields.io/badge/scheduler-launchd-fb923c">
</p>

Orrery points at a codebase, reads it with focused Claude Code agents, explains what the project actually is, and then proposes loops: small scheduled jobs that watch, check, report, and draft while you stay in control.

The filesystem is the database. Loops are Markdown files. Triage is Markdown. Run history is a plain local ledger. The cockpit is a web UI that runs on your own machine or a private tailnet.

## What the Name Means

An orrery is a mechanical model of the solar system. It shows planets and moons moving around a central star in their true relationships, so you can understand a whole system at a glance.

That is the interface metaphor here. Your machine is the star. Each project is a planet. Each loop is a satellite. A loop's orbit speed is its cadence, its glow is its status, and a loop that needs you becomes visible in the sky. Orrery turns scheduled automation from a hidden cron table into a model you can watch.

## Why Orrery

Most automation tools start with "what task do you want?" Orrery starts with "what is this project?"

It reads the real code from several angles before proposing anything:

| Reader | What it looks for |
| --- | --- |
| Purpose | What the project is for and what it produces |
| Map | Entry points, key modules, and system shape |
| Phase | Whether the project is experimental, active, production, dormant, simulated, or live |
| Risk | Secrets, money paths, databases, deploy steps, and anything irreversible |
| Checks | Tests, scripts, health checks, and measurable signals |

Only after that does Orrery propose loops that fit the project. Every loop starts grounded as read-only and can earn wider autonomy only through clean runs and explicit human confirmation.

## Features

| Capability | What it gives you |
| --- | --- |
| Understand-first setup | A plain-English brief before any automation is written |
| Loop specs as Markdown | Jobs you can read, review, edit, commit, or delete |
| Orbital fleet view | A visual status map for scheduled jobs across projects |
| Run Theater | Live run progress, tool events, result text, cost, and status |
| Launch preflight | Scheduling is blocked until the loop has a successful one-time check and explicit boundaries |
| Triage inbox | Findings surface as action cards instead of vanishing in logs |
| Earned Orbit | Trust grows from evidence, not vibes |
| Local-first storage | No hosted database, no opaque state, no lock-in |
| Private-network cockpit | Localhost by default, optional Tailscale binding |

## Quickstart

Requires:

- Node.js 20 or newer
- Claude Code CLI installed and logged in
- macOS for scheduled `launchd` loops

```sh
npm install
npm run build
npm start
```

Orrery starts on `127.0.0.1:4144` and prints a local URL with an access token in the fragment.

To reach the cockpit from another device on your private Tailscale network:

```sh
npm start -- --tailscale
```

Do not bind Orrery to a public interface. It is a local owner tool, not a hosted multi-user service.

## First Run

1. Open the URL printed by `npm start`.
2. Add a project folder under one of Orrery's configured roots.
3. Let the reader agents build a plain-English brief.
4. Correct the brief and describe what you want in your own words.
5. Pick proposed loops to write.
6. Run a one-time check.
7. Launch the loop into orbit once preflight passes.

Generated project artifacts live under:

```text
.claude/orrery/     # briefs, questions, answers, proposals
.claude/loops/      # loop specs and loop status files
TRIAGE.md           # findings and actions
```

Review those files before committing them to another repo.

Before Orrery installs or loads an automatic schedule, it runs a launch preflight. A loop must have a successful one-time check, a `may do:` section, and a `never:` section. If it is not ready, the dialog shows what is missing and offers to run the one-time check first.

## How It Works

```mermaid
flowchart LR
  A["Project folder"] --> B["Reader agents"]
  B --> C["Plain-English brief"]
  C --> D["Owner corrections"]
  D --> E["Loop proposals"]
  E --> F["Markdown loop specs"]
  F --> G["Run now or launchd schedule"]
  G --> H["Launch preflight"]
  H --> I["TRIAGE.md + ledger"]
  I --> J["Fleet + Earned Orbit"]
```

The backend is Node and Hono. The frontend is React and Vite. Claude Code does the project reading and loop execution. The scheduler adapter currently targets macOS `launchd`.

Read more:

| Document | Contents |
| --- | --- |
| [Architecture](docs/architecture.md) | Server, UI, storage, runner, and scheduler layout |
| [Loop Spec](docs/loop-spec.md) | The Markdown contract every loop follows |
| [Security Policy](SECURITY.md) | Operating boundaries and vulnerability reporting |
| [Contributing](CONTRIBUTING.md) | Local development and PR expectations |

## Security Model

Orrery is designed for a trusted owner machine and a private network.

Built-in controls:

- Bearer-token authentication for `/api/*` routes.
- Host and Origin checks to reduce DNS rebinding risk.
- JSON-only mutating requests.
- Confirmation prompts for higher-impact actions.
- Browser CSP plus server security headers.
- Tool clamping before Claude Code loop runs.
- Loop-name validation and project-root containment.
- Launch preflight before automatic scheduling.
- Global kill switch for loop execution.

Important limits:

- Anyone with network access and the token can trigger local owner actions.
- Claude Code can read project files you point Orrery at.
- Generated briefs and proposals may contain private project details.
- Do not expose Orrery directly to the internet.

## Command Reference

```sh
npm start                 # start on 127.0.0.1
npm start -- --tailscale  # bind to this machine's Tailscale IP
npm start -- --port=4145  # choose a port
npm start -- --rotate-token
npm run dev:server
npm run dev:web
npm test
npm run build
```

## Project Layout

```text
bin/       CLI entrypoint and static UI serving
server/    Hono API, middleware, runner, parser, discovery, preflight, scheduler
web/       React cockpit UI
test/      Unit tests for cadence, specs, triage, trust, preflight, and dialogs
launchd/   macOS launchd template
docs/      Public docs for architecture and loop specs
```

## Status

Orrery is early local-first software. The current release is best for people comfortable with Node, Claude Code, local filesystem tools, and private-network services. Scheduler support is macOS-first today.

## Contributing

Issues and pull requests are welcome after the public repository exists. Please keep the local-first security model intact: no public bind by default, no hosted database assumption, no silent autonomy expansion.

See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

MIT. See [LICENSE](LICENSE).
