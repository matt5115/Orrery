// ledger.js — read the run ledger (JSONL). v1 reads the whole file (it is small
// and append-only); a future tail-reader can track byte offsets with reset on
// inode/size shrink. Each line: {ts, loop, project, status, rc, secs, note}.

import { readFileSync, existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

export const GLOBAL_LEDGER = join(homedir(), '.claude', 'loops', 'ledger.jsonl');

export function readLedger(path = GLOBAL_LEDGER) {
  if (!existsSync(path)) return [];
  const text = readFileSync(path, 'utf8');
  const out = [];
  for (const line of text.split('\n')) {
    const s = line.trim();
    if (!s) continue;
    try { out.push(JSON.parse(s)); } catch { /* tolerate hand-edited garbage */ }
  }
  return out;
}

export function recentFor(entries, { project, loop, limit = 20 } = {}) {
  return entries
    .filter((e) => (!project || e.project?.endsWith(project) || e.project === project) && (!loop || e.loop === loop))
    .slice(-limit)
    .reverse();
}

// Consecutive successful runs from the most recent backwards (resets on any
// fail/timeout). Feeds Earned Orbit's cleanFlights.
export function cleanFlights(entries, loop) {
  const runs = entries.filter((e) => e.loop === loop && e.status !== 'skipped').reverse();
  let n = 0;
  for (const r of runs) {
    if (r.status === 'ok') n++;
    else break;
  }
  return n;
}

export function costToday(entries, now = new Date()) {
  const day = now.toISOString().slice(0, 10);
  let sum = 0;
  for (const e of entries) {
    if (typeof e.cost_usd === 'number' && e.ts?.slice(0, 10) === day) sum += e.cost_usd;
  }
  return sum;
}
