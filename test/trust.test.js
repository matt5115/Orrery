import { describe, it, expect } from 'vitest';
import { computeTrust } from '../server/lib/trust.js';

function ledger(loop, statuses) {
  return statuses.map((status, i) => ({ ts: `2026-06-${10 + i}T06:00:00Z`, loop, status }));
}

describe('Earned Orbit trust', () => {
  it('a fresh read-only loop is not promotable', () => {
    const t = computeTrust({ loop: 'x', risk: 'read-only', ceiling: 'draft-pr', ledgerEntries: ledger('x', ['ok']), accepted: 0, rejected: 0 });
    expect(t.promotable).toBe(false);
    expect(t.nextTier).toBe('draft-local');
  });

  it('counts consecutive clean flights and resets on failure', () => {
    const entries = ledger('x', ['ok', 'ok', 'fail', 'ok', 'ok']); // newest last
    const t = computeTrust({ loop: 'x', risk: 'read-only', ledgerEntries: entries });
    expect(t.cleanFlights).toBe(2); // only the trailing two
  });

  it('promotes when the bar is cleared', () => {
    const entries = ledger('x', Array(12).fill('ok'));
    const t = computeTrust({ loop: 'x', risk: 'read-only', ceiling: 'draft-pr', ledgerEntries: entries, accepted: 9, rejected: 0 });
    expect(t.cleanFlights).toBeGreaterThanOrEqual(10);
    expect(t.promotable).toBe(true);
  });

  it('a single reject blocks promotion', () => {
    const entries = ledger('x', Array(12).fill('ok'));
    const t = computeTrust({ loop: 'x', risk: 'read-only', ledgerEntries: entries, accepted: 9, rejected: 1 });
    expect(t.promotable).toBe(false);
  });

  it('NEVER reports promotable at the project ceiling', () => {
    const entries = ledger('x', Array(50).fill('ok'));
    const t = computeTrust({ loop: 'x', risk: 'draft-local', ceiling: 'draft-local', ledgerEntries: entries, accepted: 99, rejected: 0 });
    expect(t.atCeiling).toBe(true);
    expect(t.promotable).toBe(false);
    expect(t.nextTier).toBe(null);
  });
});
