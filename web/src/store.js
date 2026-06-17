// store.js — a tiny polling store. Refetches the fleet on a short interval, which
// is dead reliable across networks (SSE proved flaky over the tailnet). "connected"
// just reflects whether the last poll succeeded.

import { useSyncExternalStore, useEffect } from 'react';
import { api } from './api.js';

// NOTE: state must be REPLACED, not mutated. useSyncExternalStore compares
// snapshots by reference (Object.is); mutating in place means React never sees a
// change and never re-renders — the classic "data arrives but UI stays empty" bug.
let state = { loops: [], kpis: null, triage: [], projects: [], connected: false, error: null };
const listeners = new Set();
function emit() { for (const l of listeners) l(); }
function set(patch) { state = { ...state, ...patch }; emit(); }

async function refetch(which = 'all') {
  try {
    if (which === 'all' || which === 'loops' || which === 'ledger' || which === 'killswitch') {
      const [loops, kpis] = await Promise.all([api.loops(), api.kpis()]);
      set({ loops, kpis, connected: true, error: null });
    }
    if (which === 'all' || which === 'triage') set({ triage: await api.triage(), connected: true });
    if (which === 'all') set({ projects: await api.projects() });
  } catch (e) {
    set({ error: e, connected: false });
  }
}

let started = false;
function connect() {
  if (started) return;
  started = true;
  refetch('all');
  setInterval(() => refetch('loops'), 5000);
  setInterval(() => refetch('triage'), 9000);
}

const store = {
  subscribe(fn) { listeners.add(fn); connect(); return () => listeners.delete(fn); },
  getSnapshot() { return state; },
  refetch,
};

export function useStore(selector = (s) => s) {
  const snap = useSyncExternalStore(store.subscribe, store.getSnapshot);
  return selector(snap);
}

export function useRefetchOn(dep) {
  useEffect(() => { store.refetch('all'); }, [dep]);
}

export { store };
