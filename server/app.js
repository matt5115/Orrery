// app.js — assemble the Hono app: security middleware, read APIs, mutating
// (confirm-gated) APIs, the global file-watch SSE bus, and live Run SSE. Static
// frontend is served by bin/orrery.js after build.

import { Hono } from 'hono';
import { streamSSE } from 'hono/streaming';
import { readFileSync, writeFileSync, existsSync, renameSync, mkdirSync, unlinkSync, readdirSync, realpathSync } from 'node:fs';
import { join, dirname, relative, isAbsolute } from 'node:path';
import { homedir } from 'node:os';

import { hostOriginGuard, authGuard, jsonOnlyGuard, gate, issueConfirm, securityHeaders } from './middleware.js';
import { discover } from './lib/discovery.js';
import { buildFleet } from './lib/fleet.js';
import { parse as parseSpec, changeRisk, serialize } from './lib/spec.js';
import { parseTriage, moveEntry, withSuperseded } from './lib/triage.js';
import { readLedger, costToday, recentFor } from './lib/ledger.js';
import { parseCadence, nextRuns as cadenceNextRuns } from './lib/cadence.js';
import * as launchd from './lib/scheduler/launchd.js';
import { buildPreflight } from './lib/preflight.js';
import { RunRegistry } from './runs.js';
import { JobRegistry } from './jobs.js';
import { runUnderstand, runPropose, saveAnswers, readArtifacts } from './lib/understand.js';
import { saveConfig } from './config.js';
import { expandHome, projectId as makeProjectId } from './lib/discovery.js';
import { statSync } from 'node:fs';

const KILL_SWITCH = join(homedir(), '.claude', 'loops', 'DISABLED');

function isInside(parent, child) {
  const rel = relative(parent, child);
  return rel === '' || (!!rel && !rel.startsWith('..') && !isAbsolute(rel));
}

function browseRoots(config, home) {
  const roots = [];
  const candidates = [
    ...(config.roots || []),
    join(home, 'Documents', 'Code'),
    join(home, 'Documents'),
    home,
  ];
  for (const candidate of candidates) {
    try {
      const real = realpathSync(expandHome(String(candidate)));
      if (isInside(home, real) && !roots.includes(real)) roots.push(real);
    } catch { /* missing or unreadable root */ }
  }
  return roots.length ? roots : [home];
}

function resolveBrowseDir(input, roots, home) {
  let dir = input ? expandHome(input) : roots[0];
  try {
    if (!dir || !existsSync(dir)) dir = roots[0] || home;
    dir = realpathSync(dir);
    if (!isInside(home, dir)) return home;
    return dir;
  } catch {
    return roots[0] || home;
  }
}

