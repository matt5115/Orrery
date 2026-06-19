// mission-state.js -- the Flight Recorder layer. Specs are still the contract
// and TRIAGE.md is still the inbox; this file is the live mission dashboard.

import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseCadence, periodMs } from './cadence.js';

export const GOAL_TYPES = ['finite', 'ongoing'];
export const PHASES = ['not_started', 'planning', 'implementing', 'verifying', 'monitoring', 'blocked', 'complete'];
export const STATUSES = ['idle', 'running', 'progress', 'healthy', 'warn', 'action', 'blocked', 'complete', 'stale', 'paused'];

const DAY_MS = 24 * 60 * 60 * 1000;

export function missionStatePath(project, loopName) {
  return join(project.path, '.claude', 'loops', `${loopName}.state.json`);
}

export function readMissionState(project, spec) {
  const path = missionStatePath(project, spec.name);
  if (!existsSync(path)) return { path, exists: false, state: null, raw: null, mtimeMs: null, error: null, warnings: [] };
  let raw = '';
  let mtimeMs = null;
  try {
    raw = readFileSync(path, 'utf8');
    mtimeMs = statSync(path).mtimeMs;
  } catch (error) {
    return { path, exists: true, state: null, raw: null, mtimeMs, error: `Could not read ${path}: ${error.message}`, warnings: [] };
  }
  try {
    const parsed = JSON.parse(raw);
    const { state, warnings } = normalizeState(parsed, spec);
    return { path, exists: true, state, raw, mtimeMs, error: null, warnings };
  } catch (error) {
    return { path, exists: true, state: null, raw, mtimeMs, error: `Invalid Flight Recorder JSON: ${error.message}`, warnings: [] };
  }
}

export function writeMissionState(project, spec, patch = {}, { now = new Date() } = {}) {
  const existing = readMissionState(project, spec);
  const base = existing.state || inferredBaseline({ project, spec, now });
  const next = normalizeState({
    ...base,
    ...patch,
    version: 1,
    loop: spec.name,
    updatedAt: now.toISOString(),
  }, spec).state;
  const path = missionStatePath(project, spec.name);
  mkdirSync(join(project.path, '.claude', 'loops'), { recursive: true });
  writeFileSync(path, JSON.stringify(next, null, 2) + '\n');
  return { path, state: next, mtimeMs: statSync(path).mtimeMs };
}

export function buildLifecycle({
  project,
  spec,
  lastTriage = null,
  lastRuns = [],
  scheduler = null,
  disabled = false,
  activeRun = null,
  now = new Date(),
} = {}) {
  const read = readMissionState(project, spec);
  const model = parseCadence(spec.cadence || '');
  const base = read.state || inferredBaseline({ project, spec, lastTriage, lastRuns, scheduler, disabled, now });
  const source = read.state ? 'flight-recorder' : 'inferred';
  const lifecycle = {
    ...base,
    source,
    statePath: read.path,
    stateError: read.error,
    stateWarnings: read.warnings || [],
  };

  if (read.error) {
    lifecycle.status = 'warn';
    lifecycle.blockers = compact([
      ...(lifecycle.blockers || []),
      read.error,
    ]);
    lifecycle.currentFocus = lifecycle.currentFocus || 'Repair the Flight Recorder state file.';
    lifecycle.nextBestAction = lifecycle.nextBestAction || `Fix JSON in ${read.path}`;
  }

  if (disabled) {
    lifecycle.status = 'paused';
  } else if (activeRun) {
    lifecycle.status = 'running';
    lifecycle.phase = lifecycle.phase || (lifecycle.goalType === 'ongoing' ? 'monitoring' : 'implementing');
    lifecycle.currentFocus = activeRun.currentTool
      ? `Running ${activeRun.currentTool}`
      : lifecycle.currentFocus || 'Loop is running now.';
  }

  lifecycle.activeRun = activeRun || null;
  lifecycle.stale = isStale(lifecycle, model, now);
  if (lifecycle.stale && ['idle', 'progress', 'healthy'].includes(lifecycle.status)) lifecycle.status = 'stale';

  return pickLifecycle(lifecycle);
}

export function beginMissionRun(project, spec, { now = new Date() } = {}) {
  const read = readMissionState(project, spec);
  const phase = read.state?.phase || (inferGoalType(spec) === 'ongoing' ? 'monitoring' : 'implementing');
  const written = writeMissionState(project, spec, {
    ...(read.state || {}),
    phase,
    status: 'running',
    currentFocus: read.state?.currentFocus || `Running ${spec.name}`,
  }, { now });
  return {
    startedAtMs: now.getTime(),
    stateMtimeMs: written.mtimeMs,
  };
}

