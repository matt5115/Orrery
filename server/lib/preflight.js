import { parseCadence, nextRuns } from './cadence.js';

const WRITE_WORDS = /\b(write|append|create|update|modify|delete|purge|backup|copy|move|edit)\b/i;

export function buildPreflight(project, spec, schedulerPreview, { ledgerEntries = globalThis.__orreryLedgerCache || [], now = new Date() } = {}) {
  const latest = latestRehearsal(ledgerEntries, project, spec);
  const mayDoItems = sectionItems(spec.mayDo);
  const mayDo = mayDoItems.filter((item) => !isNegativeCapability(item));
  const never = [...sectionItems(spec.never), ...mayDoItems.filter(isNegativeCapability)];
  const allowedWrites = mayDo.filter((item) => WRITE_WORDS.test(item));
  const allowedReads = mayDo.filter((item) => !WRITE_WORDS.test(item));
  const cadence = parseCadence(spec.cadence || '');
  const nextRun = nextRuns(cadence, 1, now)[0]?.toISOString() || null;
  const blockingIssues = [];

  if (!latest) blockingIssues.push('Run a one-time check first.');
  else if (latest.status !== 'ok') blockingIssues.push(`Latest one-time check ended with ${latest.status}.`);
  if (!mayDo.length) blockingIssues.push('Loop spec is missing a may do section.');
  if (!never.length) blockingIssues.push('Loop spec is missing a never section.');

  const canLaunch = blockingIssues.length === 0;
  return {
    kind: 'preflight',
    summary: canLaunch ? `Ready to launch "${spec.name}"` : `"${spec.name}" is not ready to launch`,
    status: canLaunch ? 'ready' : 'blocked',
    canLaunch,
    loop: spec.name,
    project: project.id,
    projectName: project.name,
    cadence: spec.cadence,
    nextRun,
    runtime: spec.runtime,
    agent: 'claude-code',
    model: spec.model,
    risk: spec.risk,
    allowedReads,
    allowedWrites,
    neverList: never,
    latestRehearsal: latest ? {
      status: latest.status,
      ts: latest.ts,
      secs: latest.secs,
      note: latest.note,
      costUsd: latest.cost_usd,
      session: latest.session,
    } : null,
    scheduleCommand: schedulerPreview?.summary || '',
    detail: schedulerPreview?.detail || '',
    blockingIssues,
  };
}

function latestRehearsal(entries, project, spec) {
  const matches = entries.filter((entry) => {
    if (entry.loop !== spec.name) return false;
    if (!entry.project) return true;
    return entry.project === project.id || entry.project === project.path || entry.project.endsWith(project.path);
  });
  return matches.at(-1) || null;
}

function sectionItems(text = '') {
  return String(text || '')
    .split(/\n|;/)
    .map((line) => line.trim().replace(/^[-*]\s+/, '').replace(/^\d+\.\s+/, ''))
    .filter(Boolean);
}

function isNegativeCapability(item) {
  return /^(never|do not|don't|no)\b/i.test(item.trim());
}
