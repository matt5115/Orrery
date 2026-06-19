import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { describe, it, expect } from 'vitest';
import { buildLifecycle, inferGoalType, missionStatePath, readMissionState } from '../server/lib/mission-state.js';
import { parse } from '../server/lib/spec.js';

function project() {
  const path = mkdtempSync(join(tmpdir(), 'orrery-mission-'));
  mkdirSync(join(path, '.claude', 'loops'), { recursive: true });
  return { id: 'p', name: 'Project', path };
}

function spec(raw = '') {
  return parse(`# loop: native-ui-parity
cadence: manual
runtime: interactive
risk: draft-local
model: sonnet
allowed_tools: Read,Grep,Glob,Write,Edit
timeout_s: 900
goal_type: finite
goal_label: Make the native app match the production web app

TASK: Mirror the production web app in the native client.
DONE WHEN:
- All target surfaces match the web app
- Build succeeds
may do: edit SwiftUI files
never: never push
${raw}`);
}

describe('Flight Recorder mission state', () => {
  it('reads a valid state file', () => {
    const p = project();
    const s = spec();
    writeFileSync(missionStatePath(p, s.name), JSON.stringify({
      version: 1,
      loop: s.name,
      goalType: 'finite',
      mission: 'Make native match web',
      phase: 'implementing',
      status: 'progress',
      progress: { current: 2, total: 5, label: 'Lists and Cellar' },
      currentFocus: 'Replacing cards',
      lastEvidence: ['xcodebuild succeeded'],
      blockers: [],
      nextBestAction: 'Mirror Places',
      doneWhen: ['Build succeeds'],
      updatedAt: '2026-06-19T04:10:00Z',
    }));
    const read = readMissionState(p, s);
    expect(read.error).toBe(null);
    expect(read.state.status).toBe('progress');
    expect(read.state.progress.current).toBe(2);
  });

  it('recovers from missing state by inferring a finite mission', () => {
    const p = project();
    const s = spec();
    const lifecycle = buildLifecycle({ project: p, spec: s, scheduler: { loaded: false }, now: new Date('2026-06-19T04:10:00Z') });
    expect(lifecycle.source).toBe('inferred');
    expect(lifecycle.goalType).toBe('finite');
    expect(lifecycle.status).toBe('idle');
    expect(lifecycle.doneWhen).toContain('Build succeeds');
  });

  it('surfaces invalid JSON as a warning lifecycle', () => {
    const p = project();
    const s = spec();
    writeFileSync(missionStatePath(p, s.name), '{ nope');
    const lifecycle = buildLifecycle({ project: p, spec: s });
    expect(lifecycle.status).toBe('warn');
    expect(lifecycle.stateError).toMatch(/Invalid Flight Recorder JSON/);
    expect(lifecycle.blockers[0]).toMatch(/Invalid Flight Recorder JSON/);
  });

  it('lets active runs outrank a saved state', () => {
    const p = project();
    const s = spec();
    writeFileSync(missionStatePath(p, s.name), JSON.stringify({
      version: 1,
      loop: s.name,
      goalType: 'finite',
      mission: 'Make native match web',
      phase: 'implementing',
      status: 'progress',
      currentFocus: 'Old focus',
      updatedAt: '2026-06-19T04:10:00Z',
    }));
    const lifecycle = buildLifecycle({
      project: p,
      spec: s,
      activeRun: { runId: 'r_1', currentTool: 'Edit', startedAt: '2026-06-19T04:11:00Z' },
    });
    expect(lifecycle.source).toBe('flight-recorder');
    expect(lifecycle.status).toBe('running');
    expect(lifecycle.currentFocus).toBe('Running Edit');
  });
});

describe('goal type inference', () => {
  it('infers ongoing monitors for pulse/check loops', () => {
    const s = parse(`# loop: nightly-build-pulse
cadence: nightly 02:00
runtime: launchd
risk: read-only
model: haiku
allowed_tools: Read,Grep,Glob
timeout_s: 900

TASK: Check the app build every night and report health.
may do: run the build command
never: never edit
`);
    expect(inferGoalType(s)).toBe('ongoing');
  });
  it('keeps scheduled guards ongoing even when may-do text says matching files', () => {
    const s = parse(`# loop: daily-data-guard
cadence: daily 07:00
runtime: launchd
risk: draft-local
model: haiku
allowed_tools: Read,Grep,Glob
timeout_s: 900

TASK: Check database health and report any issue.
may do: delete files matching memory-YYYY-MM-DD.sqlite from backups.
never: never edit source
`);
    expect(inferGoalType(s)).toBe('ongoing');
  });
});
