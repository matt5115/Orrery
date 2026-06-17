import { describe, it, expect } from 'vitest';
import { parseTriage, moveEntry, entryId } from '../server/lib/triage.js';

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
