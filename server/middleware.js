// middleware.js — the security layer. A localhost bind is not enough: this
// server installs launchd plists and runs Claude. Defenses, all required:
//   1. bearer token on every /api call (and ?token= on SSE, which can't set headers)
//   2. reject any Host that isn't 127.0.0.1/localhost:<port>  (DNS rebinding)
//   3. reject any cross-origin Origin; never emit Access-Control-Allow-*
//   4. require Content-Type: application/json on mutating routes (forged simple POSTs)
//   5. no cookies, ever
// Plus a two-phase confirm-token store for destructive ops.

import { randomBytes, timingSafeEqual } from 'node:crypto';

function safeEqual(a, b) {
  const ab = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  if (ab.length !== bb.length) return false;
  return timingSafeEqual(ab, bb);
}

// `extraHosts` are explicit hostnames/IPs the server is intentionally bound to
// (e.g. a Tailscale 100.x address or MagicDNS name). We allow ONLY those exact
// values — never a wildcard — so DNS-rebinding protection is preserved: an
// attacker page resolving a domain to 127.0.0.1 still fails the Host check.
export function hostOriginGuard(port, extraHosts = []) {
  const hosts = ['127.0.0.1', 'localhost', ...extraHosts].filter(Boolean);
  const allowedHosts = new Set(hosts.map((h) => `${h}:${port}`));
  const allowedOrigins = new Set(hosts.map((h) => `http://${h}:${port}`));
  return async (c, next) => {
    const host = c.req.header('host');
    if (!host || !allowedHosts.has(host)) return c.json({ error: 'bad host' }, 403);
    const origin = c.req.header('origin');
    if (origin && !allowedOrigins.has(origin)) return c.json({ error: 'bad origin' }, 403);
    return next();
  };
}

export function authGuard(token) {
  return async (c, next) => {
    // SSE event-streams take the token as a query param (EventSource can't set headers).
    const fromQuery = c.req.query('token');
    const header = c.req.header('authorization') || '';
    const fromHeader = header.startsWith('Bearer ') ? header.slice(7) : '';
    const presented = fromHeader || fromQuery;
    if (!presented || !safeEqual(presented, token)) {
      return c.json({ error: 'unauthorized', code: 'no-token' }, 401);
    }
    return next();
  };
}

export function jsonOnlyGuard() {
  return async (c, next) => {
    const m = c.req.method;
    if (m === 'POST' || c.req.method === 'PUT' || m === 'DELETE') {
      const ct = c.req.header('content-type') || '';
      if (!ct.includes('application/json')) {
        return c.json({ error: 'content-type must be application/json' }, 415);
      }
    }
    return next();
  };
}

// Security headers on every response. Cheap defense for when Orrery is bound to a
// tailnet interface: deny framing, stop MIME sniffing, leak no referrer.
export function securityHeaders() {
  const csp = [
    "default-src 'self'",
    "img-src 'self' data:",
    "style-src 'self' 'unsafe-inline'",
    "script-src 'self'",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "frame-ancestors 'none'",
  ].join('; ');
  return async (c, next) => {
    await next();
    c.res.headers.set('Content-Security-Policy', csp);
    c.res.headers.set('X-Frame-Options', 'DENY');
    c.res.headers.set('X-Content-Type-Options', 'nosniff');
    c.res.headers.set('Referrer-Policy', 'no-referrer');
  };
}

// Two-phase confirm. Destructive routes call requireConfirm(c, preview); if the
// caller hasn't presented a matching X-Confirm token, they get 409 + a token to
// echo back. Tokens are single-use, 2-min TTL, bound to (route, params).
const confirms = new Map();
const TTL = 2 * 60 * 1000;

// Prune expired tokens so a flood of 409s can't grow the map without bound.
// unref() so this timer never keeps the process alive on its own.
setInterval(() => {
  const now = Date.now();
  for (const [token, rec] of confirms) if (rec.expires < now) confirms.delete(token);
}, 60_000).unref?.();

export function issueConfirm(key, preview) {
  const token = 'c_' + randomBytes(12).toString('hex');
  confirms.set(token, { key, expires: Date.now() + TTL });
  return { needsConfirm: true, confirmToken: token, preview };
}

export function checkConfirm(c, key) {
  const token = c.req.header('x-confirm');
  if (!token) return false;
  const rec = confirms.get(token);
  if (!rec) return false;
  confirms.delete(token); // single use
  if (rec.expires < Date.now()) return false;
  return rec.key === key;
}

// Helper used inside routes: returns a 409 response (and stashes the token) when
// unconfirmed, or null when the caller may proceed.
export function gate(c, key, preview) {
  if (checkConfirm(c, key)) return null;
  return c.json(issueConfirm(key, preview), 409);
}
