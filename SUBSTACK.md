# You Are Not Running Out of Prompts. You Are Running Out of Loops.

Most of us still drive AI one prompt at a time. You open a chat, describe a task, read the answer, paste, repeat. It works. It also caps your leverage at the speed of your own typing. The interesting shift is not a better model or a longer context window. It is a change in the unit of work: stop prompting task by task, start designing loops.

A loop is a small scheduled AI job that watches, checks, and improves your work on its own. Not a one-shot answer. A standing process with a cadence, a job, and a leash. Once you have a few running, you stop being the operator of every keystroke and start being the engineer of a system. That practice needs a place to live. That is what I built Orrery for, and I am open-sourcing it.

## What Orrery Is

Orrery is a local-first cockpit for loop engineering. You point it at a project. It reads the real code and explains what the project actually is. Then it builds and runs loops against that project, on a schedule, without you babysitting each run. The whole fleet shows up as a living model of orbiting satellites.

The name is the point. An orrery is the centuries-old desk machine of brass gears that models the solar system in true orbits. That is exactly the interface. Your machine is the star. Each project is a planet. Each loop is a satellite. A loop's orbit speed is its schedule. It fires as it crosses the run meridian. Its glow is its status, and one that needs you flares red. You watch a sky, not a cron table. A cron table tells you syntax. The sky tells you, at a glance, what is healthy, what is about to run, and what is on fire.

## Two Ideas That Make It Work

### Understand before you automate

Most automation tools start by asking what you want to automate. Orrery starts somewhere else. It tries to understand the project first. Several agents read the real code from different angles. One looks at purpose, one at architecture, one at the current phase, one at risk, one at what is actually verifiable. Then it writes a plain-English brief and asks you to confirm or correct it in your own words. Only after that does it propose automation, and only automation that fits the project's real phase.

This sounds like a nicety. It is the safety mechanism. I pointed Orrery at a real trading system, and its read of the code talked me out of a loop I was about to build, because the loop did not match the project's actual phase. The tool that was supposed to add automation removed some, correctly. Comprehension first means the proposals are grounded in what the code is, not what I assumed it was.

### Earned Orbit

The second idea is that trust is earned, measured, and visible. Every loop is born grounded: read-only, can only report. It earns more autonomy by proving itself with clean runs and drafts you accept, and you confirm each promotion yourself. As trust grows, the orbit visibly widens. You can see which loops have earned their distance.

Trust here is slow to earn and instant to lose. One bad outcome pulls a loop back in. And there is a hard ceiling per project: a repo whose rules forbid pushing can never reach the top tier, no matter how clean its record. The leash length is a function of proven behavior, capped by the rules you set. You never wake up to a loop that quietly granted itself more power than you agreed to.

## How It Works

The filesystem is the database. Every loop is a Markdown file. Results land in a Markdown inbox. Run history is a plain log. You own all of it and can read every byte without the app. No opaque store, no lock-in.

The loops run on an always-on machine as a background service, executing each loop with headless Claude on a schedule. You reach the cockpit from any device on your private Tailscale network. Under the hood it is Node and Hono on the backend, React and Tailwind on the front, with a dark mission-control look. On macOS the scheduler is a LaunchDaemon, written as an adapter so cron or systemd can come later.

The Understand engine is a small pipeline. Parallel reader agents feed a synthesizer that produces the brief and its questions. Your answers feed a proposer that writes loop specs. A loop spec is a Markdown file with a header (cadence, runtime, risk tier, model, tool allow-list, timeout) and a body (the task, what it may do, what it must never do). The runner executes that spec with tools clamped to its risk tier, a per-loop lock, and an append-only ledger. Earned Orbit is a pure function over that ledger plus your accept and reject verdicts. It produces a trust score, then confirm-gated, ceiling-capped promotions.

Safety is wired in at every layer. Loops are draft-only by default. They never push, never deploy, never read secrets, and they inherit a hard never-list from each project. The cockpit itself uses a bearer token, Host and Origin pinning against DNS rebinding, JSON-only mutations, a two-phase confirm that shows you the literal command before it runs, a strict CSP, and inert Markdown rendering.

## How You Use It

You point it at a project with a folder picker. You watch five agents read the code, which takes about a minute. You read the brief and fix what is wrong in your own words. You pick from the proposed loops, all matched to the project's real phase. Orrery writes and runs them, and they appear as satellites, born read-only. From there you stay the engineer. Loops surface findings in a Triage inbox and as red beacons, the loop drafts, and you decide.

## What Is Next

Orrery is open source under MIT. It runs locally, needs Node 20+ and the Claude Code CLI logged in, and you can have it up with `npm install`, `npm run build`, `npm start`. The scheduler is an adapter today, so cron and systemd support are the obvious next steps beyond the current macOS LaunchDaemon.

The bet underneath all of this is simple. The next unit of work with AI is not the prompt. It is the loop. The job of the engineer becomes designing the loops, setting their leashes, and reading the sky. Orrery is my attempt at the cockpit for that job. Clone it, point it at something real, and watch the first satellite go grounded.

---

**Alternate titles**

- Watch a Sky, Not a Cron Table: Introducing Orrery
- Earned Orbit: A Local-First Cockpit for Loop Engineering
- Stop Prompting Task by Task. Start Designing Loops.
