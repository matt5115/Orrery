# Orrery

## The one line
Orrery is a local-first cockpit for **loop engineering**. Instead of prompting an
AI task by task, you point Orrery at a project; it reads the real code and explains
what the project actually is; and then it builds and runs **loops**: small scheduled
AI jobs that watch, check, and improve your work on their own. The whole fleet is
shown as a living model of orbiting satellites.

## Why it is called Orrery
An orrery is the centuries-old desk machine of brass gears that models the solar
system, with the planets and moons turning in their true orbits. That is the
interface. Your machine is the star. Each project is a planet. Each loop is a
satellite orbiting its planet. A loop's orbit speed is its schedule, and it fires
the instant it crosses the "run meridian" at the top. A loop's glow is its status,
and one that needs you flares red. You do not read a cron table; you watch a sky.
The name is the product.

## The two ideas behind it

**1. Understand before you automate.** The hard part of automating a codebase is
not writing the automation. It is knowing what the project actually is and what
phase it is in. So Orrery's first move is comprehension: it sends several agents
into your real code from different angles (purpose, architecture, current phase,
risk, what is verifiable), writes a plain-English brief, and asks you to confirm or
correct it in your own words. Only then does it propose automation, and only the
kind that fits where the project really is. This is not theory. Pointed at a live
trading system, Orrery's read correctly talked us out of a loop we were about to
build, because it did not match the project's actual phase.

**2. Trust is earned, measured, and visible. We call it Earned Orbit.** The thing
that kills agentic automation is the trust handoff. Full autonomy is frightening;
reviewing everything makes you the permanent bottleneck. Orrery's answer: every
loop is born grounded, meaning read-only, able only to report. It earns more
autonomy by proving itself with clean runs and drafts you accept, and you confirm
each promotion. The orbit visibly widens as trust grows. It is slow to earn and
instant to lose: a single bad outcome pulls it back in. Autonomy granted on
evidence, not faith.

## How it works, plainly
- **The filesystem is the database.** Every loop is a small Markdown file. Results
  land in a Markdown inbox. The run history is a plain log. Nothing is hidden in a
  database. You own and can read all of it.
- **Loops run on an always-on machine.** Orrery runs as a background service on a
  Mac that stays on, executing each loop with headless Claude on its schedule. You
  open the cockpit from any device on your private Tailscale network, like a website
  only your own devices can reach.
- **You stay the engineer.** Loops surface findings in a Triage inbox and as red
  beacons in the sky. The loop drafts; you decide. The system becomes the feedback
  loop, but you remain the person who understands what shipped.

## How you use it
1. Point it at a project with a folder picker. No typing.
2. Watch it read. Five agents study the code in about a minute.
3. Read the plain-English brief and fix anything it got wrong, in your own words.
4. Pick from the loops it proposes, each matched to the project's real purpose and phase.
5. It writes and runs them. They appear as satellites, born read-only, reporting into your inbox.

## Under the hood
- **Stack.** Node and Hono on the backend, React and Tailwind on the frontend
  (dark, mission-control aesthetic), plain JavaScript. Runs as a macOS LaunchDaemon
  and is reachable over Tailscale.
- **The Understand engine.** Parallel headless-Claude reader agents
  (purpose / map / phase / risk / checks) feed a synthesizer that produces a brief
  plus targeted questions; your answers feed a proposer that returns loop specs
  matched to the phase.
- **The loop spec.** A Markdown file: a header (cadence, runtime, risk tier, model,
  tool allow-list, timeout) and a body (TASK, may-do, never). Parsing is
  round-trip-safe, so hand edits are preserved.
- **The runner.** Headless Claude with LOOP_RUN set, tools clamped to the loop's
  risk tier, a per-loop lock, and an append-only run ledger.
- **Earned Orbit.** A pure function over the run ledger and your accept/reject
  verdicts produces a trust score, which drives confirm-gated, ceiling-capped
  promotions. A project whose rules forbid pushing can never reach the top tier.
- **Security.** A bearer token, Host and Origin pinning against DNS rebinding,
  JSON-only mutations, two-phase confirm on every destructive action (always showing
  the literal command it will run), a strict content-security policy, and inert
  rendering of loop output.
- **Loop safety.** Draft-only by default; never push or deploy; never read secrets;
  hard "never" lists inherited from each project's own rules.

## The proof
We built Orrery, deployed it to an always-on Mac, and pointed it at a real
options and futures trading system. It read the code, explained the strategy in
plain English, flagged exactly what a loop must never touch (real money was lost
there once to thin risk controls), and proposed automation matched to the real
goal of refining a strategy through backtests. Then a ten-minute sanity run
produced a rigorous, honest verdict that saved a one-to-two-day build from chasing
a dead end. That is the whole thesis in one session: understand first, automate
what fits, and earn trust as you go.
