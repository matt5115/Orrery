#!/usr/bin/env node
// orrery — boot the server, serve the built frontend, open the browser.
// Binds 127.0.0.1 only. Prints the URL with the bearer token in the fragment.

import { serve } from '@hono/node-server';
import { readFileSync, existsSync, statSync, realpathSync } from 'node:fs';
import { join, dirname, extname, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn, spawnSync } from 'node:child_process';
import { loadConfig, rotateToken } from '../server/config.js';
import { createApp } from '../server/app.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..');
const DIST = join(ROOT, 'web', 'dist');

const argv = process.argv.slice(2);
const noOpen = argv.includes('--no-open');
if (argv.includes('--rotate-token')) { rotateToken(); console.log('token rotated'); process.exit(0); }
const flag = (name) => argv.find((a) => a.startsWith(`--${name}=`))?.split('=')[1];

const config = loadConfig();
const portArg = flag('port');
if (portArg) config.port = parseInt(portArg, 10);

// Bind host. Default 127.0.0.1 (unchanged — purely local). --host=<ip|name>
// binds a specific interface; --tailscale auto-detects this machine's 100.x
// address. The bind host (and any --also-allow names, e.g. a MagicDNS name) are
// added to the Host/Origin allowlist so the browser on another tailnet device
// can reach it. We only ever allow the EXACT configured values, never a wildcard.
let bindHost = '127.0.0.1';
const allow = new Set();
const hostArg = flag('host');
if (hostArg) {
  if (/^(0\.0\.0\.0|::|\*)$/.test(hostArg)) { console.error('  --host: refusing to bind a wildcard/all-interfaces address. Use --tailscale or a specific IP.'); process.exit(1); }
  bindHost = hostArg; allow.add(hostArg);
}
if (argv.includes('--tailscale')) {
  const ip = detectTailscaleIp();
  if (!ip) { console.error('  --tailscale: could not find this machine\'s Tailscale IP (is Tailscale running?).'); process.exit(1); }
  bindHost = ip; allow.add(ip);
}
for (const name of argv.filter((a) => a.startsWith('--also-allow=')).map((a) => a.split('=')[1])) allow.add(name);
config.allowedHosts = [...allow];

function detectTailscaleIp() {
  const bins = ['tailscale', '/usr/local/bin/tailscale', '/opt/homebrew/bin/tailscale', '/Applications/Tailscale.app/Contents/MacOS/Tailscale'];
  for (const bin of bins) {
    const r = spawnSync(bin, ['ip', '-4'], { encoding: 'utf8' });
    if (r.status === 0 && r.stdout) {
      const ip = r.stdout.split('\n').map((l) => l.trim()).find((l) => /^100\./.test(l));
      if (ip) return ip;
    }
  }
  return null;
}

const { app, watcher } = createApp(config);

// Static frontend (after `npm run build`), resolved safely within DIST. SPA
// routes fall back to index.html. API routes already handled above.
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json', '.woff2': 'font/woff2', '.png': 'image/png', '.ico': 'image/x-icon' };
const REAL_DIST = existsSync(DIST) ? realpathSync(DIST) : DIST;
function withinDir(parent, child) {
  return child === parent || child.startsWith(parent + sep);
}
app.get('/*', (c) => {
  if (!existsSync(DIST)) return c.text('Orrery API is running. Build the UI with `npm run build` (or dev with `npm run dev:web`). API health: /api/health', 200);
  let rel;
  try { rel = decodeURIComponent(new URL(c.req.url).pathname); } catch { return c.text('bad path', 400); }
  let file = normalize(join(DIST, rel));
  if (!withinDir(DIST, file)) return c.text('forbidden', 403); // lexical traversal guard
  if (!existsSync(file) || statSync(file).isDirectory()) file = join(DIST, 'index.html');
  if (!existsSync(file)) return c.text('build the frontend: npm run build', 200);
  // Resolve symlinks and re-check containment so a link inside dist can't escape it.
  const real = realpathSync(file);
  if (!withinDir(REAL_DIST, real)) return c.text('forbidden', 403);
  const body = readFileSync(real);
  return c.body(body, 200, { 'content-type': MIME[extname(real)] || 'application/octet-stream' });
});

function start(port, attempt = 0) {
  const remote = bindHost !== '127.0.0.1';
  const server = serve({ fetch: app.fetch, hostname: bindHost, port }, (info) => {
    const url = `http://${bindHost}:${info.port}/#t=${config.token}`;
    console.log('\n  Orrery is running.');
    console.log(`  ${url}\n`);
    if (remote) {
      console.log(`  Bound to ${bindHost} — open that URL (with the token) from any device on your tailnet.`);
      console.log('  Anyone who reaches this host still needs the token. Rotate it with `orrery --rotate-token`.\n');
    } else {
      console.log('  (127.0.0.1 only · token in the URL fragment · Ctrl-C to stop)');
      console.log('  To reach it from another device: ssh -L ' + info.port + ':127.0.0.1:' + info.port + ' <thishost>, or bind with --tailscale.\n');
    }
    if (!noOpen && !remote && process.platform === 'darwin') spawn('open', [url], { stdio: 'ignore' });
    else if (!noOpen) console.log('  Open the URL above in your browser.\n');
  });
  server.on?.('error', (err) => {
    if (err.code === 'EADDRINUSE' && attempt < 10) { start(port + 1, attempt + 1); }
    else { console.error(err.message); process.exit(1); }
  });
}

process.on('SIGINT', () => { watcher?.close?.(); process.exit(0); });
process.on('SIGTERM', () => { watcher?.close?.(); process.exit(0); });

start(config.port);
