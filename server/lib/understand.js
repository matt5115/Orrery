// understand.js — the Understand-First engine. Reads a project with several
// focused agents, synthesizes a plain-English brief + questions, and (after the
// owner answers) proposes loops matched to the project's real purpose AND phase.
// All artifacts are plain files under the project's .claude/orrery/.

import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { claudeText, extractJson, READ_TOOLS } from './claude.js';
import { RISK_TIERS, RUNTIMES } from './spec.js';

// The five reading angles. Each is an independent read-only agent.
export const READERS = [
  { key: 'purpose', title: 'Purpose', prompt: (p) => `You are reading the project at ${p} to explain, in PLAIN ENGLISH for a smart non-programmer, WHAT THIS PROJECT IS AND DOES. Read CLAUDE.md, README*, docs, package manifests, and the main entry points/core logic. Answer: what does it do, who/what is it for, and what is the single most important thing it produces or decides? Avoid jargon; define any term you must use. Cite the files you relied on. If unclear or contradictory, say so — do not invent.` },
  { key: 'map', title: 'Map', prompt: (p) => `You are reading the project at ${p} to map HOW IT IS BUILT. List the main pieces (entry points, key folders/modules and what each is responsible for), the stack/languages, and how data or control flows through it at a high level. Keep it to what a newcomer needs to find their way. Cite files. Don't invent structure that isn't there.` },
  { key: 'phase', title: 'Phase', prompt: (p) => `You are reading the project at ${p} to determine WHAT PHASE it is actually in: early/experimental, actively developed, in production, or dormant. Use \`git -C ${p} log --oneline -40\`, \`git -C ${p} log --since="60 days ago" --oneline\`, file recency, TODO/notes, and any "status"/"closed"/"deprecated" language in docs or code. If it involves money, data pipelines, or external effects, state plainly whether those are LIVE, simulated/paper, or off. Quote the strongest evidence. If you can't tell, say so.` },
  { key: 'risk', title: 'Risk', prompt: (p) => `You are reading the project at ${p} to find what an automated loop MUST NEVER TOUCH. Identify: secrets/credentials (list file NAMES only, never open them), money/order/payment paths, production databases, auth/permissions code, deploy/push steps, and anything irreversible. Also note any hard rules already written in CLAUDE.md. Output a clear "never touch" list with one-line reasons. Cite files.` },
  { key: 'checks', title: 'Checks', prompt: (p) => `You are reading the project at ${p} to find what is VERIFIABLE — the things a loop could actually run or measure. Identify: test suites (framework + exact command + rough count), lint/typecheck/build commands, backtest/replay scripts, health endpoints, and any existing scheduled jobs (launchd/cron/CI/vercel/railway). Give exact commands where you can. Don't run anything; just inventory. Cite files.` },
];

function artifactDir(project) { return join(project.path, '.claude', 'orrery'); }
function ensureDir(project) { const d = artifactDir(project); if (!existsSync(d)) mkdirSync(d, { recursive: true }); return d; }
function readMaybe(p) { try { return existsSync(p) ? readFileSync(p, 'utf8') : null; } catch { return null; } }

export function readArtifacts(project) {
  const d = artifactDir(project);
  const questionsRaw = readMaybe(join(d, 'questions.json'));
  const proposalsRaw = readMaybe(join(d, 'proposals.json'));
  return {
    brief: readMaybe(join(d, 'brief.md')),
    questions: questionsRaw ? safeJson(questionsRaw, []) : null,
    answers: readMaybe(join(d, 'answers.md')),
    proposals: proposalsRaw ? safeJson(proposalsRaw, []) : null,
  };
}
function safeJson(s, fallback) { try { return JSON.parse(s); } catch { return fallback; } }

function synthPrompt(project, readers) {
  return `You are writing a plain-English brief about the project at ${project.path} for its OWNER, who is smart but not a programmer and wants to understand what it is before automating anything. Base it ONLY on these five reader reports; where they disagree or are unsure, say so honestly.

PURPOSE:\n${readers.purpose}\n\nMAP:\n${readers.map}\n\nPHASE:\n${readers.phase}\n\nRISK:\n${readers.risk}\n\nCHECKS:\n${readers.checks}

Return ONLY a JSON object, no prose around it:
{
  "brief": "<GitHub-flavored markdown. Four short sections with headings: '## What it is' (3-4 sentences a non-coder fully gets), '## How it works', '## What phase it is in' (be direct: experimental/active/production/dormant; live vs simulated vs off for anything with real effects), '## What matters most' (what would hurt if it broke silently). No file paths in the prose; plain English.>",
  "questions": [ { "id": "q1", "q": "<a plain-English question about a genuine ambiguity you hit — e.g. the goal, the phase, or what would scare them if it broke>", "why": "<one line: why the answer changes what loop makes sense>" } ]
}
Provide 3 to 6 questions, focused on what you genuinely could not determine from the code and what most affects which automation would help.`;
}

