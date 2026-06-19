# Orrery — the Understand-First Loop Builder (design)

**Principle:** Orrery understands a project *before* it automates it. Comprehension
is step one; loops are the last step — and only ones that fit the project's real
purpose and real phase. This replaces the hollow "Create a loop" form. The manual
prototype was a deep-read of a production repo, which correctly killed a
mismatched loop (auditor-gate) before it ran.

## The flow — five steps, one screen each, progress streamed

1. **Understand.** Point it at a project (a path on the machine Orrery runs on).
   Orrery fans out several focused readers in parallel over the real code — each a
   `claude -p` agent on a different angle:
   - **Purpose** — what it does, in plain terms.
   - **Map** — how it's built (entry points, key modules).
   - **Phase** — backtest / paper / live, dormant / active — inferred from code + `git log`.
   - **Risk** — what must never be touched (secrets, money/order paths, prod DB).
   - **Checks** — what's actually verifiable (tests, lint, health endpoints).
   You watch them work, Run-Theater style.

2. **Explain.** A synthesis pass turns those into a plain-English **brief**: what
   this project is, what it's for, what phase it's in. Saved as a readable file in
   the project (`.claude/orrery/brief.md`) — editable, ownable, git-able.

3. **Align.** Alongside the brief, the synthesis surfaces 3–6 plain-English
   **questions** about the genuine ambiguities it hit ("Is the goal X?", "Still
   figuring out Y or is it settled?", "What would scare you if it broke silently?").
   You answer in plain language, and you can **correct the brief inline** where it
   misread the code. Answers + corrections fold back in (`.claude/orrery/answers.md`).
   This step is as much about helping the *owner* understand their own project as the
   system understanding it.

4. **Propose.** Only now, given confirmed purpose **and phase**, Orrery proposes 1–3
   loops — each in plain English: what it watches, why it matters *for this project
   right now*, cadence, risk tier. (Backtesting project → edge-health loop; live →
   rule-guardian; etc.) Each comes with a ready draft spec.

5. **Build.** You pick. Orrery writes the spec file(s) into `.claude/loops/`; they
   appear as satellites in the sky, born `read-only` (Earned Orbit).

## Backend (reuses what's already built)

- `POST /api/understand/:project/start` — orchestrates the parallel reader `claude -p`
  calls + the synthesizer; streams progress over SSE (reuses `runner.js` + run-events).
- `GET  /api/understand/:project` — current brief + questions + proposals.
- `POST /api/understand/:project/answers` — save answers/corrections; re-synthesize the
  brief and generate the loop proposals.
- `POST /api/loops` *(exists)* — write the chosen specs.
- **Understand engine** = the deep-read workflow pattern implemented server-side: a set
  of templated focused-reader prompts (purpose/map/phase/risk/checks) + a synthesizer
  that emits `{brief, questions[], (after answers) proposals[]}`. Each proposal carries a
  draft spec the existing parser/writer can persist.

## Artifacts — filesystem stays the database

Per project, under `.claude/orrery/`: `brief.md`, `answers.md`, `proposals.json`. All
plain files the owner can read, edit, and commit. Nothing hidden in a DB.

## Reused, not rebuilt

`runner.js` (`claude -p` on marcus), SSE streaming + Run-Theater-style progress UI,
spec parser/writer, SpecCard, ConfirmDialog, Earned-Orbit read-only default.

## Not in v1

Auto re-understanding on code change; a "understand my whole fleet at once" batch;
storing the brief in git history automatically (it's just a file you can commit).

## Folder picking — local vs remote (open-source plan)

The picker is the in-app folder browser (`GET /api/fs/list`) — required for the
REMOTE case (browsing the server's filesystem from another device; a browser can't
open a native dialog or see the server's disk, same as VS Code Server / Jupyter).
For the OPEN-SOURCE LOCAL case, ship Orrery in a desktop wrapper (Tauri or Electron)
so it can open the true native Finder / Windows folder dialog and return a real
path. Plan: native dialog when running locally as a desktop app; in-app browser when
running remotely. Both ship; the UI picks based on whether a native bridge exists.

## Build order

1. Understand engine + `start`/stream endpoint (server-side fan-out + synthesis).
2. Understand + Explain screens (streamed readers → brief view).
3. Align screen (questions + inline brief correction → answers).
4. Propose screen (loop proposals from brief+answers) → reuse Build/spec-write.
5. Wire as the Fleet's "Add a project" entry point; retire the dead "Create a loop" button.
