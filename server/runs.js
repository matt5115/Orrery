// runs.js — in-memory registry of live Run Now sessions. Buffers events so a
// client that attaches slightly late still sees the whole run, and supports
// multiple listeners (Run Theater + the Fleet's run-state animation).

import { randomBytes } from 'node:crypto';
import { runLoop } from './lib/runner.js';

export class RunRegistry {
  constructor(onGlobal) {
    this.runs = new Map(); // runId -> { events, done, status, listeners:Set, handle }
    this.onGlobal = onGlobal || (() => {});
  }

  start({ project, spec }) {
    const runId = 'r_' + randomBytes(8).toString('hex');
    const startedAt = new Date().toISOString();
    const rec = {
      runId,
      project: project.id,
      loop: spec.name,
      startedAt,
      events: [],
      done: false,
      status: 'running',
      lastEvent: null,
      currentTool: null,
      listeners: new Set(),
      handle: null,
    };
    this.runs.set(runId, rec);

    const emit = (ev) => {
      const stamped = { ...ev, runId, t: Date.now() };
      rec.events.push(stamped);
      rec.lastEvent = { type: ev.type, subtype: ev.subtype, t: stamped.t, status: ev.status || null };
      if (ev.type === 'tool_start') rec.currentTool = ev.tool || null;
      if (ev.type === 'tool_end') rec.currentTool = null;
      for (const fn of rec.listeners) fn(stamped);
      if (ev.type === 'end' || ev.type === 'error') {
        rec.done = true;
        rec.status = ev.status || (ev.type === 'error' ? 'fail' : rec.status);
        rec.currentTool = null;
        this.onGlobal({ type: 'run-state', project: project.id, loop: spec.name, runId, state: rec.status || 'done' });
      }
    };

    this.onGlobal({ type: 'run-state', project: project.id, loop: spec.name, runId, state: 'running' });
    rec.handle = runLoop({ project, spec, onEvent: emit });
    rec.handle.promise.then((r) => { rec.status = r.status; });
    return runId;
  }

  get(runId) { return this.runs.get(runId); }

  activeFor(project, loop) {
    const projectId = typeof project === 'string' ? project : project?.id;
    for (const rec of this.runs.values()) {
      if (!rec.done && rec.project === projectId && rec.loop === loop) return activeSnapshot(rec);
    }
    return null;
  }

  activeMap() {
    const map = new Map();
    for (const rec of this.runs.values()) {
      if (!rec.done) map.set(`${rec.project}:${rec.loop}`, activeSnapshot(rec));
    }
    return map;
  }

  attach(runId, send) {
    const rec = this.runs.get(runId);
    if (!rec) return false;
    for (const ev of rec.events) send(ev); // replay buffered
    if (!rec.done) rec.listeners.add(send);
    return true;
  }
  detach(runId, send) {
    this.runs.get(runId)?.listeners.delete(send);
  }
  cancel(runId) {
    this.runs.get(runId)?.handle?.cancel();
  }
}

function activeSnapshot(rec) {
  return {
    runId: rec.runId,
    startedAt: rec.startedAt,
    lastEvent: rec.lastEvent,
    currentTool: rec.currentTool,
    status: rec.status || 'running',
  };
}