function proposePrompt(project, brief, answers) {
  const tiers = RISK_TIERS.join(' | ');
  const runtimes = RUNTIMES.join(' | ');
  return `You are proposing automated "loops" for the project at ${project.path}. A loop is a small scheduled job that runs Claude headlessly to watch, check, build toward a finite goal, or report on the project and writes its result to TRIAGE.md. Propose loops that fit the project's REAL purpose and REAL phase — not generic ones. If the project is still experimental/being-figured-out, prefer loops that help it LEARN (run its backtests/tests and report whether things are working/holding up) over loops that merely guard finished rules. Never propose anything that touches the "never" items.

There are two kinds of loops:
- finite: a mission with a specific ending. It eventually writes DONE to TRIAGE.md and marks .claude/loops/<name>.state.json as complete.
- ongoing: a monitor/check/guard that should keep running forever. It never writes DONE; it updates health, evidence, and blockers.

THE OWNER'S BRIEF:\n${brief}\n\nTHE OWNER'S ANSWERS & CORRECTIONS:\n${answers || '(none provided)'}

Return ONLY a JSON object, no prose around it:
{
  "proposals": [
    {
      "name": "<kebab-case-loop-name>",
      "summary": "<2-3 plain-English sentences: what this loop watches/does and WHY it matters for THIS project right now>",
      "cadence": "<human cadence, e.g. 'weekdays 07:00' or 'weekly Sunday 09:00' or 'nightly 02:00'>",
      "risk": "<${tiers}>",
      "runtime": "<${runtimes} — use 'launchd' unless there is a clear reason>",
      "goal_type": "<finite | ongoing>",
      "spec": "<the FULL loop spec as markdown in EXACTLY this format>"
    }
  ]
}

Each "spec" string must be a complete loop file in this exact format (fill it in for the loop):
# loop: <name>
cadence: <cadence>
runtime: launchd
risk: <tier>
model: haiku
allowed_tools: <comma list — read-only loops get Read,Grep,Glob,Write,Edit plus only the exact Bash(...) commands the task runs>
timeout_s: 900
goal_type: <finite|ongoing>
goal_label: <short plain-English mission>

TASK: <numbered, concrete steps the loop performs. It must update .claude/loops/<name>.state.json at the start, after meaningful progress, and when blocked. It must end by writing an OK/ACTION/WARN entry to TRIAGE.md; finite loops write DONE only when the DONE WHEN criteria are truly satisfied.>
DONE WHEN: <for finite loops only: bullet or numbered criteria that prove the mission is complete>
HEALTHY WHEN: <for ongoing loops only: bullet or numbered criteria that prove the loop is healthy>
PROGRESS SIGNALS: <observable evidence Orrery should use to understand movement>
may do: <its narrow scope>
never: <hard limits — inherit every "never touch" item from the brief verbatim. Ongoing loops never write DONE. Finite loops must not claim DONE unless every DONE WHEN item is met.>

Propose 1 to 3 loops, best first. Born read-only unless the phase clearly warrants more.`;
}

// Run the comprehension pass. emit(event) streams coarse progress; signal cancels.
export async function runUnderstand(project, emit, signal) {
  ensureDir(project);
  emit({ type: 'phase', name: 'reading', label: 'Reading the code from five angles', total: READERS.length });
  const readers = {};
  let doneCount = 0;
  await Promise.all(READERS.map(async (r) => {
    emit({ type: 'reader:start', key: r.key, title: r.title });
    const res = await claudeText({ prompt: r.prompt(project.path), cwd: project.path, model: 'sonnet', allowedTools: READ_TOOLS, signal });
    readers[r.key] = res.ok ? res.text : `(this reader could not complete: ${res.error || 'no output'})`;
    doneCount++;
    emit({ type: 'reader:done', key: r.key, title: r.title, ok: res.ok, done: doneCount, total: READERS.length });
  }));
  if (signal?.aborted) { emit({ type: 'cancelled' }); return { brief: '', questions: [] }; }

  writeFileSync(join(artifactDir(project), 'readers.json'), JSON.stringify(readers, null, 2));
  emit({ type: 'phase', name: 'synthesizing', label: 'Writing the plain-English brief' });
  const synth = await claudeText({ prompt: synthPrompt(project, readers), cwd: project.path, model: 'sonnet', allowedTools: ['Read', 'Grep', 'Glob'], signal });
  const parsed = extractJson(synth.text) || { brief: synth.text || '(synthesis failed)', questions: [] };
  const brief = parsed.brief || '(no brief produced)';
  const questions = Array.isArray(parsed.questions) ? parsed.questions : [];

  writeFileSync(join(artifactDir(project), 'brief.md'), brief);
  writeFileSync(join(artifactDir(project), 'questions.json'), JSON.stringify(questions, null, 2));
  emit({ type: 'brief', brief, questions });
  return { brief, questions };
}

// Save the owner's answers + any corrected brief.
export function saveAnswers(project, { answers, briefOverride } = {}) {
  ensureDir(project);
  if (typeof answers === 'string') writeFileSync(join(artifactDir(project), 'answers.md'), answers);
  if (typeof briefOverride === 'string' && briefOverride.trim()) writeFileSync(join(artifactDir(project), 'brief.md'), briefOverride);
}

// Propose loops from the (possibly corrected) brief + answers.
export async function runPropose(project, emit, signal) {
  const { brief, answers } = readArtifacts(project);
  emit({ type: 'phase', name: 'proposing', label: 'Designing loops for this project' });
  const res = await claudeText({ prompt: proposePrompt(project, brief || '', answers || ''), cwd: project.path, model: 'sonnet', allowedTools: ['Read', 'Grep', 'Glob'], signal });
  const parsed = extractJson(res.text) || {};
  const proposals = Array.isArray(parsed.proposals) ? parsed.proposals : [];
  writeFileSync(join(artifactDir(project), 'proposals.json'), JSON.stringify(proposals, null, 2));
  emit({ type: 'proposals', proposals });
  return proposals;
}
