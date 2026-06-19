// RunTheater.jsx — the live Run Now view. Left rail: tool-call timeline (chips
// spring in, spinner, then check/cross + duration). Center: streaming
// transcript. Right rail: model, clock, the legibility footer (the literal
// claude -p command). Ends with the Stamp landing on a TRIAGE card.

import { useState, useEffect, useRef } from 'react';
import { api } from '../api.js';
import { STATUS } from './primitives.jsx';

export default function RunTheater({ runId, loop, onClose }) {
  const [tools, setTools] = useState([]);
  const [text, setText] = useState('');
  const [result, setResult] = useState(null);
  const [meta, setMeta] = useState({ command: '', tools: [] });
  const [elapsed, setElapsed] = useState(0);
  const startRef = useRef(Date.now());
  const scrollRef = useRef();

  // Poll the run status instead of SSE. SSE does not survive the Tailscale hop,
  // so the live view used to look frozen even though the run finished. Each poll
  // returns the full buffered event list; we rebuild the view from it idempotently.
  useEffect(() => {
    let alive = true;
    let timer;
    function applyEvents(events) {
      const toolsMap = new Map();
      let txt = '';
      let res = null;
      let m = { command: '', tools: [] };
      for (const ev of events) {
        switch (ev.type) {
          case 'system': m = { command: ev.command, tools: ev.tools || [] }; break;
          case 'tool_start': toolsMap.set(ev.toolUseId, { id: ev.toolUseId, tool: ev.tool, input: ev.input, done: false }); break;
          case 'tool_end': { const t = toolsMap.get(ev.toolUseId); if (t) { t.done = true; t.ok = ev.ok; } break; }
          case 'text_delta': txt += ev.text; break;
          case 'result': res = { verdict: deriveVerdict(ev.text), costUsd: ev.costUsd, text: ev.text }; break;
          case 'end': if (!res) res = { verdict: ev.status === 'ok' ? 'OK' : 'FAIL', costUsd: ev.costUsd }; break;
          case 'error': res = { verdict: 'FAIL', error: ev.message }; break;
          default: break;
        }
      }
      setTools([...toolsMap.values()]);
      setText(txt);
      setMeta(m);
      if (res) setResult(res);
    }
    async function poll() {
      if (!alive) return;
      try {
        const s = await api.runStatus(runId);
        applyEvents(s.events || []);
        if (s.done) { alive = false; return; }
      } catch { /* keep trying */ }
      timer = setTimeout(poll, 1000);
    }
    poll();
    return () => { alive = false; clearTimeout(timer); };
  }, [runId]);

  useEffect(() => {
    if (result) return;
    const i = setInterval(() => setElapsed(Math.round((Date.now() - startRef.current) / 1000)), 250);
    return () => clearInterval(i);
  }, [result]);

  useEffect(() => { scrollRef.current?.scrollTo(0, scrollRef.current.scrollHeight); }, [text]);

  useEffect(() => {
    function onKeyDown(e) {
      if (e.key === 'Escape') onClose?.();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  useEffect(() => {
    if (!isOkResult(result)) return;
    const timer = setTimeout(() => onClose?.(), 1800);
    return () => clearTimeout(timer);
  }, [result, onClose]);

  return (
    <div style={overlay}>
      <div style={{ display: 'grid', gridTemplateColumns: '260px 1fr 280px', height: '100%', gap: 1, background: 'var(--hairline)' }}>
        {/* left rail — tool timeline */}
        <div style={pane}>
          <Rail title="FLIGHT TIMELINE" />
          <div style={{ overflow: 'auto', padding: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
            {tools.map((t) => (
              <div key={t.id} className="card" style={{ padding: '8px 10px', display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, animation: 'stamp-in 0.25s ease-out' }}>
                <span className="mono" style={{ color: 'var(--accent)' }}>{t.tool}</span>
                <span className="mono" style={{ color: 'var(--text-faint)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: 1 }}>{t.input}</span>
                <span>{t.done ? (t.ok ? '✓' : '✕') : '⋯'}</span>
              </div>
            ))}
            {!tools.length && <div style={{ color: 'var(--text-faint)', fontSize: 12 }}>waiting for the first tool call…</div>}
          </div>
        </div>

        {/* center — transcript */}
        <div style={pane}>
          <Rail title={loop?.name} right={<button onClick={onClose} style={closeBtn}>esc</button>} />
          <div ref={scrollRef} style={{ overflow: 'auto', padding: '18px 22px', fontSize: 14, lineHeight: 1.65, whiteSpace: 'pre-wrap', flex: 1 }}>
            {text || <span style={{ color: 'var(--text-faint)' }}>the loop is thinking…</span>}
          </div>
          {result && <Stamp result={result} onClose={onClose} />}
        </div>

        {/* right rail — flight data */}
        <div style={pane}>
          <Rail title="FLIGHT DATA" />
          <div style={{ padding: 16, fontSize: 13, color: 'var(--text-dim)', display: 'flex', flexDirection: 'column', gap: 12 }}>
            <Field k="model" v={loop?.spec?.model} />
            <Field k="elapsed" v={`${elapsed}s`} mono />
            <Field k="cost" v={result?.costUsd != null ? `$${result.costUsd.toFixed(4)}` : '—'} mono />
            <div style={{ marginTop: 8 }}>
              <div style={{ fontSize: 11, color: 'var(--text-faint)', marginBottom: 6 }} className="mono">THIS RUN IS JUST:</div>
              <pre className="mono" style={{ fontSize: 11, color: 'var(--text-faint)', whiteSpace: 'pre-wrap', background: 'var(--bg)', padding: 10, borderRadius: 8, margin: 0 }}>{meta.command}</pre>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function Stamp({ result, onClose }) {
  const s = STATUS[result.verdict] || STATUS.FAIL;
  return (
    <div style={{ borderTop: '1px solid var(--hairline)', padding: 20, display: 'grid', placeItems: 'center' }}>
      <button autoFocus type="button" onClick={onClose} className="card" style={{ ...stampBtn, borderColor: s.color }}>
        <div style={{ fontSize: 26, fontWeight: 800, color: s.color, letterSpacing: 1 }}>{s.label}</div>
        {result.error && <div style={{ color: 'var(--text-dim)', fontSize: 12, marginTop: 4 }} className="mono">{result.error}</div>}
        <div style={{ fontSize: 11, color: 'var(--text-faint)', marginTop: 6 }}>landed in TRIAGE.md</div>
      </button>
    </div>
  );
}

function isOkResult(result) {
  return result?.verdict === 'OK' || result?.verdict === 'DONE' || result?.verdict === 'ok';
}

function deriveVerdict(text = '') {
  const m = text.match(/—\s*(OK|WARN|ACTION|FAIL|DONE)\b/);
  return m ? m[1] : 'OK';
}

const Rail = ({ title, right }) => (
  <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--hairline)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
    <span className="mono" style={{ fontSize: 11, letterSpacing: 1.5, color: 'var(--text-faint)' }}>{title}</span>
    {right}
  </div>
);
const Field = ({ k, v, mono }) => (
  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
    <span style={{ color: 'var(--text-faint)' }}>{k}</span>
    <span className={mono ? 'mono tnum' : ''} style={{ color: 'var(--text)' }}>{v}</span>
  </div>
);

const overlay = { position: 'fixed', inset: 0, background: 'var(--bg)', zIndex: 200 };
const pane = { display: 'flex', flexDirection: 'column', background: 'var(--bg-raised)', minHeight: 0, height: '100vh' };
const closeBtn = { background: 'transparent', border: '1px solid var(--hairline)', borderRadius: 6, color: 'var(--text-dim)', fontSize: 11, padding: '2px 8px', cursor: 'pointer' };
const stampBtn = { padding: '16px 28px', textAlign: 'center', animation: 'stamp-in 0.5s cubic-bezier(.2,1.4,.4,1)', cursor: 'pointer', minWidth: 180, color: 'inherit' };
