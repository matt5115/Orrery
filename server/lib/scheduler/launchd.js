// scheduler/launchd.js — the macOS scheduler adapter. Generates plists from a
// cadence model, installs/loads/unloads them, and reports status. This is the
// only file that shells out to launchctl; a cron/systemd adapter would implement
// the same interface (status/generate/install/load/unload).

import { existsSync, readdirSync, readFileSync, writeFileSync, copyFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { toCalendarInterval } from '../cadence.js';

const RUN_LOOP = join(homedir(), '.claude', 'loops', 'bin', 'run-loop.sh');
const LAUNCH_AGENTS = join(homedir(), 'Library', 'LaunchAgents');

export function labelFor(project, name) {
  return `com.loop.${project.id}.${name}`;
}
function draftPlistPath(project, name) {
  return join(project.path, 'launchd', `${labelFor(project, name)}.plist`);
}
function installedPlistPath(project, name) {
  return join(LAUNCH_AGENTS, `${labelFor(project, name)}.plist`);
}

// Match a draft plist for this loop even if its label differs from our scheme
// (the Part-1 scaffolder used com.loop.<key>.<name> with hand-picked keys).
function findDraftPlist(project, name) {
  const dir = join(project.path, 'launchd');
  if (!existsSync(dir)) return null;
  const hit = readdirSync(dir).find((f) => f.endsWith(`.${name}.plist`) || f === `${labelFor(project, name)}.plist`);
  return hit ? join(dir, hit) : null;
}

let _loadedCache = { at: 0, labels: new Set() };
function userLaunchdDomain() {
  const uid = typeof process.getuid === 'function'
    ? String(process.getuid())
    : spawnSync('id', ['-u'], { encoding: 'utf8' }).stdout?.trim();
  return uid ? `gui/${uid}` : null;
}
function addLabels(labels, stdout = '') {
  for (const line of stdout.split('\n')) {
    const label = line.trim().split(/\s+/).pop();
    if (label && label.startsWith('com.loop.')) labels.add(label);
  }
}
export function loadedLabels() {
  const now = Date.now();
  if (now - _loadedCache.at < 4000) return _loadedCache.labels;
  const labels = new Set();
  const r = spawnSync('launchctl', ['list'], { encoding: 'utf8' });
  if (r.status === 0) addLabels(labels, r.stdout);
  const domain = userLaunchdDomain();
  const gui = domain ? spawnSync('launchctl', ['print', domain], { encoding: 'utf8' }) : null;
  if (gui?.status === 0) addLabels(labels, gui.stdout);
  _loadedCache = { at: now, labels };
  return labels;
}

export function schedulerStatus(project, name) {
  const label = labelFor(project, name);
  const draft = findDraftPlist(project, name);
  const installed = existsSync(installedPlistPath(project, name));
  const loaded = loadedLabels().has(label);
  return { adapter: 'launchd', label, draftExists: !!draft, draftPath: draft, installed, loaded, external: false };
}

export function generatePlist(project, name, model, { stdoutPath, stderrPath } = {}) {
  const label = labelFor(project, name);
  const cal = toCalendarInterval(model);
  const calXml = cal
    ? `  <key>StartCalendarInterval</key>\n  <array>\n${cal.map((d) => `    <dict>${Object.entries(d).map(([k, v]) => `<key>${k}</key><integer>${v}</integer>`).join('')}</dict>`).join('\n')}\n  </array>\n`
    : '';
  const out = stdoutPath || join(project.path, '.claude', 'loops', `${name}.launchd.out`);
  const err = stderrPath || join(project.path, '.claude', 'loops', `${name}.launchd.err`);
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>${label}</string>
  <key>ProgramArguments</key>
  <array>
    <string>/bin/bash</string>
    <string>${RUN_LOOP}</string>
    <string>${project.path}</string>
    <string>${name}</string>
  </array>
${calXml}  <key>StandardOutPath</key><string>${out}</string>
  <key>StandardErrorPath</key><string>${err}</string>
</dict>
</plist>
`;
}

// The mutating ops (used by confirm-gated routes). Each returns {ok, detail}.
export function install(project, name, model) {
  const draft = findDraftPlist(project, name);
  const dest = installedPlistPath(project, name);
  if (!existsSync(LAUNCH_AGENTS)) mkdirSync(LAUNCH_AGENTS, { recursive: true });
  if (draft) {
    copyFileSync(draft, dest);
  } else {
    const dir = join(project.path, 'launchd');
    if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
    const xml = generatePlist(project, name, model);
    writeFileSync(draftPlistPath(project, name), xml);
    writeFileSync(dest, xml);
  }
  return { ok: true, detail: `cp -> ${dest}` };
}
export function load(project, name) {
  const dest = installedPlistPath(project, name);
  const domain = userLaunchdDomain();
  const label = labelFor(project, name);
  const r = domain
    ? spawnSync('launchctl', ['bootstrap', domain, dest], { encoding: 'utf8' })
    : spawnSync('launchctl', ['load', dest], { encoding: 'utf8' });
  _loadedCache = { at: 0, labels: new Set() };
  const loaded = loadedLabels().has(label);
  if (r.status === 0 || loaded) return { ok: true, detail: `launchctl ${domain ? `bootstrap ${domain}` : 'load'} ${dest}` };
  const fallback = spawnSync('launchctl', ['load', dest], { encoding: 'utf8' });
  _loadedCache = { at: 0, labels: new Set() };
  return { ok: fallback.status === 0 || loadedLabels().has(label), detail: (r.stderr || fallback.stderr || `launchctl load ${dest}`).trim() };
}
export function unload(project, name) {
  const dest = installedPlistPath(project, name);
  const domain = userLaunchdDomain();
  const label = labelFor(project, name);
  const r = domain
    ? spawnSync('launchctl', ['bootout', domain, dest], { encoding: 'utf8' })
    : spawnSync('launchctl', ['unload', dest], { encoding: 'utf8' });
  _loadedCache = { at: 0, labels: new Set() };
  const unloaded = !loadedLabels().has(label);
  if (r.status === 0 || unloaded) return { ok: true, detail: `launchctl ${domain ? `bootout ${domain}` : 'unload'} ${dest}` };
  const fallback = spawnSync('launchctl', ['unload', dest], { encoding: 'utf8' });
  _loadedCache = { at: 0, labels: new Set() };
  return { ok: fallback.status === 0 || !loadedLabels().has(label), detail: (r.stderr || fallback.stderr || `launchctl unload ${dest}`).trim() };
}

export function previewInstall(project, name, model) {
  const draft = findDraftPlist(project, name);
  const xml = draft ? readFileSync(draft, 'utf8') : generatePlist(project, name, model);
  return { summary: `cp plist -> ~/Library/LaunchAgents && launchctl load (${labelFor(project, name)})`, detail: xml };
}
