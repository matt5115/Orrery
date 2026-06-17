// LoopDetail.jsx — the spec as a beautiful artifact + run history + the controls
// (Run Now -> Run Theater, enable/disable, schedule, and Earned Orbit promote).

import { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import { api } from '../api.js';
import { useConfirm } from '../components/ConfirmDialog.jsx';
import SpecCard from '../components/SpecCard.jsx';
import RunTheater from '../components/RunTheater.jsx';
import { TrustBadge, CadenceChip, StatusChip, RISK, relTime } from '../components/primitives.jsx';

export default function LoopDetail() {
  const { project, name } = useParams();
  const confirm = useConfirm();
  const [loop, setLoop] = useState(null);
  const [err, setErr] = useState(null);
  const [runId, setRunId] = useState(null);

  async function reload() {
    try { setLoop(await api.loop(project, name)); } catch (e) { setErr(e); }
  }
  useEffect(() => { reload(); }, [project, name]);

  if (err) return <div className="card" style={{ padding: 30 }}>Could not load: {String(err.message)}</div>;
  if (!loop) return <div style={{ color: 'var(--text-faint)' }}>Loading…</div>;

  const sched = loop.scheduler || {};

  async function runNow() {
    const r = await confirm(api.runNow, [project, name]);
    if (r?.runId) setRunId(r.runId);
  }
  async function promote() { await confirm(api.trust, [project, name, 'promote']); reload(); }
  async function demote() { await confirm(api.trust, [project, name, 'demote']); reload(); }
  async function toggleSchedule() {
    if (sched.loaded) await confirm(api.schedule, [project, name, 'unload']);
    else await confirm(api.schedule, [project, name, 'install']);
    reload();
  }
  async function toggleDisabled() { await api.setDisabled(project, name, !loop.disabled); reload(); }

  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) 340px', gap: 22, alignItems: 'start' }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
        <div>
          <Link to="/" style={{ fontSize: 12, color: 'var(--text-faint)' }}>← fleet</Link>
          <h1 style={{ fontSize: 24, margin: '6px 0 10px' }}>{loop.name}</h1>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
            <CadenceChip cadence={loop.spec.cadence} next={loop.nextRuns?.[0]} />
            <TrustBadge trust={loop.trust} />
            <span style={{ fontSize: 12, color: 'var(--text-faint)' }}>{loop.projectName}</span>
          </div>
        </div>
        <SpecCard loop={loop} raw={loop.raw} />
        <RunHistory runs={loop.lastRuns} />
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div className="card" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
          <button onClick={runNow} style={primaryBtn}>▶  Run it once now</button>
          {sched.external ? (
            <div style={{ fontSize: 12, color: 'var(--text-faint)', textAlign: 'center' }}>runs elsewhere ({loop.spec.runtime}) — view only</div>
          ) : (
            <button onClick={toggleSchedule} style={ghostBtn}>{sched.loaded ? '⏸  Turn off schedule' : '⏰  Turn on schedule'}</button>
          )}
          <button onClick={toggleDisabled} style={ghostBtn}>{loop.disabled ? 'Enable loop' : 'Disable loop'}</button>
        </div>

        <SchedulerStatus sched={sched} runtime={loop.spec.runtime} />
        <EarnedOrbit trust={loop.trust} onPromote={promote} onDemote={demote} />
      </div>

      {runId && <RunTheater runId={runId} loop={loop} onClose={() => { setRunId(null); reload(); }} />}
    </div>
  );
}

