// jobs.js — a tiny generic background-job registry with buffered events, so the
// Understand flow (and proposer) can stream coarse progress over SSE and a client
// that attaches a moment late still sees the whole run. Mirrors runs.js.

import { randomBytes } from 'node:crypto';

export class JobRegistry {
  constructor() { this.jobs = new Map(); }

  // fn receives (emit, signal); its returned promise ends the job. The signal
  // aborts on cancel so in-flight child processes get killed.
  start(kind, meta, fn) {
    const jobId = 'j_' + randomBytes(8).toString('hex');
    const controller = new AbortController();
    const rec = { jobId, kind, meta, events: [], done: false, error: null, aborted: false, listeners: new Set(), controller };
    this.jobs.set(jobId, rec);
    const emit = (ev) => {
      const stamped = { ...ev, t: Date.now() };
      rec.events.push(stamped);
      for (const fn2 of rec.listeners) fn2(stamped);
    };
    Promise.resolve()
      .then(() => fn(emit, controller.signal))
      .then(() => emit({ type: 'done' }))
      .catch((e) => { rec.error = e?.message || String(e); emit({ type: 'error', message: rec.error }); })
      .finally(() => { rec.done = true; });
    return jobId;
  }

  get(jobId) { return this.jobs.get(jobId); }

  // Plain-GET snapshot for polling (reliable where SSE isn't).
  status(jobId) {
    const r = this.jobs.get(jobId);
    if (!r) return null;
    return { jobId, kind: r.kind, done: r.done, aborted: r.aborted, error: r.error, events: r.events };
  }

  cancel(jobId) {
    const r = this.jobs.get(jobId);
    if (!r) return false;
    r.aborted = true;
    try { r.controller.abort(); } catch { /* ignore */ }
    return true;
  }

  attach(jobId, send) {
    const rec = this.jobs.get(jobId);
    if (!rec) return false;
    for (const ev of rec.events) send(ev);
    if (!rec.done) rec.listeners.add(send);
    return true;
  }
  detach(jobId, send) { this.jobs.get(jobId)?.listeners.delete(send); }
}
