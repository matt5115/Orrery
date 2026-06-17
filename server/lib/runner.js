// runner.js — Run Now. Spawns the headless `claude` binary against /loop-run
// <name>, streams stream-json events out as SSE, clamps tools to the spec's risk
// tier, holds the same per-loop lock run-loop.sh uses, and appends a ledger line.
// Runs as the user but sets LOOP_RUN=1 so the guard hooks apply.

import { spawn } from 'node:child_process';
import { existsSync, readdirSync, mkdirSync, appendFileSync, writeFileSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { GLOBAL_LEDGER } from './ledger.js';
import { RISK_TIERS } from './spec.js';

// Tools we will hand to a Run Now, clamped by risk tier. read-only never gets
// write/edit/git; draft tiers may edit but Run Now still never pushes (the hook
// layer is the second guarantee).
const READONLY_TOOLS = ['Read', 'Grep', 'Glob'];
const WRITE_TRIAGE = ['Write', 'Edit'];
const DANGEROUS_TOOL_RE = /\b(git\s+push|vercel|railway\s+(up|deploy)|db:push|drizzle-kit\s+push|launchctl\s+(load|unload|bootstrap|bootout)|sudo|rm|mv|chmod|chown|curl|wget|ssh|scp|osascript|open|security|defaults|fdesetup)\b/i;
const SAFE_BASH_RE = [
  /^Bash\(git\s+(status|log|diff|show|branch|rev-parse|ls-files|grep)\b/i,
  /^Bash\((ls|cat|find|wc|head|tail|grep|rg|sed|awk)\b/i,
  /^Bash\(npm\s+(test|run\s+(test|lint|build|typecheck|check))\b/i,
  /^Bash\(npx\s+(vitest|tsx|tsc|eslint)\b/i,
];

function resolveClaudeBin() {
  // Versioned desktop-app bundle path, newest wins; PATH first if present.
  const fromPath = process.env.PATH?.split(':').map((d) => join(d, 'claude')).find((p) => existsSync(p));
  if (fromPath) return fromPath;
  const base = join(homedir(), 'Library', 'Application Support', 'Claude', 'claude-code');
  if (!existsSync(base)) return null;
  const versions = readdirSync(base).filter((v) => existsSync(join(base, v, 'claude.app', 'Contents', 'MacOS', 'claude'))).sort();
  const v = versions.pop();
  return v ? join(base, v, 'claude.app', 'Contents', 'MacOS', 'claude') : null;
}

function clampTools(spec) {
  const tier = RISK_TIERS.indexOf(spec.risk);
  const tools = [...READONLY_TOOLS, ...WRITE_TRIAGE]; // always allow writing TRIAGE.md
  if (tier >= 1) tools.push('Agent'); // draft tiers may use loop-drafter/verifier
  // Pass through only known-safe read/check commands from the spec. This keeps a
  // generated spec from widening Claude's shell access with Bash(*) or deploy tools.
  for (const t of spec.allowedTools || []) {
    if (isSafeAllowedTool(t)) tools.push(t);
  }
  return [...new Set(tools)];
}

function isSafeAllowedTool(tool) {
  const t = String(tool || '').trim();
  if (!t || DANGEROUS_TOOL_RE.test(t)) return false;
  if (READONLY_TOOLS.includes(t)) return true;
  if (!t.startsWith('Bash(')) return false;
  return SAFE_BASH_RE.some((re) => re.test(t));
}

function lockPath(name) {
  return join(homedir(), '.claude', 'loops', `.lock-${name}`);
}

export function acquireLock(name) {
  const lock = lockPath(name);
  const dir = join(homedir(), '.claude', 'loops');
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  try {
    mkdirSync(lock); // atomic
    writeFileSync(join(lock, 'pid'), String(process.pid));
    return true;
  } catch {
    return false;
  }
}
export function releaseLock(name) {
  try { rmSync(lockPath(name), { recursive: true, force: true }); } catch { /* ignore */ }
}

function appendLedger(entry) {
  try { appendFileSync(GLOBAL_LEDGER, JSON.stringify(entry) + '\n'); } catch { /* ignore */ }
}

// Run a loop, calling onEvent({type, ...}) for each SSE event. Returns a handle
// with .cancel(). Resolves the returned promise when the run ends.
export function runLoop({ project, spec, onEvent }) {
  const bin = resolveClaudeBin();
  if (!bin) {
    onEvent({ type: 'error', code: 'cli-missing', message: 'claude binary not found' });
    return { promise: Promise.resolve({ status: 'fail', rc: 127 }), cancel() {} };
  }
  if (existsSync(join(homedir(), '.claude', 'loops', 'DISABLED'))) {
    onEvent({ type: 'error', code: 'kill-switch', message: 'global kill switch is on' });
    return { promise: Promise.resolve({ status: 'skipped', rc: 0 }), cancel() {} };
  }
  if (!acquireLock(spec.name)) {
    onEvent({ type: 'error', code: 'locked', message: 'a run for this loop is already in progress' });
    return { promise: Promise.resolve({ status: 'skipped', rc: 0 }), cancel() {} };
  }

  const tools = clampTools(spec);
  const args = ['-p', `/loop-run ${spec.name}`, '--output-format', 'stream-json', '--include-partial-messages', '--verbose', '--allowedTools', tools.join(',')];
  if (spec.model) args.push('--model', spec.model);

  const started = Date.now();
  onEvent({ type: 'system', subtype: 'start', loop: spec.name, project: project.id, bin, tools, command: `claude -p "/loop-run ${spec.name}" --output-format stream-json --allowedTools "${tools.join(',')}"` });

  const child = spawn(bin, args, {
    cwd: project.path,
    env: { ...process.env, LOOP_RUN: '1' },
  });

  let buf = '';
  let costUsd = 0;
  let sessionId = null;
  let resultText = '';

  function handleLine(line) {
    const s = line.trim();
    if (!s) return;
    let ev;
    try { ev = JSON.parse(s); } catch { return; }
    sessionId = ev.session_id || sessionId;
    if (ev.type === 'stream_event' && ev.event?.delta?.type === 'text_delta') {
      onEvent({ type: 'text_delta', text: ev.event.delta.text });
    } else if (ev.type === 'assistant' && ev.message?.content) {
      for (const block of ev.message.content) {
        if (block.type === 'tool_use') {
          onEvent({ type: 'tool_start', toolUseId: block.id, tool: block.name, input: summarizeInput(block.input) });
        }
      }
      if (ev.message?.usage?.output_tokens != null && ev.message?.usage) {
        // best-effort live cost is not reliably per-message; emit at result
      }
    } else if (ev.type === 'user' && ev.message?.content) {
      for (const block of ev.message.content) {
        if (block.type === 'tool_result') {
          onEvent({ type: 'tool_end', toolUseId: block.tool_use_id, ok: !block.is_error });
        }
      }
    } else if (ev.type === 'result') {
      costUsd = ev.total_cost_usd || 0;
      resultText = ev.result || '';
      onEvent({ type: 'result', subtype: ev.subtype, costUsd, durationMs: ev.duration_ms, sessionId, text: resultText, usage: ev.usage });
    }
  }

  child.stdout.on('data', (chunk) => {
    buf += chunk.toString();
    let idx;
    while ((idx = buf.indexOf('\n')) >= 0) {
      handleLine(buf.slice(0, idx));
      buf = buf.slice(idx + 1);
    }
  });
  child.stderr.on('data', (chunk) => onEvent({ type: 'log', stream: 'stderr', text: chunk.toString() }));

  const promise = new Promise((resolve) => {
    child.on('close', (code) => {
      if (buf.trim()) handleLine(buf);
      releaseLock(spec.name);
      const secs = Math.round((Date.now() - started) / 1000);
      const status = code === 0 ? 'ok' : 'fail';
      appendLedger({ ts: new Date().toISOString(), loop: spec.name, project: project.path, status, rc: code ?? -1, secs, note: 'orrery run-now', cost_usd: costUsd, session: sessionId });
      onEvent({ type: 'end', status, rc: code ?? -1, secs, costUsd });
      resolve({ status, rc: code ?? -1, secs, costUsd, sessionId });
    });
    child.on('error', (err) => {
      releaseLock(spec.name);
      onEvent({ type: 'error', code: 'spawn-failed', message: err.message });
      resolve({ status: 'fail', rc: -1 });
    });
  });

  return { promise, cancel() { try { child.kill('SIGTERM'); } catch { /* ignore */ } } };
}

function summarizeInput(input) {
  if (!input) return '';
  if (input.command) return String(input.command).slice(0, 80);
  if (input.file_path) return String(input.file_path);
  if (input.pattern) return String(input.pattern);
  return JSON.stringify(input).slice(0, 80);
}
