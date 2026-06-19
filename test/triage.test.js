import { describe, it, expect } from 'vitest';
import { parseTriage, moveEntry, withSuperseded } from '../server/lib/triage.js';

const SAMPLE = `# TRIAGE

Loop output inbox. Newest at top.

## 2026-06-11 06:30 — auditor-gate — OK
- 32 auditor tests pass
- 14 BS tests pass

## 2026-06-10 07:00 — etl-verify — ACTION
- mirror 2 days behind; SFTP auth failure

## REJECTED

## ACCEPTED
`;

describe('parseTriage', () => {
  it('parses active entries with verdicts', () => {
    const { entries } = parseTriage(SAMPLE, 'me');
    const active = entries.filter((e) => e.section === 'active');
    expect(active).toHaveLength(2);
    expect(active[0].loop).toBe('auditor-gate');
    expect(active[0].verdict).toBe('OK');
    expect(active[1].verdict).toBe('ACTION');
  });
  it('parses DONE entries', () => {
    const raw = `# TRIAGE

## 2026-06-12 09:00 — native-ui-parity — DONE
- shipped build 28
`;
    const { entries } = parseTriage(raw, 'me');
    expect(entries[0].verdict).toBe('DONE');
  });
  it('marks older ACTION entries superseded by newer OK or DONE', () => {
    const raw = `# TRIAGE

## 2026-06-12 09:00 — native-ui-parity — DONE
- complete

## 2026-06-11 09:00 — native-ui-parity — ACTION
- old blocker
`;
    const { entries } = parseTriage(raw, 'me');
    const marked = withSuperseded(entries);
    expect(marked.find((e) => e.verdict === 'ACTION').superseded).toBe(true);
  });
});

describe('moveEntry (accept/reject surgery)', () => {
  it('moves an entry under REJECTED and preserves its block', () => {
    const { entries } = parseTriage(SAMPLE, 'me');
    const target = entries.find((e) => e.loop === 'etl-verify');
    const r = moveEntry(SAMPLE, 'me', target.id, 'rejected');
    expect(r.ok).toBe(true);
    const after = parseTriage(r.raw, 'me');
    const moved = after.entries.find((e) => e.loop === 'etl-verify');
    expect(moved.section).toBe('rejected');
    expect(moved.body).toMatch(/SFTP auth failure/);
    // auditor-gate stays active
    expect(after.entries.find((e) => e.loop === 'auditor-gate').section).toBe('active');
  });
  it('moves an entry under ACCEPTED', () => {
    const { entries } = parseTriage(SAMPLE, 'me');
    const target = entries.find((e) => e.loop === 'auditor-gate');
    const r = moveEntry(SAMPLE, 'me', target.id, 'accepted');
    const after = parseTriage(r.raw, 'me');
    expect(after.entries.find((e) => e.loop === 'auditor-gate').section).toBe('accepted');
  });
  it('returns not-found when the id does not match (file changed underneath)', () => {
    const r = moveEntry(SAMPLE, 'me', 'deadbeefdeadbeef', 'rejected');
    expect(r.ok).toBe(false);
    expect(r.reason).toBe('entry-not-found');
  });
});
