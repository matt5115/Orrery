// trust.js — Earned Orbit. A loop is born grounded (read-only) and earns higher
// orbits by proving itself. Pure function over files already parsed: the ledger
// (clean flights) and TRIAGE accept/reject sections (human verdicts). Promotion
// is proposed, never auto-applied, and never exceeds the project's ceiling.

import { RISK_TIERS } from './spec.js';
import { cleanFlights } from './ledger.js';

export const DEFAULT_THRESHOLDS = {
  cleanFlights: 10, // consecutive ok runs
  accepted: 8, // accepted drafts in the window
  maxRejected: 0, // any reject blocks promotion
  minVerifyPassRate: 1.0, // all verifier verdicts PASS (draft tiers only)
};

function tierIndex(risk) {
  const i = RISK_TIERS.indexOf(risk);
  return i === -1 ? 0 : i;
}

// entries: ledger entries (all loops); accepted/rejected: counts for THIS loop
// from the TRIAGE ACCEPTED/REJECTED sections; verify: {pass, total} (optional).
export function computeTrust({
  loop,
  risk = 'read-only',
  ceiling = 'draft-pr',
  ledgerEntries = [],
  accepted = 0,
  rejected = 0,
  verify = null,
  thresholds = DEFAULT_THRESHOLDS,
} = {}) {
  const flights = cleanFlights(ledgerEntries, loop);
  const tier = tierIndex(risk);
  const cap = tierIndex(ceiling);
  const verifyPassRate = verify && verify.total > 0 ? verify.pass / verify.total : 1;

  const atCeiling = tier >= cap;
  const meetsBar =
    flights >= thresholds.cleanFlights &&
    accepted >= thresholds.accepted &&
    rejected <= thresholds.maxRejected &&
    verifyPassRate >= thresholds.minVerifyPassRate;

  const promotable = !atCeiling && meetsBar;
  const nextTier = atCeiling ? null : RISK_TIERS[tier + 1];

  // What still blocks promotion (for the UI "X of Y" progress).
  const remaining = {
    cleanFlights: Math.max(0, thresholds.cleanFlights - flights),
    accepted: Math.max(0, thresholds.accepted - accepted),
    rejectedOverLimit: Math.max(0, rejected - thresholds.maxRejected),
  };

  return {
    tier: risk,
    tierIndex: tier,
    ceiling,
    atCeiling,
    cleanFlights: flights,
    accepted,
    rejected,
    verifyPassRate,
    promotable,
    nextTier,
    remaining,
  };
}

// Reasons a loop should be auto-demoted after a negative signal. The caller
// decides; this just classifies the latest event.
export function shouldDemote({ lastStatus, lastVerify, rejectedJustNow } = {}) {
  if (rejectedJustNow) return { demote: true, reason: 'draft rejected' };
  if (lastStatus === 'fail' || lastStatus === 'timeout') return { demote: true, reason: `run ${lastStatus}` };
  if (lastVerify === 'FAIL') return { demote: true, reason: 'verifier FAIL' };
  return { demote: false };
}
