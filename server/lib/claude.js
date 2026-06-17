// claude.js — low-level headless `claude -p` invocation that returns text.
// Used by the Understand engine to run reader/synthesizer/proposer agents.
// Read-only by default; the caller picks the model and tool set.

import { spawn } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';

export function resolveClaudeBin() {
  const fromPath = process.env.PATH?.split(':').map((d) => join(d, 'claude')).find((p) => existsSync(p));
  if (fromPath) return fromPath;
  const base = join(homedir(), 'Library', 'Application Support', 'Claude', 'claude-code');
  if (!existsSync(base)) return null;
  const versions = readdirSync(base)
    .filter((v) => existsSync(join(base, v, 'claude.app', 'Contents', 'MacOS', 'claude')))
    .sort();
  const v = versions.pop();
  return v ? join(base, v, 'claude.app', 'Contents', 'MacOS', 'claude') : null;
}

// Read-only exploration toolset for the comprehension agents.
export const READ_TOOLS = [
  'Read', 'Grep', 'Glob',
  'Bash(git -C:*)', 'Bash(git log:*)', 'Bash(git status:*)',
  'Bash(ls:*)', 'Bash(cat:*)', 'Bash(find:*)', 'Bash(wc:*)', 'Bash(head:*)', 'Bash(tail:*)',
];

// Run `claude -p <prompt>` headless and resolve { ok, text, costUsd, error }.
// Uses --output-format json so we get a single final object to parse.
export function claudeText({ prompt, cwd, model = 'sonnet', allowedTools = READ_TOOLS, timeoutMs = 300000, signal } = {}) {
  const bin = resolveClaudeBin();
  if (!bin) return Promise.resolve({ ok: false, text: '', costUsd: 0, error: 'claude binary not found' });
  if (signal?.aborted) return Promise.resolve({ ok: false, text: '', costUsd: 0, error: 'cancelled' });

  const args = ['-p', prompt, '--output-format', 'json'];
  if (allowedTools && allowedTools.length) args.push('--allowedTools', allowedTools.join(','));
  if (model) args.push('--model', model);

  return new Promise((resolve) => {
    // `signal` lets a cancelled job kill the in-flight read (Node SIGTERMs the child).
    const child = spawn(bin, args, { cwd, env: { ...process.env }, signal });
    let out = '';
    let err = '';
    const timer = setTimeout(() => { try { child.kill('SIGTERM'); } catch { /* ignore */ } }, timeoutMs);
    child.stdout.on('data', (c) => { out += c.toString(); });
    child.stderr.on('data', (c) => { err += c.toString(); });
    child.on('close', (code) => {
      clearTimeout(timer);
      let text = '';
      let costUsd = 0;
      try {
        const j = JSON.parse(out);
        text = j.result ?? j.text ?? '';
        costUsd = j.total_cost_usd ?? 0;
      } catch {
        text = out.trim();
      }
      resolve({ ok: code === 0 && !!text, text, costUsd, error: code === 0 ? null : (err.trim() || `exit ${code}`) });
    });
    child.on('error', (e) => { clearTimeout(timer); resolve({ ok: false, text: '', costUsd: 0, error: e.message }); });
  });
}

// Best-effort extraction of a JSON object/array from a model's text answer,
// even if it wrapped it in prose or a ```json fence.
export function extractJson(text) {
  if (!text) return null;
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const body = fenced ? fenced[1] : text;
  try { return JSON.parse(body.trim()); } catch { /* fall through */ }
  const start = body.search(/[[{]/);
  if (start === -1) return null;
  const open = body[start];
  const close = open === '{' ? '}' : ']';
  let depth = 0;
  for (let i = start; i < body.length; i++) {
    if (body[i] === open) depth++;
    else if (body[i] === close) { depth--; if (depth === 0) { try { return JSON.parse(body.slice(start, i + 1)); } catch { return null; } } }
  }
  return null;
}
