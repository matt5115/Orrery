// LoopDetail.jsx — the spec as a beautiful artifact + run history + the controls
// (Run Now -> Run Theater, enable/disable, schedule, and Earned Orbit promote).

import { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import { api } from '../api.js';
import { useConfirm } from '../components/ConfirmDialog.jsx';
import SpecCard from '../components/SpecCard.jsx';
import RunTheater from '../components/RunTheater.jsx';
import { TrustBadge, CadenceChip, StatusChip, RISK, STATUS, relTime } from '../components/primitives.jsx';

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

  async function runNow(confirmToken) {
    const r = confirmToken
      ? await api.runNow(project, name, confirmToken)
      : await confirm(api.runNow, [project, name]);
    if (r?.runId) setRunId(r.runId);
  }
  async function promote() { await confirm(api.trust, [project, name, 'promote']); reload(); }
  async function demote() { await confirm(api.trust, [project, name, 'demote']); reload(); }
  async function toggleSchedule() {
    const result = sched.loaded
      ? await confirm(api.schedule, [project, name, 'unload'])
      : await confirm(api.schedule, [project, name, 'install']);
    if (result?.action === 'run-one-time') {
      await runNow(result.confirmToken);
      return;
    }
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
        <MissionHeader loop={loop} />
        <SpecCard loop={loop} raw={loop.raw} />
        <MissionTimeline loop={loop} />
        <RunHistory runs={loop.lastRuns} />
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <CriteriaPanel lifecycle={loop.lifecycle} />
        <FlightRecorderPanel lifecycle={loop.lifecycle} activeRun={loop.activeRun} />
        <ScheduleControl loop={loop} sched={sched} onToggleSchedule={toggleSchedule} onRunNow={runNow} />
        <div className="card" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
          <button onClick={toggleDisabled} style={ghostBtn}>{loop.disabled ? 'Enable loop' : 'Disable loop'}</button>
        </div>

        <SchedulerStatus sched={sched} runtime={loop.spec.runtime} />
        <EarnedOrbit trust={loop.trust} onPromote={promote} onDemote={demote} />
      </div>

      {runId && <RunTheater runId={runId} loop={loop} onClose={() => { setRunId(null); reload(); }} />}
    </div>
  );
}

function MissionHeader({ loop }) {
  const lifecycle = loop.lifecycle || {};
  const status = lifecycle.status || 'idle';
  const color = (STATUS[status] || STATUS.disabled).color;
  const progress = progressPercent(lifecycle.progress, lifecycle.status);
  return (
    <div className="card" style={{ padding: 18, borderColor: color }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 16, alignItems: 'start' }}>
        <div style={{ minWidth: 0 }}>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 8 }}>
            <StatusChip verdict={status} />
            <span className="mono" style={{ fontSize: 12, color: 'var(--text-faint)' }}>{lifecycle.goalType || 'unknown'} · {lifecycle.phase || 'unknown'} · {lifecycle.source}</span>
          </div>
          <div style={{ fontSize: 18, fontWeight: 800, lineHeight: 1.25 }}>{lifecycle.mission || loop.spec.task || loop.name}</div>
          <div style={{ marginTop: 10, color: 'var(--text-dim)', fontSize: 13.5, lineHeight: 1.5 }}>
            {lifecycle.currentFocus || 'No current focus recorded yet.'}
          </div>
        </div>
        {loop.activeRun && (
          <div style={{ textAlign: 'right', fontSize: 12, color: 'var(--text-faint)', minWidth: 120 }}>
            <div style={{ color: 'var(--accent)', fontWeight: 800 }}>LIVE RUN</div>
            <div className="mono">{loop.activeRun.currentTool || loop.activeRun.lastEvent?.type || 'thinking'}</div>
          </div>
        )}
      </div>
      {lifecycle.goalType === 'finite' && (
        <div style={{ marginTop: 14 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: 'var(--text-faint)', marginBottom: 6 }}>
            <span>{lifecycle.progress?.label || 'mission arc'}</span>
            <span className="mono tnum">{progress == null ? 'unknown' : `${Math.round(progress * 100)}%`}</span>
          </div>
          <div style={{ height: 9, borderRadius: 999, background: 'var(--mono-bg)', border: '1px solid var(--hairline)', overflow: 'hidden' }}>
            <div style={{ width: `${Math.round((progress ?? 0.06) * 100)}%`, height: '100%', background: color, boxShadow: `0 0 18px ${color}` }} />
          </div>
        </div>
      )}
      <div style={{ marginTop: 12, display: 'grid', gridTemplateColumns: '120px 1fr', gap: 10, color: 'var(--text-dim)', fontSize: 13 }}>
        <span className="mono" style={{ color: 'var(--text-faint)' }}>next action</span>
        <span>{lifecycle.nextBestAction || 'No next action recorded.'}</span>
      </div>
    </div>
  );
}

