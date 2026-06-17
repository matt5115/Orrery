<p align="center">
  <img src="assets/orrery-header.svg" alt="Orrery banner" width="100%">
</p>

<h1 align="center">Orrery</h1>

<p align="center">
  <strong>A local-first mission control for Claude Code loops.</strong>
  <br>
  Map a codebase, launch careful automation, and watch the whole fleet move like an orbiting system instead of a hidden cron table.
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

Orrery is a local automation cockpit for people who want agents to be useful without becoming mysterious.

Point it at a repo and Orrery sends in focused Claude Code readers to map the terrain: purpose, architecture, maturity, risk, tests, signals, and places where automation could help. From that understanding it proposes loops: small scheduled jobs that watch, check, summarize, draft, or report while you keep the final authority.

The important part is that nothing disappears into a black box. The filesystem is the database. Loops are Markdown files. Triage is Markdown. Run history is a plain local ledger. The cockpit is a web UI that runs on your own machine or a private tailnet.

## What the Name Means

An orrery is a mechanical model of the solar system. It turns invisible celestial math into a machine you can watch: planets, moons, cadence, gravity, and relationship all moving together.

That is the interface metaphor here. Your machine is the star. Each project is a planet. Each loop is a satellite. A loop's orbital speed is its cadence, its glow is its status, and a loop that needs you becomes visible in the sky.

Orrery turns scheduled automation from buried infrastructure into an inspectable model. You do not have to remember what is running, where it lives, or whether it behaved last time. You can see the system.

## What Loops Are

A loop is a recurring agent job.

It might run every morning, every hour, every Monday, or only when you ask. It reads a project, checks something, produces a result, and leaves a trail. A good loop can monitor docs, inspect test output, summarize repo activity, draft release notes, check for stale generated files, or turn noisy project state into a short list of things that need attention.

The idea is simple. The hard part is making the loop understandable.

For a loop to be useful, the system needs to know more than "run this prompt later." It needs to understand:

- what project it belongs to
- what signal it is watching
- what tools it may use
- what it must never touch
- how often it should run
- what success looks like
- where its output should go
- when it should stop and ask for help

That is why loops are easy to imagine and surprisingly difficult to build well. Without structure, they become vague scheduled prompts. Without boundaries, they become risky. Without history, you cannot tell whether they are improving or drifting.

Orrery was built around that problem. It makes loops legible to both the person using them and the agent running them. A loop is not hidden scheduler glue; it is a Markdown contract with cadence, purpose, tool boundaries, expected output, and safety rules. Orrery helps you create the right loop for the project by first understanding the project itself, then proposing automation that fits the codebase instead of guessing from a blank prompt.

## Why Orrery

Most automation tools begin with a command: "What task should run?"

Orrery begins with context: "What is this project, and what would be safe to automate?"

It reads the real code from several angles before proposing anything:

| Reader | What it looks for |
| --- | --- |
| Purpose | What the project is for and what it produces |
| Map | Entry points, key modules, and system shape |
| Phase | Whether the project is experimental, active, production, dormant, simulated, or live |
| Risk | Secrets, money paths, databases, deploy steps, and anything irreversible |
| Checks | Tests, scripts, health checks, and measurable signals |

Only after that does Orrery propose loops that fit the project. Every loop starts grounded and conservative. It can earn wider autonomy only through clean runs, explicit boundaries, and human confirmation.

That makes Orrery useful for the kinds of jobs that are too repetitive to do by hand, but too important to hand to an agent without a paper trail:

- monitor whether docs still match the code
- check open issues against recent commits
- prepare weekly status notes from local project state
- scan for TODOs, failing checks, stale generated files, or suspicious changes
- draft triage items without silently changing the repo

## Features