export function finishMissionRun(project, spec, run = {}, { startedAtMs = Date.now(), stateMtimeMs = null, now = new Date() } = {}) {
  const read = readMissionState(project, spec);
  if (read.exists && read.mtimeMs && stateMtimeMs && read.mtimeMs > stateMtimeMs + 50) {
    return { skipped: true, reason: 'loop-updated-state', path: read.path };
  }
  const ok = run.status === 'ok';
  const goalType = read.state?.goalType || inferGoalType(spec);
  const nextStatus = ok ? (goalType === 'ongoing' ? 'healthy' : 'progress') : 'action';
  const nextPhase = read.state?.phase === 'complete'
    ? 'complete'
    : ok
      ? (goalType === 'ongoing' ? 'monitoring' : 'verifying')
      : 'blocked';
  const evidence = compact([
    ...(read.state?.lastEvidence || []),
    ok ? 'Run completed successfully.' : `Run ended with ${run.status || 'fail'}.`,
  ]).slice(-8);
  return writeMissionState(project, spec, {
    ...(read.state || inferredBaseline({ project, spec, now })),
    status: nextStatus,
    phase: nextPhase,
    lastEvidence: evidence,
  }, { now });
}

export function inferGoalType(spec) {
  if (GOAL_TYPES.includes(spec.goalType)) return spec.goalType;
  const haystack = `${spec.name || ''}\n${spec.task || ''}\n${spec.mayDo || ''}`.toLowerCase();
  const nameAndTask = `${spec.name || ''}\n${spec.task || ''}`.toLowerCase();
  if (spec.runtime === 'interactive') return 'finite';
  if (/\b(check|watch|monitor|audit|guard|pulse|report|verify|nightly|daily|weekly|health)\b/.test(haystack)) return 'ongoing';
  if (/\b(mirror|convert|ship|implement|finish|complete|migrate|replace|refactor)\b/.test(nameAndTask)) return 'finite';
  if (/\bbuild\b/.test(nameAndTask)) return 'finite';
  return spec.cadence && spec.cadence !== 'manual' ? 'ongoing' : 'finite';
}

function normalizeState(raw, spec) {
  const warnings = [];
  const goalType = enumValue(raw.goalType, GOAL_TYPES, inferGoalType(spec), 'goalType', warnings);
  const phase = enumValue(raw.phase, PHASES, goalType === 'ongoing' ? 'monitoring' : 'planning', 'phase', warnings);
  const status = enumValue(raw.status, STATUSES, phase === 'complete' ? 'complete' : 'idle', 'status', warnings);
  const progress = normalizeProgress(raw.progress);
  return {
    state: {
      version: 1,
      loop: String(raw.loop || spec.name || ''),
      goalType,
      mission: stringValue(raw.mission) || missionFromSpec(spec),
      phase,
      status,
      progress,
      currentFocus: stringValue(raw.currentFocus),
      lastEvidence: stringArray(raw.lastEvidence).slice(-8),
      blockers: stringArray(raw.blockers),
      nextBestAction: stringValue(raw.nextBestAction),
      doneWhen: criteria(raw.doneWhen) || defaultCriteria(spec, goalType),
      updatedAt: stringValue(raw.updatedAt) || null,
    },
    warnings,
  };
}

function inferredBaseline({ project, spec, lastTriage = null, lastRuns = [], scheduler = null, disabled = false, now = new Date() }) {
  const goalType = inferGoalType(spec);
  const triage = lastTriage ? statusFromTriage(lastTriage, goalType) : null;
  const run = lastRuns?.[0] ? statusFromRun(lastRuns[0], goalType) : null;
  const status = disabled
    ? 'paused'
    : triage?.status || run?.status || (scheduler?.loaded ? (goalType === 'ongoing' ? 'healthy' : 'progress') : 'idle');
  const phase = triage?.phase || run?.phase || (goalType === 'ongoing' ? 'monitoring' : 'planning');
  return {
    version: 1,
    loop: spec.name,
    goalType,
    mission: spec.goalLabel || missionFromSpec(spec),
    phase,
    status,
    progress: inferProgress(spec, goalType, status),
    currentFocus: focusFromTriage(lastTriage) || (scheduler?.loaded ? 'Watching on its schedule.' : 'Waiting for a run.'),
    lastEvidence: compact([lastTriage?.body && firstLine(lastTriage.body), runEvidence(lastRuns?.[0])]),
    blockers: ['action', 'blocked'].includes(status) ? compact([firstLine(lastTriage?.body)]) : [],
    nextBestAction: nextActionFromTriage(lastTriage) || (goalType === 'finite' ? 'Run the next implementation pass.' : 'Keep monitoring the next scheduled run.'),
    doneWhen: defaultCriteria(spec, goalType),
    updatedAt: lastTriage?.ts ? triageTsToIso(lastTriage.ts) : lastRuns?.[0]?.ts || null,
    project: project?.id,
  };
}

