import { describe, it, expect } from 'vitest';
import { parse } from '../server/lib/spec.js';
import { buildPreflight } from '../server/lib/preflight.js';

const PROJECT = { id: 'example-project', name: 'Example Project', path: '/tmp/example-project' };
const PREVIEW = {
  summary: 'cp plist -> ~/Library/LaunchAgents && launchctl load (com.loop.example-project.daily-guard)',
  detail: '<plist><dict><key>Label</key><string>com.loop.example-project.daily-guard</string></dict></plist>',
};
const NOW = new Date('2026-06-16T12:00:00.000Z');
const SPEC = parse(`# loop: daily-guard
cadence: daily 07:00
runtime: launchd
risk: draft-local
model: haiku
allowed_tools: Read,Grep,Glob,Write,Bash(sqlite3)
timeout_s: 900

TASK: Check memory health and report to TRIAGE.md.
may do: read the memory database; write a TRIAGE.md entry.
never: Never delete the database; never send messages.
`);

function preflight(ledgerEntries = [], spec = SPEC) {
  return buildPreflight(PROJECT, spec, PREVIEW, { ledgerEntries, now: NOW });
}

describe('buildPreflight', () => {
  it('passes when the latest rehearsal is ok', () => {
    const out = preflight([
      { ts: '2026-06-16T11:00:00.000Z', loop: 'daily-guard', project: PROJECT.path, status: 'ok', secs: 18, note: 'orrery run-now', cost_usd: 0.01 },
    ]);

    expect(out.kind).toBe('preflight');
    expect(out.status).toBe('ready');
    expect(out.canLaunch).toBe(true);
    expect(out.nextRun).toBe('2026-06-16T14:00:00.000Z');
    expect(out.latestRehearsal.status).toBe('ok');
    expect(out.allowedReads).toEqual(['read the memory database']);
    expect(out.allowedWrites).toEqual(['write a TRIAGE.md entry.']);
    expect(out.neverList).toEqual(['Never delete the database', 'never send messages.']);
  });

  it('blocks when there is no rehearsal', () => {
    const out = preflight([]);

    expect(out.status).toBe('blocked');
    expect(out.canLaunch).toBe(false);
    expect(out.latestRehearsal).toBeNull();
    expect(out.blockingIssues).toContain('Run a one-time check first.');
  });

  it('blocks when the latest rehearsal failed', () => {
    const out = preflight([
      { ts: '2026-06-16T10:00:00.000Z', loop: 'daily-guard', project: PROJECT.path, status: 'ok' },
      { ts: '2026-06-16T10:00:00.000Z', loop: 'daily-guard', project: PROJECT.path, status: 'ok' },
      { ts: '2026-06-16T11:00:00.000Z', loop: 'daily-guard', project: PROJECT.path, status: 'fail' },
    ]);

    expect(out.status).toBe('blocked');
    expect(out.canLaunch).toBe(false);
    expect(out.latestRehearsal.status).toBe('fail');
    expect(out.blockingIssues).toContain('Latest one-time check ended with fail.');
  });

  it('blocks when the may do section is missing', () => {
    const spec = parse(`# loop: daily-guard
cadence: daily 07:00
runtime: launchd
risk: read-only
model: haiku
allowed_tools: Read
timeout_s: 900

TASK: Check something.
never: Never write files.
`);
    const out = preflight([{ ts: '2026-06-16T11:00:00.000Z', loop: 'daily-guard', project: PROJECT.path, status: 'ok' }], spec);

    expect(out.canLaunch).toBe(false);
    expect(out.blockingIssues).toContain('Loop spec is missing a may do section.');
  });

  it('blocks when the never section is missing', () => {
    const spec = parse(`# loop: daily-guard
cadence: daily 07:00
runtime: launchd
risk: read-only
model: haiku
allowed_tools: Read
timeout_s: 900

TASK: Check something.
may do: read local files.
`);
    const out = preflight([{ ts: '2026-06-16T11:00:00.000Z', loop: 'daily-guard', project: PROJECT.path, status: 'ok' }], spec);

    expect(out.canLaunch).toBe(false);
    expect(out.blockingIssues).toContain('Loop spec is missing a never section.');
  });

  it('carries through launchd preview fields', () => {
    const out = preflight([
      { ts: '2026-06-16T11:00:00.000Z', loop: 'daily-guard', project: PROJECT.path, status: 'ok' },
    ]);

    expect(out.scheduleCommand).toBe(PREVIEW.summary);
    expect(out.detail).toBe(PREVIEW.detail);
  });

  it('does not classify negated may-do fragments as allowed writes', () => {
    const spec = parse(`# loop: daily-guard
cadence: daily 07:00
runtime: launchd
risk: draft-local
model: haiku
allowed_tools: Read,Write
timeout_s: 900

TASK: Check memory health.
may do: Read memory.sqlite (read-only via sqlite3; never write to it); write TRIAGE.md.
never: Never send messages.
`);
    const out = preflight([{ ts: '2026-06-16T11:00:00.000Z', loop: 'daily-guard', project: PROJECT.path, status: 'ok' }], spec);

    expect(out.allowedWrites).toEqual(['write TRIAGE.md.']);
    expect(out.neverList).toContain('never write to it)');
  });
});