| Capability | What it gives you |
| --- | --- |
| Understand-first setup | Claude Code reader agents produce a project brief before automation is written |
| Loop specs as Markdown | Jobs stay readable, diffable, reviewable, editable, and deletable |
| Orbital fleet view | A visual map of projects, loops, status, cadence, and attention points |
| Run Theater | Live progress, tool events, result text, cost, duration, and status |
| Launch preflight | Automatic scheduling is blocked until a one-time run passes and boundaries exist |
| Triage inbox | Findings become reviewable action cards instead of vanishing into logs |
| Earned Orbit | Trust increases from evidence, successful runs, and explicit approvals |
| Local-first storage | No hosted database, no vendor-controlled state, no lock-in |
| Private-network cockpit | Localhost by default, with optional Tailscale binding for your own devices |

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

Orrery starts on `127.0.0.1:4144` and prints a local URL with an access token in the fragment. Open that URL to enter the cockpit.

To reach the cockpit from another device on your private Tailscale network:

```sh
npm start -- --tailscale
```

Do not bind Orrery to a public interface. It is a local owner tool, not a hosted multi-user service.

## First Run

1. Open the URL printed by `npm start`.
2. Add a project folder under one of Orrery's configured roots.
3. Let the reader agents build the first map: purpose, architecture, risk, phase, and checks.
4. Correct the brief. The better the map, the better the loops.
5. Describe what you want watched, checked, summarized, or drafted.
6. Pick proposed loops to write as Markdown.
7. Run a one-time check and inspect the result.
8. Launch the loop into orbit once preflight passes.

Generated project artifacts live under:

```text
.claude/orrery/     # briefs, questions, answers, proposals
.claude/loops/      # loop specs and loop status files
TRIAGE.md           # findings and actions
```

Review those files before committing them to another repo.

Before Orrery installs or loads an automatic schedule, it runs a launch preflight. A loop must have a successful one-time check, a `may do:` section, and a `never:` section. If it is not ready, Orrery shows what is missing and can run the rehearsal first.

## How It Works

| Step | Flow |
| --- | --- |
| 1 | Project folder |
| 2 | Reader agents map purpose, architecture, phase, risk, and checks |
| 3 | Plain-English brief |
| 4 | Owner corrections |
| 5 | Loop proposals |
| 6 | Markdown loop specs |
| 7 | Run now or schedule with `launchd` |
| 8 | Launch preflight |
| 9 | `TRIAGE.md` plus local run ledger |
| 10 | Fleet view and Earned Orbit |

The backend is Node and Hono. The frontend is React and Vite. Claude Code does the project reading and loop execution. Storage is deliberately plain: Markdown specs, Markdown triage, JSON metadata, and an append-friendly local run ledger. The scheduler adapter currently targets macOS `launchd`.

At a high level:

- the server enforces project-root containment, token auth, Origin checks, and JSON-only mutations
- reader agents build the project brief before loops are proposed
- loop specs declare cadence, tools, `may do:` boundaries, and `never:` boundaries
- the runner clamps allowed tools before invoking Claude Code
- preflight prevents automatic scheduling until the loop has passed a one-time rehearsal
- the UI turns projects and loops into an operational map instead of a list of background jobs

Read more:

| Document | Contents |
| --- | --- |
| [Architecture](docs/architecture.md) | Server, UI, storage, runner, and scheduler layout |
| [Loop Spec](docs/loop-spec.md) | The Markdown contract every loop follows |
| [Security Policy](SECURITY.md) | Operating boundaries and vulnerability reporting |
| [Contributing](CONTRIBUTING.md) | Local development and PR expectations |

## Security Model

Orrery is designed for a trusted owner machine and a private network. The core assumption is simple: agents may help operate your local projects, but the owner should be able to inspect the contract, the output, and the history.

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

If you are evaluating Orrery for your own setup, treat it like a local development tool with scheduler powers. Keep it private, read the loop specs, and start with read-only or report-only loops until you trust the workflow.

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

Orrery is early local-first software for technically comfortable users. It is best suited for people who already live in repos, use Claude Code, understand local filesystem tools, and want agentic automation that can be inspected before it runs unattended. Scheduler support is macOS-first today.

## Contributing

Issues and pull requests are welcome. The project will be most interesting if it stays legible and owner-controlled: no public bind by default, no hosted database assumption, no silent autonomy expansion, and no magic state that cannot be read from disk.

See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

MIT. See [LICENSE](LICENSE).