function statusFromTriage(entry, goalType) {
  if (!entry) return null;
  const verdict = String(entry.verdict || '').toUpperCase();
  if (verdict === 'DONE') return { status: 'complete', phase: 'complete' };
  if (verdict === 'OK') return { status: goalType === 'ongoing' ? 'healthy' : 'progress', phase: goalType === 'ongoing' ? 'monitoring' : 'verifying' };
  if (verdict === 'WARN' || verdict === 'TIMEOUT') return { status: 'warn', phase: goalType === 'ongoing' ? 'monitoring' : 'verifying' };
  if (verdict === 'ACTION') return { status: 'action', phase: 'blocked' };
  if (verdict === 'FAIL') return { status: 'blocked', phase: 'blocked' };
  return null;
}

function statusFromRun(run, goalType) {
  if (!run) return null;
  if (run.status === 'ok') return { status: goalType === 'ongoing' ? 'healthy' : 'progress', phase: goalType === 'ongoing' ? 'monitoring' : 'verifying' };
  if (run.status === 'skipped') return { status: 'idle', phase: goalType === 'ongoing' ? 'monitoring' : 'planning' };
  return { status: 'action', phase: 'blocked' };
}

function isStale(lifecycle, model, now) {
  if (!lifecycle.updatedAt || ['complete', 'paused', 'running', 'action', 'blocked', 'warn'].includes(lifecycle.status)) return false;
  const t = new Date(lifecycle.updatedAt).getTime();
  if (!Number.isFinite(t)) return false;
  const p = periodMs(model);
  const threshold = p ? Math.max(6 * 60 * 60 * 1000, p * 2.5) : 7 * DAY_MS;
  return now.getTime() - t > threshold;
}

function enumValue(value, allowed, fallback, label, warnings) {
  if (allowed.includes(value)) return value;
  if (value != null) warnings.push(`${label} "${value}" is not valid; using "${fallback}".`);
  return fallback;
}

function normalizeProgress(progress) {
  if (!progress || typeof progress !== 'object') return null;
  const current = numberOrNull(progress.current);
  const total = numberOrNull(progress.total);
  const label = stringValue(progress.label);
  if (current == null && total == null && !label) return null;
  return { current, total, label };
}

function inferProgress(spec, goalType, status) {
  if (goalType === 'ongoing') return null;
  if (status === 'complete') return { current: 1, total: 1, label: 'Complete' };
  const total = defaultCriteria(spec, goalType).length || null;
  return total ? { current: null, total, label: 'Progress inferred from spec' } : null;
}

function numberOrNull(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function criteria(value) {
  if (Array.isArray(value)) return compact(value.map((v) => String(v).replace(/^[-*\d.\s]+/, '').trim()));
  if (typeof value === 'string') return splitCriteria(value);
  return null;
}

function defaultCriteria(spec, goalType) {
  if (goalType === 'finite') return splitCriteria(spec.doneWhen) || [];
  return splitCriteria(spec.healthyWhen) || [];
}

function splitCriteria(text) {
  const lines = String(text || '').split('\n').map((line) => line.replace(/^[-*\d.\s]+/, '').trim()).filter(Boolean);
  return lines.length ? lines : null;
}

function missionFromSpec(spec) {
  return stringValue(spec.goalLabel)
    || firstLine(spec.task)
    || humanize(spec.name || 'loop');
}

function focusFromTriage(entry) {
  if (!entry?.body) return '';
  return firstLine(entry.body);
}

function nextActionFromTriage(entry) {
  if (!entry?.body || !['ACTION', 'FAIL', 'WARN', 'TIMEOUT'].includes(String(entry.verdict).toUpperCase())) return '';
  return firstLine(entry.body);
}

function runEvidence(run) {
  if (!run) return '';
  return `${String(run.status || 'run').toUpperCase()} ${run.note || ''}`.trim();
}

function firstLine(text) {
  return String(text || '').split('\n').map((l) => l.replace(/^[-*\d.\s]+/, '').trim()).find(Boolean) || '';
}

function triageTsToIso(ts) {
  const d = new Date(String(ts || '').replace(' ', 'T'));
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function stringValue(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function stringArray(value) {
  return Array.isArray(value) ? compact(value.map((v) => String(v).trim())) : [];
}

function compact(values) {
  return values.filter((v) => typeof v === 'string' && v.trim()).map((v) => v.trim());
}

function humanize(name) {
  return String(name || '').replace(/[-_]+/g, ' ').replace(/\b\w/g, (m) => m.toUpperCase());
}

function pickLifecycle(lifecycle) {
  return {
    goalType: lifecycle.goalType,
    source: lifecycle.source,
    phase: lifecycle.phase,
    status: lifecycle.status,
    mission: lifecycle.mission,
    progress: lifecycle.progress,
    currentFocus: lifecycle.currentFocus,
    lastEvidence: lifecycle.lastEvidence || [],
    blockers: lifecycle.blockers || [],
    nextBestAction: lifecycle.nextBestAction,
    doneWhen: lifecycle.doneWhen || [],
    updatedAt: lifecycle.updatedAt,
    stale: !!lifecycle.stale,
    statePath: lifecycle.statePath,
    stateError: lifecycle.stateError || null,
    stateWarnings: lifecycle.stateWarnings || [],
  };
}
