// fleet.js — compose the loop status object the UI lives on, by merging the
// pure libs: spec + cadence + ledger + triage + trust + scheduler state.

import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { parse as parseSpec } from './spec.js';
import { parseCadence, nextRuns, periodMs } from './cadence.js';
import { parseTriage, latestByLoop } from './triage.js';
import { recentFor } from './ledger.js';
import { computeTrust } from './trust.js';
import { schedulerStatus } from './scheduler/launchd.js';
import { buildLifecycle } from './mission-state.js';

function readMaybe(path) {
  try { return existsSync(path) ? readFileSync(path, 'utf8') : ''; } catch { return ''; }
}

function countVerdicts(entries, loop) {
  let accepted = 0;
  let rejected = 0;
  for (const e of entries) {
    if (e.loop !== loop) continue;
    if (e.section === 'accepted') accepted++;
    if (e.section === 'rejected') rejected++;
  }
  return { accepted, rejected };
}

// Build the full status object for one loop.
export function loopStatus(project, spec, { ledgerEntries, triageEntries, activeRuns = new Map(), now = new Date() }) {
  const model = parseCadence(spec.cadence);
  const next = nextRuns(model, 3, now).map((d) => d.toISOString());
  const disabled = existsSync(join(project.path, '.claude', 'loops', `${spec.name}.disabled`));
  const lastRuns = recentFor(ledgerEntries, { loop: spec.name, limit: 10 });
  const lastTriage = latestByLoop(triageEntries)[spec.name] || null;
  const { accepted, rejected } = countVerdicts(triageEntries, spec.name);
  const trust = computeTrust({
    loop: spec.name,
    risk: spec.risk,
    ceiling: project.riskCeiling,
    ledgerEntries,
    accepted,
    rejected,
  });
  const sched = spec.runtime === 'launchd'
    ? schedulerStatus(project, spec.name)
    : { adapter: spec.runtime, external: true };
  const activeRun = activeRuns.get(`${project.id}:${spec.name}`) || null;
  const lifecycle = buildLifecycle({
    project,
    spec,
    lastTriage,
    lastRuns,
    scheduler: sched,
    disabled,
    activeRun,
    now,
  });

  return {
    project: project.id,
    projectName: project.name,
    projectPath: project.path,
    name: spec.name,
    spec: {
      cadence: spec.cadence,
      runtime: spec.runtime,
      risk: spec.risk,
      model: spec.model,
      allowedTools: spec.allowedTools,
      timeoutS: spec.timeoutS,
      goalType: spec.goalType,
      goalLabel: spec.goalLabel,
      task: spec.task,
      doneWhen: spec.doneWhen,
      healthyWhen: spec.healthyWhen,
      progressSignals: spec.progressSignals,
    },
    cadenceModel: { kind: model.kind, periodMs: periodMs(model) },
    nextRuns: next,
    disabled,
    scheduler: sched,
    activeRun,
    lifecycle,
    lastRuns,
    lastTriage: lastTriage ? { ts: lastTriage.ts, verdict: lastTriage.verdict, body: lastTriage.body } : null,
    trust,
  };
}

// Build the whole fleet: array of loop status objects across all projects.
export function buildFleet(projects, { now = new Date(), activeRuns = new Map() } = {}) {
  const ledgerEntries = globalThis.__orreryLedgerCache || [];
  const out = [];
  for (const project of projects) {
    const triageRaw = readMaybe(join(project.path, 'TRIAGE.md'));
    const { entries: triageEntries } = parseTriage(triageRaw, project.id);
    for (const s of project.specs) {
      const raw = readMaybe(s.path);
      if (!raw) continue;
      const spec = parseSpec(raw);
      if (!spec.name) spec.name = s.name;
      out.push(loopStatus(project, spec, { ledgerEntries, triageEntries, activeRuns, now }));
    }
  }
  return out;
}
