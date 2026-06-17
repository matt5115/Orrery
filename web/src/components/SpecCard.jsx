// SpecCard.jsx — the brand artifact. A loop spec rendered as a covetable
// "sheet" that looks like the real markdown file it is: filename tab, aligned
// header key->value rows, a hairline, then the body. This is the screenshot unit.

import { RISK } from './primitives.jsx';

const HEADER_ORDER = ['cadence', 'runtime', 'risk', 'model', 'timeout_s'];

export default function SpecCard({ loop, raw }) {
  const s = loop.spec;
  const header = {
    cadence: s.cadence,
    runtime: s.runtime,
    risk: s.risk,
    model: s.model,
    timeout_s: s.timeoutS,
  };
  return (
    <div style={{ position: 'relative' }}>
      <div style={{ position: 'absolute', top: -11, left: 18, zIndex: 2, background: 'var(--mono-bg)', border: '1px solid var(--hairline)', borderBottom: 'none', borderRadius: '8px 8px 0 0', padding: '3px 12px', fontSize: 12 }} className="mono">
        {loop.name}.md
      </div>
      <div style={{ background: 'var(--mono-bg)', border: '1px solid var(--hairline)', borderRadius: 'var(--radius-lg)', padding: '22px 22px 18px', position: 'relative', overflow: 'hidden' }}>
        {/* dog-ear */}
        <div style={{ position: 'absolute', top: 0, right: 0, width: 22, height: 22, background: 'linear-gradient(225deg, var(--bg-raised) 50%, transparent 50%)', borderLeft: '1px solid var(--hairline)', borderBottom: '1px solid var(--hairline)' }} />
        <div className="mono" style={{ fontSize: 13.5, color: 'var(--text-dim)', marginBottom: 12 }}># loop: <span style={{ color: 'var(--text)' }}>{loop.name}</span></div>
        <div style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '5px 16px', fontSize: 13, marginBottom: 14 }} className="mono">
          {HEADER_ORDER.map((k) => (
            <Row key={k} k={k} v={header[k]} risk={k === 'risk'} />
          ))}
          <div style={{ color: 'var(--text-faint)' }}>allowed_tools</div>
          <div style={{ color: 'var(--text-dim)', wordBreak: 'break-word' }}>{s.allowedTools?.join(', ')}</div>
        </div>
        <div style={{ borderTop: '1px solid var(--hairline)', margin: '12px 0', opacity: 0.6 }} />
        <div className="mono" style={{ fontSize: 13, color: 'var(--text-dim)', lineHeight: 1.6, whiteSpace: 'pre-wrap' }}>
          <b style={{ color: 'var(--text)' }}>TASK:</b> {clamp(s.task, 320)}
        </div>
      </div>
    </div>
  );
}

function Row({ k, v, risk }) {
  return (
    <>
      <div style={{ color: 'var(--text-faint)' }}>{k}</div>
      <div style={{ color: risk ? RISK[v]?.color : 'var(--text-dim)' }}>{String(v ?? '')}</div>
    </>
  );
}

function clamp(s, n) { return s && s.length > n ? s.slice(0, n) + '…' : s || ''; }