function CriteriaPanel({ lifecycle = {} }) {
  const title = lifecycle.goalType === 'ongoing' ? 'HEALTH CRITERIA' : 'COMPLETION CRITERIA';
  const empty = lifecycle.goalType === 'ongoing' ? 'No health criteria recorded yet.' : 'No completion criteria recorded yet.';
  return (
    <div className="card" style={{ padding: 16 }}>
      <div style={sectionTitle}>{title}</div>
      <ListOrEmpty items={lifecycle.doneWhen} empty={empty} />
    </div>
  );
}

function FlightRecorderPanel({ lifecycle = {}, activeRun }) {
  const [raw, setRaw] = useState(false);
  return (
    <div className="card" style={{ padding: 16 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'center', marginBottom: 10 }}>
        <div style={sectionTitle}>FLIGHT RECORDER</div>
        <button onClick={() => setRaw((v) => !v)} style={tinyBtn}>{raw ? 'hide json' : 'raw json'}</button>
      </div>
      {raw ? (
        <pre className="mono" style={{ margin: 0, color: 'var(--text-dim)', fontSize: 11.5, lineHeight: 1.5, whiteSpace: 'pre-wrap' }}>{JSON.stringify(lifecycle, null, 2)}</pre>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {lifecycle.stateError && <Callout tone="warn" text={lifecycle.stateError} />}
          {activeRun && <Callout tone="run" text={`Active run ${activeRun.runId}: ${activeRun.currentTool || activeRun.lastEvent?.type || 'thinking'}`} />}
          <MiniBlock title="LATEST EVIDENCE" items={lifecycle.lastEvidence} empty="No evidence recorded yet." />
          <MiniBlock title="BLOCKERS" items={lifecycle.blockers} empty="No blockers recorded." danger />
          <div style={{ fontSize: 11.5, color: 'var(--text-faint)' }} className="mono">{lifecycle.updatedAt ? `updated ${relTime(lifecycle.updatedAt)}` : 'no update timestamp'} · {lifecycle.statePath || 'no state file'}</div>
        </div>
      )}
    </div>
  );
}