function EarnedOrbit({ trust, onPromote, onDemote }) {
  if (!trust) return null;
  return (
    <div className="card" style={{ padding: 16 }}>
      <div style={{ fontSize: 11, letterSpacing: 1.5, color: 'var(--text-faint)', marginBottom: 12 }} className="mono">EARNED ORBIT</div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: 13, color: 'var(--text-dim)' }}>
        <Metric label="clean flights" value={trust.cleanFlights} target={10} />
        <Metric label="accepted drafts" value={trust.accepted} target={8} />
        <Metric label="rejected" value={trust.rejected} bad={trust.rejected > 0} />
      </div>
      <div style={{ marginTop: 14 }}>
        {trust.atCeiling ? (
          <div style={{ fontSize: 12, color: 'var(--text-faint)' }}>At this project's ceiling (<b style={{ color: RISK[trust.ceiling]?.color }}>{trust.ceiling}</b>). Earned autonomy stops here by design.</div>
        ) : trust.promotable ? (
          <button onClick={onPromote} style={{ ...primaryBtn, background: 'var(--accent)' }}>↑  Clear for {trust.nextTier}</button>
        ) : (
          <div style={{ fontSize: 12, color: 'var(--text-faint)' }}>Keep flying clean to earn <b style={{ color: RISK[trust.nextTier]?.color }}>{trust.nextTier}</b>.</div>
        )}
        {trust.tierIndex > 0 && <button onClick={onDemote} style={{ ...ghostBtn, marginTop: 8, fontSize: 12 }}>↓ pull back a tier</button>}
      </div>
    </div>
  );
}

function Metric({ label, value, target, bad }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
      <span>{label}</span>
      <span className="mono tnum" style={{ color: bad ? 'var(--action)' : 'var(--text)' }}>{value}{target ? ` / ${target}` : ''}</span>
    </div>
  );
}

function SchedulerStatus({ sched, runtime }) {
  if (sched.external) return null;
  const rows = [
    ['draft plist', sched.draftExists],
    ['installed', sched.installed],
    ['loaded', sched.loaded],
  ];
  return (
    <div className="card" style={{ padding: 16, fontSize: 13 }}>
      <div style={{ fontSize: 11, letterSpacing: 1.5, color: 'var(--text-faint)', marginBottom: 10 }} className="mono">SCHEDULER ({runtime})</div>
      {rows.map(([k, v]) => (
        <div key={k} style={{ display: 'flex', justifyContent: 'space-between', padding: '3px 0', color: 'var(--text-dim)' }}>
          <span>{k}</span><span style={{ color: v ? 'var(--ok)' : 'var(--text-faint)' }}>{v ? 'yes' : 'no'}</span>
        </div>
      ))}
    </div>
  );
}

function RunHistory({ runs }) {
  if (!runs?.length) return <div className="card" style={{ padding: 20, color: 'var(--text-faint)', fontSize: 13 }}>No runs recorded yet.</div>;
  return (
    <div className="card" style={{ padding: 16 }}>
      <div style={{ fontSize: 11, letterSpacing: 1.5, color: 'var(--text-faint)', marginBottom: 10 }} className="mono">RECENT RUNS</div>
      {runs.map((r, i) => (
        <div key={i} style={{ display: 'grid', gridTemplateColumns: 'auto 1fr auto auto', gap: 12, alignItems: 'center', padding: '6px 0', fontSize: 13, borderTop: i ? '1px solid var(--hairline)' : 'none' }}>
          <StatusChip verdict={r.status} />
          <span style={{ color: 'var(--text-faint)' }} className="mono">{r.note || ''}</span>
          <span className="mono tnum" style={{ color: 'var(--text-faint)' }}>{r.secs}s</span>
          <span style={{ color: 'var(--text-faint)', fontSize: 12 }}>{relTime(r.ts)}</span>
        </div>
      ))}
    </div>
  );
}

const primaryBtn = { padding: '11px 16px', borderRadius: 10, border: 'none', background: 'var(--accent)', color: '#04121a', fontWeight: 700, fontSize: 14, cursor: 'pointer', width: '100%' };
const ghostBtn = { padding: '10px 16px', borderRadius: 10, border: '1px solid var(--hairline)', background: 'transparent', color: 'var(--text-dim)', fontSize: 13, cursor: 'pointer', width: '100%' };
