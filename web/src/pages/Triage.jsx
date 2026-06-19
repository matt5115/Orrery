// Triage.jsx — the cross-project results inbox. ACTION pinned in "Needs you".
// Accept and Reject are the two one-click verdicts that feed Earned Orbit; each
// has a 6s undo. Optimistic with rollback.

import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useStore, store } from '../store.js';
import { api } from '../api.js';
import { StatusChip, relTime } from '../components/primitives.jsx';

export default function Triage() {
  const triage = useStore((s) => s.triage);
  const [pending, setPending] = useState({}); // id -> {verdict, timer}

  const active = triage.filter((e) => e.section === 'active' && !pending[e.id]);
  const actions = active.filter((e) => e.verdict === 'ACTION' && !e.superseded);
  const superseded = active.filter((e) => e.verdict === 'ACTION' && e.superseded);
  const completed = active.filter((e) => e.verdict === 'DONE');
  const rest = active.filter((e) => e.verdict !== 'ACTION' && e.verdict !== 'DONE');

  function verdictWithUndo(entry, verdict) {
    const timer = setTimeout(async () => {
      try {
        if (verdict === 'accept') await api.acceptTriage(entry.id, entry.project);
        else await api.rejectTriage(entry.id, entry.project);
      } catch { /* surfaced by next refetch */ }
      setPending((p) => { const n = { ...p }; delete n[entry.id]; return n; });
      store.refetch('triage');
      store.refetch('loops'); // trust may have changed
    }, 6000);
    setPending((p) => ({ ...p, [entry.id]: { verdict, timer } }));
  }
  function undo(id) {
    setPending((p) => { clearTimeout(p[id]?.timer); const n = { ...p }; delete n[id]; return n; });
  }

  return (
    <div style={{ maxWidth: 820, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 22 }}>
      <h1 style={{ fontSize: 24, margin: 0 }}>Triage</h1>

      {Object.keys(pending).length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {Object.entries(pending).map(([id, p]) => (
            <div key={id} className="card" style={{ padding: '10px 14px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 13, color: 'var(--text-dim)' }}>
              <span>Marked <b>{p.verdict === 'accept' ? 'accepted' : 'rejected'}</b></span>
              <button onClick={() => undo(id)} style={undoBtn}>undo</button>
            </div>
          ))}
        </div>
      )}

      {actions.length > 0 && (
        <Section title="Needs you" accent>
          {actions.map((e) => <Entry key={e.id} e={e} onVerdict={verdictWithUndo} expanded />)}
        </Section>
      )}

      {superseded.length > 0 && (
        <Section title="Superseded actions">
          {superseded.map((e) => <Entry key={e.id} e={e} onVerdict={verdictWithUndo} stale />)}
        </Section>
      )}

      {completed.length > 0 && (
        <Section title="Completed">
          {completed.map((e) => <Entry key={e.id} e={e} onVerdict={verdictWithUndo} />)}
        </Section>
      )}

      <Section title="Recent">
        {rest.length ? rest.map((e) => <Entry key={e.id} e={e} onVerdict={verdictWithUndo} />)
          : <div style={{ color: 'var(--text-faint)', fontSize: 14, padding: 8 }}>Inbox zero. The fleet found nothing that needs you.</div>}
      </Section>
    </div>
  );
}

function Section({ title, accent, children }) {
  return (
    <div>
      <div style={{ fontSize: 11, letterSpacing: 1.5, color: accent ? 'var(--action)' : 'var(--text-faint)', marginBottom: 10 }} className="mono">{title.toUpperCase()}</div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>{children}</div>
    </div>
  );
}

function Entry({ e, onVerdict, expanded, stale }) {
  const [open, setOpen] = useState(!!expanded);
  const left = stale ? '3px solid var(--warn)' : e.verdict === 'ACTION' ? '3px solid var(--action)' : e.verdict === 'DONE' ? '3px solid var(--ok)' : '1px solid var(--hairline)';
  return (
    <div className="card" style={{ padding: 14, borderLeft: left, opacity: stale ? 0.78 : 1 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, cursor: 'pointer' }} onClick={() => setOpen((o) => !o)}>
        <StatusChip verdict={e.verdict} />
        <Link to={`/loops/${e.project}/${e.loop}`} onClick={(ev) => ev.stopPropagation()} style={{ fontWeight: 600, fontSize: 14 }}>{e.loop}</Link>
        <span className="mono" style={{ fontSize: 12, color: 'var(--text-faint)' }}>{e.projectName}</span>
        {stale && <span className="mono" style={{ fontSize: 11, color: 'var(--warn)' }}>superseded</span>}
        <span style={{ marginLeft: 'auto', fontSize: 12, color: 'var(--text-faint)' }}>{relTime(e.ts)}</span>
      </div>
      {open && (
        <>
          <pre className="mono" style={{ fontSize: 12.5, color: 'var(--text-dim)', whiteSpace: 'pre-wrap', margin: '12px 0 0', lineHeight: 1.6 }}>{e.body}</pre>
          <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
            <button onClick={() => onVerdict(e, 'accept')} style={{ ...vBtn, color: 'var(--ok)', borderColor: 'var(--ok)' }}>✓ Accept</button>
            <button onClick={() => onVerdict(e, 'reject')} style={{ ...vBtn, color: stale ? 'var(--warn)' : 'var(--action)', borderColor: stale ? 'var(--warn)' : 'var(--action)' }}>{stale ? 'Reject stale' : '✕ Reject'}</button>
          </div>
        </>
      )}
    </div>
  );
}

const vBtn = { padding: '6px 14px', borderRadius: 8, border: '1px solid', background: 'transparent', fontSize: 13, fontWeight: 600, cursor: 'pointer' };
const undoBtn = { padding: '4px 12px', borderRadius: 8, border: '1px solid var(--hairline)', background: 'transparent', color: 'var(--accent)', fontSize: 12, cursor: 'pointer' };
