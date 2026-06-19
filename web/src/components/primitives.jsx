// primitives.jsx — the small, sacred building blocks. Status colors are
// identical everywhere (chips, cards, orrery). Monospace == "this is a real file".

export const STATUS = {
  OK: { color: 'var(--ok)', cls: 'dot-ok', label: 'OK' },
  WARN: { color: 'var(--warn)', cls: 'dot-warn', label: 'WARN' },
  ACTION: { color: 'var(--action)', cls: 'dot-action', label: 'ACTION' },
  FAIL: { color: 'var(--action)', cls: 'dot-action', label: 'FAIL' },
  TIMEOUT: { color: 'var(--warn)', cls: 'dot-warn', label: 'TIMEOUT' },
  DONE: { color: 'var(--ok)', cls: 'dot-ok', label: 'DONE' },
  ok: { color: 'var(--ok)', cls: 'dot-ok', label: 'ok' },
  fail: { color: 'var(--action)', cls: 'dot-action', label: 'fail' },
  timeout: { color: 'var(--warn)', cls: 'dot-warn', label: 'timeout' },
  idle: { color: 'var(--text-faint)', cls: 'dot-disabled', label: 'idle' },
  running: { color: 'var(--accent)', cls: 'dot-running', label: 'running' },
  progress: { color: 'var(--accent)', cls: 'dot-running', label: 'progress' },
  healthy: { color: 'var(--ok)', cls: 'dot-ok', label: 'healthy' },
  warn: { color: 'var(--warn)', cls: 'dot-warn', label: 'warn' },
  action: { color: 'var(--action)', cls: 'dot-action', label: 'action' },
  blocked: { color: 'var(--action)', cls: 'dot-action', label: 'blocked' },
  complete: { color: 'var(--ok)', cls: 'dot-ok', label: 'complete' },
  stale: { color: 'var(--warn)', cls: 'dot-warn', label: 'stale' },
  paused: { color: 'var(--disabled)', cls: 'dot-disabled', label: 'paused' },
  disabled: { color: 'var(--disabled)', cls: 'dot-disabled', label: 'off' },
};

export const RISK = {
  'read-only': { color: 'var(--risk-readonly)', rung: 1, label: 'read-only', human: 'reports only — never changes code' },
  'draft-local': { color: 'var(--risk-draftlocal)', rung: 2, label: 'draft-local', human: 'drafts on a branch — never pushed' },
  'draft-pr': { color: 'var(--risk-draftpr)', rung: 3, label: 'draft-pr', human: 'opens a draft PR for review' },
};

export function StatusChip({ verdict, children }) {
  const s = STATUS[verdict] || STATUS.disabled;
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontSize: 12.5, color: 'var(--text-dim)' }}>
      <span className={`dot ${s.cls}`} />
      <span style={{ color: s.color, fontWeight: 600 }}>{children || s.label}</span>
    </span>
  );
}

export function CadenceChip({ cadence, next }) {
  return (
    <span title={next ? `next: ${fmtTime(next)}` : ''} style={chip()}>
      <Glyph d="M12 7v5l3 2" /> {cadence}
    </span>
  );
}

export function TrustBadge({ trust }) {
  if (!trust) return null;
  const tiers = ['read-only', 'draft-local', 'draft-pr'];
  const capIdx = tiers.indexOf(trust.ceiling);
  return (
    <span title={`${trust.cleanFlights} clean flights · ${trust.accepted} accepted · ${trust.rejected} rejected · ceiling ${trust.ceiling}`}
      style={{ ...chip(), gap: 6 }}>
      <span style={{ display: 'inline-flex', gap: 3, alignItems: 'flex-end', height: 12 }}>
        {tiers.map((t, i) => {
          const filled = i <= trust.tierIndex;
          const reachable = i <= capIdx;
          return <span key={t} style={{ width: 4, height: 4 + i * 3, borderRadius: 1, background: filled ? RISK[t].color : reachable ? 'var(--hairline)' : 'transparent', border: reachable ? 'none' : '1px dashed var(--hairline)' }} />;
        })}
      </span>
      <span style={{ color: RISK[trust.tier]?.color }}>{trust.tier}</span>
      {trust.promotable && <span style={{ color: 'var(--accent)', fontSize: 11 }}>· ready ↑</span>}
    </span>
  );
}

export function Glyph({ d, size = 13 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" style={{ opacity: 0.7 }}>
      <circle cx="12" cy="12" r="9" opacity="0.35" />
      <path d={d} />
    </svg>
  );
}

function chip() {
  return { display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5, color: 'var(--text-dim)', padding: '3px 9px', borderRadius: 999, background: 'var(--bg-overlay)', border: '1px solid var(--hairline)' };
}

export function fmtTime(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  const now = new Date();
  const diff = d - now;
  if (diff > 0 && diff < 86400_000) {
    const m = Math.round(diff / 60000);
    if (m < 60) return `in ${m}m`;
    return `in ${Math.round(m / 60)}h`;
  }
  return d.toLocaleString(undefined, { weekday: 'short', hour: '2-digit', minute: '2-digit' });
}

export function relTime(iso) {
  if (!iso) return '';
  const d = typeof iso === 'string' && iso.length <= 16 ? new Date(iso.replace(' ', 'T')) : new Date(iso);
  const s = (Date.now() - d) / 1000;
  if (Number.isNaN(s)) return iso;
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)}m ago`;
  if (s < 86400) return `${Math.round(s / 3600)}h ago`;
  return `${Math.round(s / 86400)}d ago`;
}
