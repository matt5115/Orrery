import { afterEach, describe, expect, it, vi } from 'vitest';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '../server/app.js';
import { projectId } from '../server/lib/discovery.js';
import * as launchd from '../server/lib/scheduler/launchd.js';

vi.mock('../server/lib/scheduler/launchd.js', () => ({
  labelFor: (project, name) => `com.loop.${project.id}.${name}`,
  previewInstall: vi.fn((project, name) => ({
    summary: `cp plist -> ~/Library/LaunchAgents && launchctl load (com.loop.${project.id}.${name})`,
    detail: '<plist><dict><key>Label</key></dict></plist>',
  })),
  install: vi.fn(() => ({ ok: true, detail: 'installed' })),
  load: vi.fn(() => ({ ok: true, detail: 'loaded' })),
  unload: vi.fn(() => ({ ok: true, detail: 'unloaded' })),
  loadedLabels: vi.fn(() => new Set()),
  schedulerStatus: vi.fn((project, name) => ({
    adapter: 'launchd',
    label: `com.loop.${project.id}.${name}`,
    draftExists: false,
    installed: false,
    loaded: false,
    external: false,
  })),
}));

const TOKEN = '0123456789abcdef';
const SPEC = `# loop: guard
cadence: daily 07:00
runtime: launchd
risk: draft-local
model: haiku
allowed_tools: Read,Grep,Write
timeout_s: 900

TASK: Check local state and report.
may do: read local files; write TRIAGE.md.
never: Never push; never deploy.
`;

let openWatchers = [];

afterEach(async () => {
  globalThis.__orreryLedgerCache = [];
  vi.clearAllMocks();
  await Promise.all(openWatchers.map((watcher) => watcher.close()));
  openWatchers = [];
});

function makeHarness() {
  const dir = mkdtempSync(join(tmpdir(), 'orrery-preflight-'));
  mkdirSync(join(dir, '.claude', 'loops'), { recursive: true });
  writeFileSync(join(dir, '.claude', 'loops', 'guard.md'), SPEC);
  const harness = createApp({ projects: [dir], roots: [], token: TOKEN, port: 4144, allowedHosts: [] });
  openWatchers.push(harness.watcher);
  globalThis.__orreryLedgerCache = [];
  return { ...harness, dir, id: projectId(dir) };
}

async function schedule(app, id, action, confirm) {
  return app.request(`http://127.0.0.1:4144/api/loops/${id}/guard/schedule/${action}`, {
    method: 'POST',
    headers: {
      Host: '127.0.0.1:4144',
      Authorization: `Bearer ${TOKEN}`,
      'Content-Type': 'application/json',
      ...(confirm ? { 'X-Confirm': confirm } : {}),
    },
    body: '{}',
  });
}

describe('schedule preflight flow', () => {
  it('blocks launch without a successful one-time check', async () => {
    const { app, id } = makeHarness();

    const res = await schedule(app, id, 'install');
    const json = await res.json();

    expect(res.status).toBe(409);
    expect(json.confirmToken).toBeNull();
    expect(json.preview.kind).toBe('preflight');
    expect(json.preview.canLaunch).toBe(false);
    expect(json.preview.rehearsalConfirmToken).toMatch(/^c_/);
    expect(json.preview.blockingIssues).toContain('Run a one-time check first.');
    expect(launchd.install).not.toHaveBeenCalled();
    expect(launchd.load).not.toHaveBeenCalled();
  });

  it('authorizes install/load after a passing rehearsal', async () => {
    const { app, id, dir } = makeHarness();
    globalThis.__orreryLedgerCache = [{ ts: '2026-06-16T13:00:00.000Z', loop: 'guard', project: dir, status: 'ok', secs: 18 }];

    const previewRes = await schedule(app, id, 'install');
    const previewJson = await previewRes.json();
    expect(previewRes.status).toBe(409);
    expect(previewJson.confirmToken).toMatch(/^c_/);
    expect(previewJson.preview.kind).toBe('preflight');
    expect(previewJson.preview.canLaunch).toBe(true);

    const launchRes = await schedule(app, id, 'install', previewJson.confirmToken);
    const launchJson = await launchRes.json();

    expect(launchRes.status).toBe(200);
    expect(launchJson.ok).toBe(true);
    expect(launchd.install).toHaveBeenCalledOnce();
    expect(launchd.load).toHaveBeenCalledOnce();
  });

  it('blocks launch when the latest rehearsal failed', async () => {
    const { app, id, dir } = makeHarness();
    globalThis.__orreryLedgerCache = [
      { ts: '2026-06-16T12:00:00.000Z', loop: 'guard', project: dir, status: 'ok' },
      { ts: '2026-06-16T13:00:00.000Z', loop: 'guard', project: dir, status: 'fail' },
    ];

    const res = await schedule(app, id, 'install');
    const json = await res.json();

    expect(res.status).toBe(409);
    expect(json.confirmToken).toBeNull();
    expect(json.preview.canLaunch).toBe(false);
    expect(json.preview.rehearsalConfirmToken).toMatch(/^c_/);
    expect(json.preview.latestRehearsal.status).toBe('fail');
    expect(launchd.install).not.toHaveBeenCalled();
  });

  it('keeps unload on the normal confirmation flow', async () => {
    const { app, id } = makeHarness();

    const res = await schedule(app, id, 'unload');
    const json = await res.json();

    expect(res.status).toBe(409);
    expect(json.confirmToken).toMatch(/^c_/);
    expect(json.preview.kind).toBeUndefined();
    expect(json.preview.summary).toContain('launchctl unload');
  });
});