function MissionTimeline({ loop }) {
  const items = [];
  if (loop.activeRun) items.push({ kind: 'running', label: loop.activeRun.currentTool || loop.activeRun.lastEvent?.type || 'active run', when: loop.activeRun.startedAt, status: 'running' });
  if (loop.lastTriage) items.push({ kind: 'triage', label: loop.lastTriage.body || loop.lastTriage.verdict, when: loop.lastTriage.ts, status: loop.lastTriage.verdict });
  for (const run of loop.lastRuns || []) items.push({ kind: 'run', label: run.note || run.status, when: run.ts, status: run.status });
  if (!items.length) return null;
  return (
    <div className="card" style={{ padding: 16 }}>
      <div style={sectionTitle}>MISSION TIMELINE</div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 10 }}>
        {items.slice(0, 8).map((item, i) => (
          <div key={`${item.kind}-${i}`} style={{ display: 'grid', gridTemplateColumns: 'auto 1fr auto', gap: 10, alignItems: 'center', fontSize: 13, color: 'var(--text-dim)' }}>
            <StatusChip verdict={item.status} />
            <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{firstLine(item.label)}</span>
            <span style={{ color: 'var(--text-faint)', fontSize: 12 }}>{relTime(item.when)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function ScheduleControl({ loop, sched, onToggleSchedule, onRunNow }) {
  if (sched.external) {
    return (
      <div className="card" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
        <StatusHeader tone="neutral" label="EXTERNAL" title={`Runs in ${loop.spec.runtime}`} />
        <button onClick={onRunNow} style={secondaryBtn}>Run one-time check</button>
      </div>
    );
  }

  const inOrbit = !!sched.loaded;
  return (
    <div className="card" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
      <StatusHeader
        tone={inOrbit ? 'ok' : 'manual'}
        label={inOrbit ? 'IN ORBIT' : 'NOT SCHEDULED'}
        title={inOrbit ? `Automatic runs: ${loop.spec.cadence}` : 'Automatic runs are off'}
      />
      {inOrbit && loop.nextRuns?.[0] && (
        <div style={nextRunBox}>
          <span style={{ color: 'var(--text-faint)' }}>next run</span>
          <span className="mono tnum" style={{ color: 'var(--text)' }}>{relTime(loop.nextRuns[0])}</span>
        </div>
      )}
      <button onClick={onToggleSchedule} style={inOrbit ? dangerBtn : orbitBtn}>
        {inOrbit ? 'Stop orbit' : 'Launch into orbit'}
      </button>
      <button onClick={onRunNow} style={secondaryBtn}>Run one-time check</button>
    </div>
  );
}

function StatusHeader({ tone, label, title }) {
  const color = tone === 'ok' ? 'var(--ok)' : tone === 'manual' ? 'var(--warn)' : 'var(--text-dim)';
  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
        <span className="dot" style={{ width: 9, height: 9, background: color }} />
        <span className="mono" style={{ color, fontSize: 11, letterSpacing: 1.5 }}>{label}</span>
      </div>
      <div style={{ fontSize: 16, color: 'var(--text)', fontWeight: 700 }}>{title}</div>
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
  const active = !!sched.loaded;
  const rows = [
    ['draft plist', sched.draftExists],
    ['installed', sched.installed],
    ['loaded', sched.loaded],
  ];
  return (
    <div className="card" style={{ padding: 16, fontSize: 13 }}>
      <div style={{ fontSize: 11, letterSpacing: 1.5, color: 'var(--text-faint)', marginBottom: 10 }} className="mono">SCHEDULER ({runtime})</div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
        <span className="dot" style={{ width: 8, height: 8, background: active ? 'var(--ok)' : 'var(--text-faint)' }} />
        <span style={{ color: active ? 'var(--ok)' : 'var(--text-dim)', fontWeight: 700 }}>
          {active ? 'In orbit' : 'Manual only'}
        </span>
      </div>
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

function ListOrEmpty({ items, empty }) {
  if (!items?.length) return <div style={{ color: 'var(--text-faint)', fontSize: 13 }}>{empty}</div>;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 7, color: 'var(--text-dim)', fontSize: 13, lineHeight: 1.45 }}>
      {items.map((item, i) => <div key={i}>- {item}</div>)}
    </div>
  );
}

function MiniBlock({ title, items, empty, danger }) {
  return (
    <div>
      <div style={{ ...sectionTitle, marginBottom: 6, color: danger ? 'var(--action)' : 'var(--text-faint)' }}>{title}</div>
      <ListOrEmpty items={items} empty={empty} />
    </div>
  );
}

function Callout({ tone, text }) {
  const color = tone === 'warn' ? 'var(--warn)' : 'var(--accent)';
  return (
    <div style={{ border: `1px solid ${color}`, borderRadius: 10, padding: 10, color, fontSize: 12.5, lineHeight: 1.45 }}>
      {text}
    </div>
  );
}

function progressPercent(progress, status) {
  if (status === 'complete') return 1;
  if (!progress || progress.current == null || !progress.total) return null;
  return Math.max(0, Math.min(1, Number(progress.current) / Number(progress.total)));
}

function firstLine(text) {
  return String(text || '').split('\n').map((line) => line.replace(/^[-*\d.\s]+/, '').trim()).find(Boolean) || '';
}

const sectionTitle = { fontSize: 11, letterSpacing: 1.5, color: 'var(--text-faint)', marginBottom: 10, fontFamily: 'var(--font-mono)' };
const tinyBtn = { padding: '4px 9px', borderRadius: 8, border: '1px solid var(--hairline)', background: 'transparent', color: 'var(--text-dim)', fontSize: 11, cursor: 'pointer' };
const primaryBtn = { padding: '11px 16px', borderRadius: 10, border: 'none', background: 'var(--accent)', color: '#04121a', fontWeight: 700, fontSize: 14, cursor: 'pointer', width: '100%' };
const ghostBtn = { padding: '10px 16px', borderRadius: 10, border: '1px solid var(--hairline)', background: 'transparent', color: 'var(--text-dim)', fontSize: 13, cursor: 'pointer', width: '100%' };
const orbitBtn = { padding: '12px 16px', borderRadius: 10, border: 'none', background: 'var(--ok)', color: '#03140a', fontSize: 14, fontWeight: 800, cursor: 'pointer', width: '100%' };
const secondaryBtn = { padding: '10px 16px', borderRadius: 10, border: '1px solid var(--hairline)', background: 'transparent', color: 'var(--text-dim)', fontSize: 13, cursor: 'pointer', width: '100%' };
const dangerBtn = { padding: '10px 16px', borderRadius: 10, border: '1px solid var(--warn)', background: 'rgba(251,191,36,0.08)', color: 'var(--warn)', fontSize: 13, fontWeight: 700, cursor: 'pointer', width: '100%' };
const nextRunBox = { display: 'flex', justifyContent: 'space-between', padding: '8px 10px', border: '1px solid var(--hairline)', borderRadius: 8, fontSize: 13 };
