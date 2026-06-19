import { describe, it, expect } from 'vitest';
import { parse, serialize, changeRisk, withField, render } from '../server/lib/spec.js';

const SAMPLE = `# loop: auditor-gate
cadence: weekdays 06:00
runtime: launchd
risk: read-only
model: haiku
allowed_tools: Read,Grep,Glob,Bash(npx tsx scripts/options-test-auditor.ts)
timeout_s: 900
goal_type: ongoing
goal_label: Keep the auditor healthy

TASK: Run both options-engine test suites and report to TRIAGE.md.
HEALTHY WHEN:
- both suites pass
PROGRESS SIGNALS:
- test count
may do: run the two test commands; write TRIAGE.md entry.
never: Never push, never commit, never deploy without Matthew saying so.
`;

describe('spec parse', () => {
  it('extracts name and all header fields', () => {
    const s = parse(SAMPLE);
    expect(s.name).toBe('auditor-gate');
    expect(s.cadence).toBe('weekdays 06:00');
    expect(s.runtime).toBe('launchd');
    expect(s.risk).toBe('read-only');
    expect(s.model).toBe('haiku');
    expect(s.timeoutS).toBe(900);
    expect(s.goalType).toBe('ongoing');
    expect(s.goalLabel).toBe('Keep the auditor healthy');
    expect(s.allowedTools).toContain('Read');
    expect(s.allowedTools).toContain('Bash(npx tsx scripts/options-test-auditor.ts)');
  });
  it('extracts body sections', () => {
    const s = parse(SAMPLE);
    expect(s.task).toMatch(/Run both options-engine/);
    expect(s.healthyWhen).toMatch(/both suites pass/);
    expect(s.progressSignals).toMatch(/test count/);
    expect(s.never).toMatch(/Never push, never commit/);
  });
});

describe('round-trip safety', () => {
  it('serialize(parse(raw)) === raw when unmodified', () => {
    expect(serialize(parse(SAMPLE))).toBe(SAMPLE);
  });
  it('preserves unknown lines and comments', () => {
    const weird = `# loop: x\ncadence: nightly 02:00\n# a stray comment\nrisk: read-only\nruntime: launchd\nmodel: sonnet\nallowed_tools: Read\ntimeout_s: 600\n\nTASK: do a thing.\n`;
    expect(serialize(parse(weird))).toBe(weird);
  });
});

describe('surgical risk edits', () => {
  it('changes only the risk line on promote', () => {
    const s = parse(SAMPLE);
    const { spec, from, to, changed } = changeRisk(s, 'promote', 'draft-pr');
    expect(from).toBe('read-only');
    expect(to).toBe('draft-local');
    expect(changed).toBe(true);
    const out = serialize(spec);
    expect(out).toContain('risk: draft-local');
    expect(out).not.toContain('risk: read-only');
    // every other line identical
    const a = SAMPLE.split('\n');
    const b = out.split('\n');
    const diffs = a.filter((line, i) => line !== b[i]);
    expect(diffs).toEqual(['risk: read-only']);
  });
  it('never promotes past the ceiling', () => {
    let s = parse(SAMPLE);
    s = changeRisk(s, 'promote', 'draft-local').spec; // -> draft-local
    const r = changeRisk(parse(serialize(s)), 'promote', 'draft-local'); // ceiling
    expect(r.changed).toBe(false);
    expect(r.to).toBe('draft-local');
  });
});

describe('render new spec', () => {
  it('produces a parseable canonical spec', () => {
    const raw = render({ name: 'demo', cadence: 'nightly 02:00', allowedTools: ['Read', 'Grep'], task: 't', mayDo: 'm', never: 'n' });
    const s = parse(raw);
    expect(s.name).toBe('demo');
    expect(s.risk).toBe('read-only'); // born grounded
    expect(s.allowedTools).toEqual(['Read', 'Grep']);
  });
});
