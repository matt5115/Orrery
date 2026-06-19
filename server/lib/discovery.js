// discovery.js — find loop-enabled projects under configured roots, derive each
// project's risk ceiling from its CLAUDE.md hard rules, and list its loop specs.

import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { join, basename } from 'node:path';
import { homedir } from 'node:os';
import { spawnSync } from 'node:child_process';

const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', 'build', '.next', 'venv', '.venv']);

export function expandHome(p) {
  if (p === '~') return homedir();
  if (p.startsWith('~/')) return join(homedir(), p.slice(2));
  return p;
}

export function projectId(absPath) {
  return basename(absPath).toLowerCase().replace(/[^a-z0-9]+/g, '-');
}

// A repo whose CLAUDE.md forbids pushing can never reach draft-pr. This is the
// hard ceiling Earned Orbit must respect.
export function riskCeiling(projectDir) {
  for (const f of ['CLAUDE.md', join('.claude', 'CLAUDE.md')]) {
    const p = join(projectDir, f);
    if (!existsSync(p)) continue;
    let text = '';
    try { text = readFileSync(p, 'utf8').toLowerCase(); } catch { continue; }
    if (/never push|no prs|never commit|draft.?only|loops are read-only|read-only permanently/.test(text)) {
      return 'draft-local';
    }
  }
  return 'draft-pr';
}

function listLoopSpecs(projectDir) {
  const dir = join(projectDir, '.claude', 'loops');
  if (!existsSync(dir)) return [];
  const result = spawnSync('/usr/bin/find', [dir, '-maxdepth', '1', '-type', 'f', '-name', '*.md', '-print'], {
    encoding: 'utf8',
    timeout: 2000,
  });
  if (result.status !== 0 || result.error) return [];
  return result.stdout
    .split('\n')
    .filter(Boolean)
    .map((path) => ({ name: basename(path).replace(/\.md$/, ''), path }));
}

function loadPolicy(projectDir) {
  const p = join(projectDir, '.claude', 'loop-policy.json');
  if (!existsSync(p)) return { protected_paths: [], verify_cmds: [] };
  try { return JSON.parse(readFileSync(p, 'utf8')); } catch { return { protected_paths: [], verify_cmds: [] }; }
}

function isLoopProject(dir) {
  return existsSync(join(dir, '.claude', 'loops'));
}

function scanRoot(root, depth = 1) {
  const found = [];
  function walk(dir, d) {
    if (d < 0) return;
    if (isLoopProject(dir)) {
      found.push(dir);
      return;
    }
    if (d === 0) return;
    let entries;
    try { entries = readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      if (!e.isDirectory() || SKIP_DIRS.has(e.name) || (e.name.startsWith('.') && e.name !== '.claude')) continue;
      if (e.name === '.claude') continue;
      walk(join(dir, e.name), d - 1);
    }
  }
  walk(root, depth);
  return found;
}

export function discover({ roots = [], projects = [] } = {}) {
  const dirs = new Set();
  for (const r of projects) {
    const abs = expandHome(r);
    if (existsSync(abs)) dirs.add(abs);
  }
  if (dirs.size > 0) return projectRecords([...dirs]);
  for (const r of roots) {
    const abs = expandHome(r);
    if (!existsSync(abs)) continue;
    for (const d of scanRoot(abs)) dirs.add(d);
  }

  return projectRecords([...dirs]);
}

function projectRecords(dirs) {
  return dirs.map((dir) => {
    const specs = listLoopSpecs(dir);
    let lastActivityTs = 0;
    for (const s of specs) {
      try { lastActivityTs = Math.max(lastActivityTs, statSync(s.path).mtimeMs); } catch { /* ignore */ }
    }
    return {
      id: projectId(dir),
      path: dir,
      name: basename(dir),
      loopCount: specs.length,
      riskCeiling: riskCeiling(dir),
      policy: loadPolicy(dir),
      hasTriage: existsSync(join(dir, 'TRIAGE.md')),
      lastActivityTs,
      specs,
    };
  });
}
