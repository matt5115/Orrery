// config.js — the one app-config file (~/.claude/loop-builder.json) and the
// per-boot bearer token. Everything else lives in the loop files themselves.

import { readFileSync, writeFileSync, existsSync, mkdirSync, chmodSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { homedir } from 'node:os';
import { randomBytes } from 'node:crypto';

const CONFIG_PATH = join(homedir(), '.claude', 'loop-builder.json');

const DEFAULTS = {
  roots: [join(homedir(), 'Documents', 'Code')],
  projects: [],
  port: 4144,
  token: null,
};

export function loadConfig() {
  let cfg = { ...DEFAULTS };
  if (existsSync(CONFIG_PATH)) {
    try { cfg = { ...DEFAULTS, ...JSON.parse(readFileSync(CONFIG_PATH, 'utf8')) }; } catch { /* keep defaults */ }
  }
  // Persist a stable token so a server restart does not 401 every open tab.
  if (!cfg.token) {
    cfg.token = randomBytes(24).toString('hex');
    saveConfig(cfg);
  }
  return cfg;
}

export function saveConfig(cfg) {
  const dir = dirname(CONFIG_PATH);
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  writeFileSync(CONFIG_PATH, JSON.stringify(cfg, null, 2));
  try { chmodSync(CONFIG_PATH, 0o600); } catch { /* best effort */ }
}

export function rotateToken() {
  const cfg = loadConfig();
  cfg.token = randomBytes(24).toString('hex');
  saveConfig(cfg);
  return cfg.token;
}