export function createApp(config) {
  const app = new Hono();

  // --- mutable server state -------------------------------------------------
  let projects = discover(config);
  const projectById = () => Object.fromEntries(projects.map((p) => [p.id, p]));
  function refreshLedger() { globalThis.__orreryLedgerCache = readLedger(); }
  refreshLedger();

  function rediscover() { projects = discover(config); }

  // --- global file-watch SSE bus -------------------------------------------
  const busListeners = new Set();
  function broadcast(msg) { for (const fn of busListeners) fn(msg); }
  const runs = new RunRegistry((msg) => {
    if (msg?.type === 'run-state' && msg.state && msg.state !== 'running') refreshLedger();
    broadcast(msg);
  });
  const jobs = new JobRegistry();

  // The UI polls the read endpoints, and mutating routes broadcast their own
  // changes. Avoid starting a filesystem watcher before HTTP binds: on macOS
  // LaunchDaemons, file-watch setup can block on project directories and make the
  // site look down even though the process is alive.
  const watcher = { close: async () => {} };

  // --- middleware -----------------------------------------------------------
  app.use('*', securityHeaders());
  app.use('/api/*', hostOriginGuard(config.port, config.allowedHosts || []));
  app.use('/api/*', authGuard(config.token));
  app.use('/api/*', jsonOnlyGuard());

  const ok = (c, data) => c.json(data);
  function findProject(id) { return projectById()[id]; }
  function loadSpec(project, name) {
    const path = join(project.path, '.claude', 'loops', `${name}.md`);
    if (!existsSync(path)) return null;
    const spec = parseSpec(readFileSync(path, 'utf8'));
    if (!spec.name) spec.name = name;
    return { spec, path };
  }
  function runPreview(project, spec) {
    return {
      summary: `Run "${spec.name}" now (${spec.risk})`,
      detail: `claude -p "/loop-run ${spec.name}" in ${project.path}\nLOOP_RUN=1, risk=${spec.risk}`,
    };
  }

  // --- meta -----------------------------------------------------------------
  app.get('/api/health', (c) => ok(c, { ok: true, version: '0.1.0', pid: process.pid, projects: projects.length }));

  app.get('/api/events', (c) => streamSSE(c, async (stream) => {
    const send = (msg) => stream.writeSSE({ data: JSON.stringify(msg) });
    busListeners.add(send);
    await send({ type: 'hello' });
    let alive = true;
    stream.onAbort(() => { alive = false; busListeners.delete(send); });
    while (alive) { await stream.sleep(15000); await stream.writeSSE({ data: JSON.stringify({ type: 'ping' }) }); }
  }));

  // --- projects & fleet -----------------------------------------------------
  app.get('/api/projects', (c) => ok(c, projects.map((p) => ({
    id: p.id, path: p.path, name: p.name, loopCount: p.loopCount, riskCeiling: p.riskCeiling, hasTriage: p.hasTriage, lastActivityTs: p.lastActivityTs,
  }))));

  app.post('/api/projects/rescan', (c) => { rediscover(); return ok(c, { ok: true, projects: projects.length }); });

  // Add any folder as a project (the "Understand a project" entry point). Creates
  // an empty .claude/loops so discovery includes it even before it has loops.
  app.post('/api/projects/add', async (c) => {
    const body = await c.req.json().catch(() => ({}));
    const abs = expandHome(String(body.path || '').trim());
    if (!abs || !existsSync(abs)) return c.json({ error: 'path not found on this machine', code: 'no-path' }, 400);
    try { if (!statSync(abs).isDirectory()) return c.json({ error: 'not a directory' }, 400); } catch { return c.json({ error: 'cannot stat path' }, 400); }
    mkdirSync(join(abs, '.claude', 'loops'), { recursive: true });
    if (!(config.projects || []).includes(abs)) { config.projects = [...(config.projects || []), abs]; saveConfig(config); }
    rediscover();
    broadcast({ type: 'loops' });
    return ok(c, { id: makeProjectId(abs), path: abs });
  });

  // Browse folders on THIS machine (marcus) for the picker. Lists directory
  // names only, rooted at the home tree, so the UI can click through to a project.
  app.get('/api/fs/list', (c) => {
    const home = realpathSync(homedir());
    const roots = browseRoots(config, home);
    const dir = resolveBrowseDir(c.req.query('path'), roots, home);
    let entries = [];
    let error = null;
    try {
      entries = readdirSync(dir, { withFileTypes: true })
        .filter((e) => e.isDirectory() && !e.name.startsWith('.') && e.name !== 'node_modules')
        .map((e) => {
          const full = join(dir, e.name);
          let isProject = false;
          try {
            isProject = existsSync(join(full, '.claude')) || existsSync(join(full, 'package.json')) || existsSync(join(full, '.git'));
          } catch { /* unreadable child */ }
          return { name: e.name, path: full, isProject };
        })
        .sort((a, b) => (b.isProject - a.isProject) || a.name.localeCompare(b.name));
    } catch (e) { error = e?.code || 'unreadable'; }
    return ok(c, { path: dir, parent: dir === home ? null : dirname(dir), home, roots, entries, error });
  });

  // --- jobs (Understand / Propose progress) ---------------------------------
  // Plain-GET poll (reliable). The SSE variant stays as an optional fast path.
  app.get('/api/jobs/:jobId', (c) => {
    const s = jobs.status(c.req.param('jobId'));
    return s ? ok(c, s) : c.json({ error: 'unknown job' }, 404);
  });
  app.post('/api/jobs/:jobId/cancel', (c) => ok(c, { ok: jobs.cancel(c.req.param('jobId')) }));

  app.get('/api/jobs/:jobId/events', (c) => streamSSE(c, async (stream) => {
    const jobId = c.req.param('jobId');
    const send = (ev) => stream.writeSSE({ data: JSON.stringify(ev), event: ev.type });
    if (!jobs.attach(jobId, send)) { await send({ type: 'error', message: 'unknown job' }); return; }
    let alive = true;
    stream.onAbort(() => { alive = false; jobs.detach(jobId, send); });
    while (alive && !jobs.get(jobId)?.done) await stream.sleep(400);
    await stream.sleep(200);
  }));

  // --- Understand flow ------------------------------------------------------
  app.post('/api/understand/:id/start', (c) => {
    const p = findProject(c.req.param('id'));
    if (!p) return c.json({ error: 'no project' }, 404);
    const jobId = jobs.start('understand', { project: p.id }, (emit, signal) => runUnderstand(p, emit, signal));
    return ok(c, { jobId });
  });

  app.get('/api/understand/:id', (c) => {
    const p = findProject(c.req.param('id'));
    if (!p) return c.json({ error: 'no project' }, 404);
    return ok(c, { project: p.id, name: p.name, path: p.path, riskCeiling: p.riskCeiling, ...readArtifacts(p) });
  });

  app.post('/api/understand/:id/answers', async (c) => {
    const p = findProject(c.req.param('id'));
    if (!p) return c.json({ error: 'no project' }, 404);
    const body = await c.req.json().catch(() => ({}));
    saveAnswers(p, { answers: body.answers, briefOverride: body.brief });
    return ok(c, { ok: true });
  });

  app.post('/api/understand/:id/propose', (c) => {
    const p = findProject(c.req.param('id'));
    if (!p) return c.json({ error: 'no project' }, 404);
    const jobId = jobs.start('propose', { project: p.id }, (emit, signal) => runPropose(p, emit, signal));
    return ok(c, { jobId });
  });

  // Create a loop spec from a proposal (the Build step). Confirm-gated.
  app.post('/api/loops/:id/create', async (c) => {
    const p = findProject(c.req.param('id'));
    if (!p) return c.json({ error: 'no project' }, 404);
    const body = await c.req.json().catch(() => ({}));
    const name = String(body.name || '').trim();
    const markdown = String(body.markdown || '');
    if (!/^[a-z0-9][a-z0-9-]*$/.test(name)) return c.json({ error: 'bad loop name' }, 400);
    if (!markdown.includes('TASK:')) return c.json({ error: 'spec missing TASK' }, 400);
    const dest = join(p.path, '.claude', 'loops', `${name}.md`);
    if (existsSync(dest)) return c.json({ error: 'a loop with that name already exists', code: 'exists' }, 409);
    const blocked = gate(c, `create:${p.id}:${name}`, { summary: `Create loop "${name}" in ${p.name}`, detail: markdown });
    if (blocked) return blocked;
    mkdirSync(join(p.path, '.claude', 'loops'), { recursive: true });
    writeFileSync(dest, markdown.endsWith('\n') ? markdown : markdown + '\n');
    rediscover();
    broadcast({ type: 'loops', project: p.id });
    return ok(c, { ok: true, project: p.id, name });
  });

  app.get('/api/loops', (c) => {
    launchd.loadedLabels(); // warm cache once
    return ok(c, buildFleet(projects, { activeRuns: runs.activeMap() }));
  });

  app.get('/api/loops/:id/:name', (c) => {
    const p = findProject(c.req.param('id'));
    if (!p) return c.json({ error: 'no project' }, 404);
    const loaded = loadSpec(p, c.req.param('name'));
    if (!loaded) return c.json({ error: 'no loop' }, 404);
    const fleet = buildFleet([{ ...p, specs: [{ name: loaded.spec.name, path: loaded.path }] }], { activeRuns: runs.activeMap() });
    return ok(c, { ...fleet[0], raw: readFileSync(loaded.path, 'utf8') });
  });

  // --- KPIs -----------------------------------------------------------------
  app.get('/api/kpis', (c) => {
    const fleet = buildFleet(projects, { activeRuns: runs.activeMap() });
    const ledger = globalThis.__orreryLedgerCache || [];
    const today = new Date().toISOString().slice(0, 10);
    const triageActions = projects.reduce((n, p) => {
      const raw = existsSync(join(p.path, 'TRIAGE.md')) ? readFileSync(join(p.path, 'TRIAGE.md'), 'utf8') : '';
      return n + withSuperseded(parseTriage(raw, p.id).entries).filter((e) => e.section === 'active' && e.verdict === 'ACTION' && !e.superseded).length;
    }, 0);
    return ok(c, {
      loopsLive: fleet.filter((l) => !l.disabled && l.scheduler?.loaded).length,
      loopsTotal: fleet.length,
      runsToday: ledger.filter((e) => e.ts?.slice(0, 10) === today).length,
      costToday: costToday(ledger),
      actionsWaiting: triageActions,
      killSwitch: existsSync(KILL_SWITCH),
    });
  });

  // --- triage ---------------------------------------------------------------
  app.get('/api/triage', (c) => {
    const all = [];
    for (const p of projects) {
      const raw = existsSync(join(p.path, 'TRIAGE.md')) ? readFileSync(join(p.path, 'TRIAGE.md'), 'utf8') : '';
      all.push(...withSuperseded(parseTriage(raw, p.id).entries).map((e) => ({ ...e, projectName: p.name, _block: undefined })));
    }
    all.sort((a, b) => (b.ts > a.ts ? 1 : -1));
    return ok(c, all);
  });

  // accept / reject — optimistic, NOT confirm-gated; content-hash guards the file.
  for (const verdict of ['accept', 'reject']) {
    app.post(`/api/triage/:id/${verdict}`, async (c) => {
      const id = c.req.param('id');
      const project = (await c.req.json().catch(() => ({}))).project;
      const p = findProject(project);
      if (!p) return c.json({ error: 'no project' }, 404);
      const triPath = join(p.path, 'TRIAGE.md');
      if (!existsSync(triPath)) return c.json({ error: 'no triage' }, 404);
      const raw = readFileSync(triPath, 'utf8');
      const r = moveEntry(raw, p.id, id, verdict === 'accept' ? 'accepted' : 'rejected');
      if (!r.ok) return c.json({ error: 'entry changed on disk', code: 'stale' }, 409);
      writeFileSync(triPath, r.raw);
      return ok(c, { ok: true });
    });
  }

  // --- runs (history + Run Now) --------------------------------------------
  app.get('/api/runs', (c) => {
    const ledger = globalThis.__orreryLedgerCache || [];
    return ok(c, recentFor(ledger, { project: c.req.query('project'), loop: c.req.query('loop'), limit: 50 }));
  });

  app.post('/api/loops/:id/:name/run', async (c) => {
    const p = findProject(c.req.param('id'));
    if (!p) return c.json({ error: 'no project' }, 404);
    const loaded = loadSpec(p, c.req.param('name'));
    if (!loaded) return c.json({ error: 'no loop' }, 404);
    const blocked = gate(c, `run:${p.id}:${loaded.spec.name}`, runPreview(p, loaded.spec));
    if (blocked) return blocked;
    const runId = runs.start({ project: p, spec: loaded.spec });
    return ok(c, { runId });
  });

  app.get('/api/runs/:runId/events', (c) => streamSSE(c, async (stream) => {
    const runId = c.req.param('runId');
    const send = (ev) => stream.writeSSE({ data: JSON.stringify(ev), event: ev.type });
    const attached = runs.attach(runId, send);
    if (!attached) { await send({ type: 'error', message: 'unknown run' }); return; }
    let alive = true;
    stream.onAbort(() => { alive = false; runs.detach(runId, send); });
    while (alive && !runs.get(runId)?.done) await stream.sleep(500);
    await stream.sleep(200);
  }));

  // Polling snapshot of a run (reliable where SSE is not, e.g. over Tailscale).
  app.get('/api/runs/:runId/status', (c) => {
    const rec = runs.get(c.req.param('runId'));
    if (!rec) return c.json({ error: 'unknown run' }, 404);
    return ok(c, { done: rec.done, status: rec.status, events: rec.events });
  });

  app.post('/api/runs/:runId/cancel', (c) => { runs.cancel(c.req.param('runId')); return ok(c, { ok: true }); });

  // --- scheduler (confirm-gated) -------------------------------------------
  app.post('/api/loops/:id/:name/schedule/:action', (c) => {
    const p = findProject(c.req.param('id'));
    const name = c.req.param('name');
    const action = c.req.param('action'); // install | load | unload
    if (!p) return c.json({ error: 'no project' }, 404);
    const loaded = loadSpec(p, name);
    if (!loaded) return c.json({ error: 'no loop' }, 404);
    if (loaded.spec.runtime !== 'launchd') return c.json({ error: 'not a launchd loop', code: 'external-runtime' }, 400);
    const model = parseCadence(loaded.spec.cadence);
    const schedulerPreview = action === 'install' || action === 'load'
      ? launchd.previewInstall(p, name, model)
      : { summary: `launchctl unload (${launchd.labelFor(p, name)})`, detail: `launchctl unload ~/Library/LaunchAgents/${launchd.labelFor(p, name)}.plist` };
    const preview = action === 'install' || action === 'load'
      ? buildPreflight(p, loaded.spec, schedulerPreview)
      : schedulerPreview;
    if ((action === 'install' || action === 'load') && !preview.canLaunch) {
      preview.rehearsalConfirmToken = issueConfirm(`run:${p.id}:${loaded.spec.name}`, runPreview(p, loaded.spec)).confirmToken;
      return c.json({ needsConfirm: true, confirmToken: null, preview }, 409);
    }
    const blocked = gate(c, `sched:${action}:${p.id}:${name}`, preview);
    if (blocked) return blocked;
    let res;
    if (action === 'install') { launchd.install(p, name, model); res = launchd.load(p, name); }
    else if (action === 'load') res = launchd.load(p, name);
    else if (action === 'unload') res = launchd.unload(p, name);
    else return c.json({ error: 'bad action' }, 400);
    broadcast({ type: 'loops', project: p.id });
    return ok(c, { ok: res.ok, detail: res.detail });
  });

  // --- loop enable/disable marker (optimistic, safe; distinct path so it can't
  //     collide with /run, /schedule, /trust in the router) -------------------
  app.post('/api/loops/:id/:name/set-disabled', async (c) => {
    const p = findProject(c.req.param('id'));
    if (!p) return c.json({ error: 'no project' }, 404);
    const disabled = (await c.req.json().catch(() => ({}))).disabled;
    const marker = join(p.path, '.claude', 'loops', `${c.req.param('name')}.disabled`);
    if (disabled) writeFileSync(marker, 'disabled by orrery\n');
    else if (existsSync(marker)) unlinkSync(marker);
    broadcast({ type: 'loops', project: p.id });
    return ok(c, { ok: true, disabled: !!disabled });
  });

  // --- Earned Orbit: trust promote/demote (confirm-gated, ceiling-capped) ---
  app.post('/api/loops/:id/:name/trust/:dir', (c) => {
    const dir = c.req.param('dir'); // promote | demote
    const p = findProject(c.req.param('id'));
    const name = c.req.param('name');
    if (!p) return c.json({ error: 'no project' }, 404);
    const loaded = loadSpec(p, name);
    if (!loaded) return c.json({ error: 'no loop' }, 404);
    const { spec: edited, from, to, changed } = changeRisk(loaded.spec, dir, p.riskCeiling);
    if (!changed) return c.json({ error: `cannot ${dir} past ${dir === 'promote' ? p.riskCeiling : 'read-only'}`, code: 'at-bound' }, 400);
    const blocked = gate(c, `trust:${dir}:${p.id}:${name}`, {
      summary: `${dir === 'promote' ? 'Clear for a higher orbit' : 'Pull back'}: risk ${from} -> ${to}`,
      detail: `One-line spec edit in ${name}.md:\n- risk: ${from}\n+ risk: ${to}`,
    });
    if (blocked) return blocked;
    writeFileSync(loaded.path, serialize(edited));
    broadcast({ type: 'loops', project: p.id });
    return ok(c, { ok: true, from, to });
  });

  // --- kill switch ----------------------------------------------------------
  app.post('/api/killswitch', async (c) => {
    const on = (await c.req.json().catch(() => ({}))).on;
    const blocked = gate(c, `kill:${on}`, { summary: on ? 'Pause ALL loops (kill switch ON)' : 'Resume loops (kill switch OFF)', detail: on ? `touch ${KILL_SWITCH}` : `rm ${KILL_SWITCH}` });
    if (blocked) return blocked;
    if (on) { mkdirSync(join(homedir(), '.claude', 'loops'), { recursive: true }); writeFileSync(KILL_SWITCH, 'paused by orrery\n'); }
    else if (existsSync(KILL_SWITCH)) unlinkSync(KILL_SWITCH);
    broadcast({ type: 'killswitch' });
    return ok(c, { ok: true, killSwitch: on });
  });

  // --- cadence preview (wizard) --------------------------------------------
  app.post('/api/cadence/preview', async (c) => {
    const { cadence } = await c.req.json().catch(() => ({}));
    const model = parseCadence(cadence || '');
    return ok(c, { kind: model.kind, nextRuns: cadenceNextRuns(model, 3).map((d) => d.toISOString()) });
  });

  // --- setup status ---------------------------------------------------------
  app.get('/api/setup/status', (c) => {
    const kernel = ['hooks/loop-guard.sh', 'rules/loop-contract.md', 'skills/loop-run/SKILL.md', 'loops/bin/run-loop.sh'];
    const claudeDir = join(homedir(), '.claude');
    return ok(c, {
      kernelInstalled: kernel.every((f) => existsSync(join(claudeDir, f))),
      killSwitch: existsSync(KILL_SWITCH),
      projects: projects.length,
    });
  });

  return { app, watcher, runs };
}
