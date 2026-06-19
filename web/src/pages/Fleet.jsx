// Fleet.jsx - home cockpit: live 3D sky, mission inspector, and Flight Recorder.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useStore } from '../store.js';
import { api } from '../api.js';
import { useConfirm } from '../components/ConfirmDialog.jsx';
import Orrery3D from '../components/Orrery3D.jsx';
import DeparturesStrip from '../components/DeparturesStrip.jsx';
import { STATUS, StatusChip, relTime } from '../components/primitives.jsx';

export default function Fleet() {
  const { loops, kpis, error } = useStore();
  const confirm = useConfirm();
  const navigate = useNavigate();
  const killSwitch = kpis?.killSwitch;
  const [selectedKey, setSelectedKey] = useState(null);
  const [rosterMode, setRosterMode] = useState('all');
  const [clock, setClock] = useState(() => Date.now());
  const [mode, setMode] = useState('live');
  const nowDate = useMemo(() => new Date(clock), [clock]);
  const nowT = useMemo(() => fractionOfDay(nowDate), [nowDate]);
  const [reviewT, setReviewT] = useState(nowT);

  useEffect(() => {
    const id = setInterval(() => setClock(Date.now()), 15_000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    if (mode === 'live') setReviewT(nowT);
  }, [mode, nowT]);

  const timeline = useMemo(() => buildTimeline(loops, nowDate), [loops, nowDate]);
  const effectiveT = mode === 'live' ? nowT : reviewT;
  const statusAt = useCallback((loop, t = effectiveT) => statusAtTime(loop, t, timeline.events, mode), [effectiveT, mode, timeline.events]);
  const selectLoop = useCallback((loop) => setSelectedKey(keyFor(loop)), []);
  const preferred = useMemo(() => pickMission(loops, statusAt), [loops, statusAt]);
  const selected = loops.find((l) => keyFor(l) === selectedKey) || preferred;

  useEffect(() => {
    if (!loops.length) return;
    if (!selectedKey || !loops.some((l) => keyFor(l) === selectedKey)) setSelectedKey(keyFor(preferred));
  }, [loops, preferred, selectedKey]);

  async function toggleKill() {
    await confirm(api.killSwitch, [!killSwitch]);
  }

  if (error) return <ErrorState error={error} />;
  if (!loops.length) return <EmptyFleet />;

  return (
    <div style={shellStyle}>
      <section style={leftRailStyle}>
        <TimeStats loops={loops} kpis={kpis} timeline={timeline} effectiveT={effectiveT} statusAt={statusAt} mode={mode} />
        <Orrery3D
          loops={loops}
          killSwitch={killSwitch}
          selectedKey={selected ? keyFor(selected) : null}
          onSelect={selectLoop}
          effectiveT={effectiveT}
          mode={mode}
          statusAt={statusAt}
          runEvents={timeline.events}
        />
        <FlightRecorder
          loops={loops}
          selected={selected}
          mode={mode}
          setMode={setMode}
          reviewT={reviewT}
          setReviewT={setReviewT}
          nowT={nowT}
          effectiveT={effectiveT}
          timeline={timeline}
          statusAt={statusAt}
        />
      </section>
      <aside style={rightRailStyle}>
        <MissionInspector loop={selected} status={selected ? statusAt(selected) : 'idle'} onOpen={() => selected && navigate(`/loops/${selected.project}/${selected.name}`)} />
        <MissionRoster
          loops={loops}
          mode={rosterMode}
          selectedKey={selected ? keyFor(selected) : null}
          effectiveT={effectiveT}
          statusAt={statusAt}
          onMode={setRosterMode}
          onSelect={selectLoop}
        />
        <DeparturesStrip loops={loops} />
        <button onClick={toggleKill} className="card" style={{ padding: '10px 14px', textAlign: 'left', cursor: 'pointer', background: killSwitch ? 'rgba(248,113,113,0.08)' : 'var(--bg-raised)', color: killSwitch ? 'var(--action)' : 'var(--text-dim)', fontSize: 12.5 }}>
          {killSwitch ? 'Resume all loops' : 'Pause everything (kill switch)'}
        </button>
        <Legend />
      </aside>
    </div>
  );
}

function TimeStats({ loops, kpis, timeline, effectiveT, statusAt, mode }) {
  const ran = timeline.events.filter((event) => event.t <= effectiveT).length;
  const actions = loops.filter((loop) => ['action', 'blocked'].includes(normalizeStatus(statusAt(loop, effectiveT)))).length;
  const live = loops.filter((loop) => loop.scheduler?.loaded && !loop.disabled).length;
  const cost = timeline.events
    .filter((event) => event.t <= effectiveT && typeof event.cost === 'number')
    .reduce((sum, event) => sum + event.cost, 0);
  const cards = [
    { label: mode === 'live' ? 'in orbit' : 'in orbit then', value: `${live}/${loops.length}` },
    { label: `runs by ${timeLabel(effectiveT)}`, value: ran || kpis?.runsToday || 0 },
    { label: 'cost by then', value: `$${(cost || kpis?.costToday || 0).toFixed(2)}` },
    { label: 'needs you', value: actions || kpis?.actionsWaiting || 0, alert: actions > 0 || kpis?.actionsWaiting > 0 },
  ];
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 12 }}>
      {cards.map((item) => (
        <div key={item.label} className="card" style={{ padding: '14px 16px', minHeight: 72, background: 'linear-gradient(180deg, rgba(21,24,38,0.86), rgba(14,16,24,0.96))' }}>
          <div className="tnum" style={{ fontSize: 26, fontWeight: 850, color: item.alert ? 'var(--action)' : 'var(--text)' }}>{item.value}</div>
          <div className="mono" style={{ fontSize: 11, color: 'var(--text-faint)', letterSpacing: 0.6 }}>{item.label}</div>
        </div>
      ))}
    </div>
  );
}

function FlightRecorder({ loops, selected, mode, setMode, reviewT, setReviewT, nowT, effectiveT, timeline, statusAt }) {
  const trackRef = useRef(null);
  const [dragging, setDragging] = useState(false);
  const selectedEvents = selected ? timeline.events.filter((event) => event.loopKey === keyFor(selected)) : [];
  const selectedStatus = selected ? normalizeStatus(statusAt(selected, effectiveT)) : 'idle';
  const future = timeline.future.filter((event) => event.t >= nowT).slice(0, 5);
  const lanes = useMemo(() => {
    const projects = [...new Set(loops.map((loop) => loop.project))];
    return Object.fromEntries(projects.map((project, index) => [project, index % 4]));
  }, [loops]);

  useEffect(() => {
    if (!dragging) return undefined;
    const move = (event) => setFromClient(event.clientX);
    const up = () => setDragging(false);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
  }, [dragging]);

  function setFromClient(clientX) {
    const rect = trackRef.current?.getBoundingClientRect();
    if (!rect) return;
    const next = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    setReviewT(next);
    setMode(next >= nowT - 0.002 ? 'live' : 'review');
  }

  return (
    <div className="card" style={{ padding: 14, minHeight: 154, display: 'grid', gridTemplateColumns: '1fr 286px', gap: 14, background: 'linear-gradient(180deg, rgba(14,16,24,0.96), rgba(7,8,13,0.98))' }}>
      <div style={{ minWidth: 0 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'center', marginBottom: 12 }}>
          <div>
            <div className="mono" style={{ color: 'var(--text-faint)', fontSize: 10, letterSpacing: 1.7 }}>FLIGHT RECORDER</div>
            <div style={{ color: 'var(--text)', fontWeight: 850, marginTop: 4 }}>{mode === 'live' ? 'Live mission state' : `Reviewing ${timeLabel(effectiveT)}`}</div>
          </div>
          <div style={{ display: 'flex', gap: 6 }}>
            <button onClick={() => { setMode('live'); setReviewT(nowT); }} style={miniBtn(mode === 'live')}>Live</button>
            <button onClick={() => setMode('review')} style={miniBtn(mode === 'review')}>Review</button>
          </div>
        </div>
        <div
          ref={trackRef}
          onPointerDown={(event) => { setDragging(true); setFromClient(event.clientX); }}
          style={{ position: 'relative', height: 68, border: '1px solid var(--hairline)', borderRadius: 14, background: 'linear-gradient(90deg, rgba(86,211,255,0.05), rgba(167,139,250,0.04), rgba(251,191,36,0.05))', cursor: 'crosshair', overflow: 'hidden' }}
        >
          {[0, 0.25, 0.5, 0.75, 1].map((tick) => (
            <div key={tick} style={{ position: 'absolute', left: `${tick * 100}%`, top: 0, bottom: 0, width: 1, background: 'rgba(231,233,243,0.08)' }} />
          ))}
          {timeline.events.map((event) => (
            <Marker key={event.id} event={event} lane={lanes[event.project] || 0} selected={selected && event.loopKey === keyFor(selected)} />
          ))}
          {timeline.future.map((event) => (
            <Marker key={event.id} event={event} lane={lanes[event.project] || 0} future />
          ))}
          <div style={{ position: 'absolute', left: `${nowT * 100}%`, top: 8, bottom: 8, width: 1, background: 'var(--accent)', opacity: 0.55 }} />
          <div style={{ position: 'absolute', left: `${effectiveT * 100}%`, top: 0, bottom: 0, width: 2, background: mode === 'live' ? 'var(--ok)' : 'var(--text)', boxShadow: '0 0 18px rgba(86,211,255,0.45)' }} />
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-faint)', fontSize: 10, marginTop: 6 }} className="mono">
          <span>00:00</span><span>06:00</span><span>12:00</span><span>18:00</span><span>24:00</span>
        </div>
      </div>
      <div style={{ borderLeft: '1px solid var(--hairline)', paddingLeft: 14, minWidth: 0 }}>
        <div className="mono" style={{ color: 'var(--text-faint)', fontSize: 10, letterSpacing: 1.6 }}>SELECTED AT TIME</div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 9 }}>
          <span className={`dot ${dotClass(selectedStatus)}`} />
          <div style={{ fontWeight: 850, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{selected?.name || 'No mission selected'}</div>
        </div>
        <div style={{ color: 'var(--text-dim)', fontSize: 12, lineHeight: 1.4, marginTop: 8 }}>
          {selected?.lifecycle?.currentFocus || selected?.lifecycle?.mission || 'Select a body in the sky to inspect its state.'}
        </div>
        <div className="mono" style={{ color: 'var(--text-faint)', fontSize: 10, letterSpacing: 1.3, marginTop: 12 }}>RECENT SIGNALS</div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginTop: 6, maxHeight: 42, overflow: 'hidden' }}>
          {selectedEvents.slice(-2).map((event) => <div key={event.id} style={{ color: eventColor(event.status), fontSize: 12 }}>{timeLabel(event.t)} - {event.label}</div>)}
          {!selectedEvents.length && future.map((event) => <div key={event.id} style={{ color: 'var(--text-faint)', fontSize: 12 }}>{timeLabel(event.t)} - next {event.name}</div>)}
          {!selectedEvents.length && !future.length && <div style={{ color: 'var(--text-faint)', fontSize: 12 }}>No signals today yet.</div>}
        </div>
      </div>
    </div>
  );
}

function Marker({ event, lane, selected, future }) {
  const color = future ? 'var(--text-faint)' : eventColor(event.status);
  return (
    <span
      title={`${timeLabel(event.t)} ${event.name}`}
      style={{
        position: 'absolute',
        left: `calc(${event.t * 100}% - 4px)`,
        top: 11 + lane * 12,
        width: selected ? 11 : 8,
        height: selected ? 11 : 8,
        borderRadius: 999,
        border: future ? `1px dashed ${color}` : 'none',
        background: future ? 'transparent' : color,
        boxShadow: selected ? `0 0 0 4px color-mix(in srgb, ${color} 30%, transparent)` : 'none',
        opacity: future ? 0.72 : 0.95,
      }}
    />
  );
}

function MissionInspector({ loop, status, onOpen }) {
  if (!loop) return null;
  const lifecycle = loop.lifecycle || {};
  const normalized = normalizeStatus(status || lifecycle.status || loop.lastTriage?.verdict || 'idle');
  const color = eventColor(normalized);
  const progress = progressPercent(lifecycle.progress, lifecycle.status);
  const criteriaLabel = lifecycle.goalType === 'ongoing' ? 'Health criteria' : 'Completion criteria';
  return (
    <div className="card" style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 10, borderColor: color, background: 'linear-gradient(180deg, rgba(14,16,24,0.96), rgba(7,8,13,0.98))' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'start' }}>
        <div>
          <div style={{ fontSize: 11, letterSpacing: 1.5, color: 'var(--text-faint)', marginBottom: 7 }} className="mono">MISSION INSPECTOR</div>
          <div style={{ fontSize: 18, fontWeight: 850, lineHeight: 1.15 }}>{loop.name}</div>
          <div style={{ fontSize: 12, color: 'var(--text-faint)', marginTop: 3 }} className="mono">{loop.projectName} - {lifecycle.goalType || 'unknown'} - {loop.scheduler?.loaded ? 'orbit' : 'manual'}</div>
        </div>
        <StatusChip verdict={normalized} />
      </div>

      <div style={{ fontSize: 13, color: 'var(--text-dim)', lineHeight: 1.45, display: '-webkit-box', WebkitLineClamp: 4, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{lifecycle.mission || loop.spec.task || 'No mission recorded yet.'}</div>

      {lifecycle.goalType === 'finite' && (
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: 'var(--text-faint)', marginBottom: 6 }}>
            <span>{lifecycle.progress?.label || 'mission arc'}</span>
            <span className="mono tnum">{progress == null ? 'unknown' : `${Math.round(progress * 100)}%`}</span>
          </div>
          <div style={{ height: 8, borderRadius: 999, background: 'var(--mono-bg)', overflow: 'hidden', border: '1px solid var(--hairline)' }}>
            <div style={{ height: '100%', width: `${Math.round((progress ?? 0.06) * 100)}%`, background: color, boxShadow: `0 0 18px ${color}` }} />
          </div>
        </div>
      )}

      <LifecycleNote lifecycle={lifecycle} loop={loop} />
      {loop.activeRun && (
        <div style={{ padding: '9px 0', borderTop: '1px solid var(--hairline)', borderBottom: '1px solid var(--hairline)', color: 'var(--text-dim)', fontSize: 12.5 }}>
          <b style={{ color: 'var(--accent)' }}>Live now</b>
          <span className="mono"> - {loop.activeRun.currentTool || loop.activeRun.lastEvent?.type || 'thinking'} - {relTime(loop.activeRun.startedAt)}</span>
        </div>
      )}

      <InfoRow label="focus" value={lifecycle.currentFocus || 'No current focus recorded.'} />
      <InfoRow label="next" value={lifecycle.nextBestAction || 'No next action recorded.'} />
      {lifecycle.blockers?.length > 0 && <Bullets label="blockers" items={lifecycle.blockers} color="var(--action)" />}
      {lifecycle.lastEvidence?.length > 0 && <Bullets label="latest evidence" items={lifecycle.lastEvidence.slice(-3)} />}
      {lifecycle.doneWhen?.length > 0 && <Bullets label={criteriaLabel} items={lifecycle.doneWhen.slice(0, 3)} />}

      <button onClick={onOpen} style={{ padding: '10px 14px', borderRadius: 10, border: '1px solid var(--hairline)', background: 'transparent', color: 'var(--text)', fontWeight: 750, cursor: 'pointer' }}>
        Open mission detail
      </button>
    </div>
  );
}

function LifecycleNote({ lifecycle, loop }) {
  const notes = [];
  if (lifecycle.source === 'inferred') notes.push('Inferred until this loop writes its Flight Recorder file.');
  if (lifecycle.status === 'stale') notes.push(`Last update is old for its cadence${lifecycle.updatedAt ? ` (${relTime(lifecycle.updatedAt)})` : ''}.`);
  if (!loop.scheduler?.loaded && loop.spec.runtime === 'launchd') notes.push('Manual until launched into orbit.');
  if (!notes.length) return null;
  return (
    <div style={{ border: '1px solid var(--hairline)', borderRadius: 10, padding: '8px 9px', color: 'var(--text-faint)', fontSize: 12, lineHeight: 1.35 }}>
      {notes.map((note, i) => <div key={i}>- {note}</div>)}
    </div>
  );
}

function MissionRoster({ loops, mode, selectedKey, effectiveT, statusAt, onMode, onSelect }) {
  const filtered = sortMissions(loops, statusAt, effectiveT).filter((loop) => {
    const status = normalizeStatus(statusAt(loop, effectiveT));
    if (mode === 'finite') return loop.lifecycle?.goalType === 'finite';
    if (mode === 'ongoing') return loop.lifecycle?.goalType === 'ongoing';
    if (mode === 'attention') return ['action', 'blocked', 'warn', 'stale'].includes(status);
    return true;
  });
  return (
    <div className="card" style={{ padding: 10 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, marginBottom: 10 }}>
        <div className="mono" style={{ fontSize: 11, letterSpacing: 1.5, color: 'var(--text-faint)' }}>MISSION ROSTER</div>
        <div style={{ display: 'flex', gap: 4 }}>
          {[
            ['all', 'All'],
            ['finite', 'Finite'],
            ['ongoing', 'Ongoing'],
            ['attention', 'Needs'],
          ].map(([key, label]) => (
            <button key={key} onClick={() => onMode(key)} style={modeBtn(mode === key)}>{label}</button>
          ))}
        </div>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 236, overflow: 'auto', paddingRight: 2 }}>
        {filtered.map((loop) => {
          const status = normalizeStatus(statusAt(loop, effectiveT));
          const s = STATUS[status] || STATUS.disabled;
          const selected = selectedKey === keyFor(loop);
          return (
            <button key={keyFor(loop)} onClick={() => onSelect(loop)} style={rosterRow(selected, eventColor(status))}>
              <span className={`dot ${dotClass(status)}`} style={{ width: 8, height: 8 }} />
              <span style={{ minWidth: 0, textAlign: 'left' }}>
                <span style={{ display: 'block', color: 'var(--text)', fontWeight: 750, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{loop.name}</span>
                <span className="mono" style={{ display: 'block', color: 'var(--text-faint)', fontSize: 11, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {loop.projectName} - {loop.lifecycle?.goalType || 'unknown'} - {loop.scheduler?.loaded ? 'in orbit' : 'manual'}
                </span>
              </span>
              <span className="mono" style={{ marginLeft: 'auto', color: s.color || eventColor(status), fontSize: 11 }}>{s.label || status}</span>
            </button>
          );
        })}
        {!filtered.length && <div style={{ color: 'var(--text-faint)', fontSize: 12, padding: 8 }}>Nothing in this filter.</div>}
      </div>
    </div>
  );
}

function InfoRow({ label, value }) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: '64px 1fr', gap: 10, fontSize: 12.5, lineHeight: 1.45 }}>
      <span className="mono" style={{ color: 'var(--text-faint)' }}>{label}</span>
      <span style={{ color: 'var(--text-dim)' }}>{value}</span>
    </div>
  );
}

function Bullets({ label, items, color = 'var(--text-dim)' }) {
  return (
    <div>
      <div className="mono" style={{ fontSize: 11, color: 'var(--text-faint)', letterSpacing: 1.2, marginBottom: 6 }}>{label.toUpperCase()}</div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 4, color, fontSize: 12.5, lineHeight: 1.45 }}>
        {items.map((item, i) => <div key={i}>- {item}</div>)}
      </div>
    </div>
  );
}

function Legend() {
  return (
    <details className="card" style={{ padding: '10px 14px', fontSize: 12, color: 'var(--text-dim)', lineHeight: 1.8 }}>
      <summary style={{ cursor: 'pointer', listStyle: 'none', display: 'flex', justifyContent: 'space-between', gap: 10, alignItems: 'center' }}>
        <span style={{ fontSize: 11, letterSpacing: 1.5, color: 'var(--text-faint)' }} className="mono">READING THE SKY</span>
        <span style={{ color: 'var(--text-faint)' }}>legend</span>
      </summary>
      <div style={{ marginTop: 10 }}>
        <div>- drag the sky to rotate the fleet, scroll to zoom</div>
        <div>- a planet is a project; moons are loops</div>
        <div>- finite loops show mission progress arcs; completed ones dock near their project</div>
        <div>- ongoing loops pulse like health monitors</div>
        <div>- the Flight Recorder scrubber lets you review state earlier in the day</div>
        <div>- green is healthy, amber is stale or warning, red needs you</div>
      </div>
    </details>
  );
}

function buildTimeline(loops, now) {
  const events = [];
  const future = [];
  const day = localDay(now);
  for (const loop of loops) {
    for (const run of [...(loop.lastRuns || [])].reverse()) {
      const ts = parseDate(run.ts);
      if (!ts || localDay(ts) !== day) continue;
      events.push({
        id: `run-${keyFor(loop)}-${run.ts}-${run.status}`,
        loopKey: keyFor(loop),
        project: loop.project,
        name: loop.name,
        t: fractionOfDay(ts),
        status: normalizeRunStatus(run.status),
        label: run.note || run.status || 'run',
        cost: run.cost_usd,
      });
    }
    for (const iso of (loop.nextRuns || []).slice(0, 3)) {
      const ts = parseDate(iso);
      if (!ts || localDay(ts) !== day) continue;
      future.push({
        id: `next-${keyFor(loop)}-${iso}`,
        loopKey: keyFor(loop),
        project: loop.project,
        name: loop.name,
        t: fractionOfDay(ts),
        status: 'idle',
      });
    }
  }
  events.sort((a, b) => a.t - b.t);
  future.sort((a, b) => a.t - b.t);
  return { events, future };
}

function statusAtTime(loop, t, events, mode) {
  if (mode === 'live' && loop.activeRun) return 'running';
  if (loop.disabled) return 'paused';
  const lifecycle = normalizeStatus(loop.lifecycle?.status || loop.lastTriage?.verdict || 'idle');
  if (lifecycle === 'complete' || lifecycle === 'blocked' || lifecycle === 'action') return lifecycle;
  const key = keyFor(loop);
  const event = events.filter((e) => e.loopKey === key && e.t <= t).at(-1);
  if (event) return event.status;
  if (mode === 'live' && lifecycle !== 'idle') return lifecycle;
  return loop.scheduler?.loaded ? 'healthy' : 'idle';
}

function pickMission(loops, statusAt) {
  return loops.find((l) => l.activeRun)
    || loops.find((l) => ['action', 'blocked'].includes(normalizeStatus(statusAt(l))))
    || loops.find((l) => l.lifecycle?.goalType === 'finite' && normalizeStatus(statusAt(l)) !== 'complete')
    || loops.find((l) => ['warn', 'stale'].includes(normalizeStatus(statusAt(l))))
    || loops[0];
}

function sortMissions(loops, statusAt, effectiveT) {
  const weight = (loop) => {
    const st = normalizeStatus(statusAt(loop, effectiveT));
    if (loop.activeRun || st === 'running') return 0;
    if (['action', 'blocked'].includes(st)) return 1;
    if (loop.lifecycle?.goalType === 'finite' && st !== 'complete') return 2;
    if (['warn', 'stale'].includes(st)) return 3;
    if (st === 'complete') return 5;
    return 4;
  };
  return [...loops].sort((a, b) => weight(a) - weight(b) || a.projectName.localeCompare(b.projectName) || a.name.localeCompare(b.name));
}

function keyFor(loop) { return `${loop.project}:${loop.name}`; }

function progressPercent(progress, status) {
  if (status === 'complete') return 1;
  if (!progress || progress.current == null || !progress.total) return null;
  return Math.max(0, Math.min(1, Number(progress.current) / Number(progress.total)));
}

function parseDate(value) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function localDay(date) {
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
}

function fractionOfDay(date) {
  return (date.getHours() * 3600 + date.getMinutes() * 60 + date.getSeconds()) / 86400;
}

function timeLabel(fraction) {
  const total = Math.max(0, Math.min(86399, Math.round(fraction * 86400)));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function normalizeRunStatus(status) {
  const raw = String(status || '').toLowerCase();
  if (raw === 'ok') return 'healthy';
  if (raw === 'warn' || raw === 'timeout' || raw === 'skipped') return 'warn';
  if (raw === 'fail' || raw === 'action') return 'action';
  return normalizeStatus(raw);
}

function normalizeStatus(status) {
  const raw = String(status || 'idle').toLowerCase();
  if (raw === 'ok' || raw === 'healthy') return 'healthy';
  if (raw === 'fail' || raw === 'timeout' || raw === 'needs') return 'action';
  if (['idle', 'running', 'progress', 'warn', 'action', 'blocked', 'complete', 'stale', 'paused'].includes(raw)) return raw;
  return 'idle';
}

function eventColor(status) {
  const st = normalizeStatus(status);
  if (st === 'healthy') return 'var(--ok)';
  if (st === 'running' || st === 'progress') return 'var(--accent)';
  if (st === 'warn' || st === 'stale') return 'var(--warn)';
  if (st === 'action' || st === 'blocked') return 'var(--action)';
  if (st === 'complete') return 'var(--text)';
  return 'var(--disabled)';
}

function dotClass(status) {
  const st = normalizeStatus(status);
  if (st === 'healthy' || st === 'complete') return 'dot-ok';
  if (st === 'running' || st === 'progress') return 'dot-running';
  if (st === 'warn' || st === 'stale') return 'dot-warn';
  if (st === 'action' || st === 'blocked') return 'dot-action';
  return 'dot-disabled';
}

function modeBtn(active) {
  return {
    padding: '4px 7px',
    borderRadius: 8,
    border: '1px solid var(--hairline)',
    background: active ? 'var(--bg-overlay)' : 'transparent',
    color: active ? 'var(--text)' : 'var(--text-faint)',
    fontSize: 11,
    cursor: 'pointer',
  };
}

function miniBtn(active) {
  return {
    border: '1px solid var(--hairline)',
    borderRadius: 999,
    padding: '6px 10px',
    background: active ? 'var(--accent)' : 'transparent',
    color: active ? '#04121a' : 'var(--text-dim)',
    fontWeight: 800,
    fontSize: 12,
    cursor: 'pointer',
  };
}

function rosterRow(selected, color) {
  return {
    display: 'grid',
    gridTemplateColumns: 'auto minmax(0,1fr) auto',
    gap: 9,
    alignItems: 'center',
    width: '100%',
    border: `1px solid ${selected ? color : 'var(--hairline)'}`,
    background: selected ? 'rgba(86,211,255,0.07)' : 'transparent',
    borderRadius: 10,
    padding: '8px 9px',
    cursor: 'pointer',
  };
}

function EmptyFleet() {
  const navigate = useNavigate();
  return (
    <div className="card" style={{ padding: 60, textAlign: 'center' }}>
      <div style={{ fontSize: 22, fontWeight: 700, marginBottom: 8 }}>An empty sky.</div>
      <div style={{ color: 'var(--text-dim)', marginBottom: 20, maxWidth: 460, marginInline: 'auto' }}>
        No loops yet. Point Orrery at a project and it reads the real code before suggesting automation.
      </div>
      <button onClick={() => navigate('/understand')} style={{ padding: '11px 20px', borderRadius: 10, border: 'none', background: 'var(--accent)', color: '#04121a', fontWeight: 700, cursor: 'pointer', fontSize: 14 }}>Understand a project</button>
    </div>
  );
}

function ErrorState({ error }) {
  const isAuth = error?.status === 401;
  return (
    <div className="card" style={{ padding: 40, textAlign: 'center' }}>
      <div style={{ fontSize: 18, fontWeight: 700, color: 'var(--action)', marginBottom: 8 }}>{isAuth ? 'Not authorized' : 'Could not reach the fleet'}</div>
      <div style={{ color: 'var(--text-dim)' }} className="mono">{isAuth ? 'Restart Orrery and open the URL it prints (the token lives in the link).' : String(error?.message || error)}</div>
    </div>
  );
}

const shellStyle = {
  display: 'flex',
  height: '100%',
  minHeight: 0,
  overflow: 'hidden',
  background: 'radial-gradient(circle at 50% 40%, rgba(86,211,255,0.07), transparent 44%), #05060f',
};

const leftRailStyle = {
  flex: 1,
  minWidth: 0,
  display: 'flex',
  flexDirection: 'column',
  gap: 14,
  padding: '22px 18px 22px 28px',
};

const rightRailStyle = {
  width: 374,
  flex: '0 0 374px',
  display: 'flex',
  flexDirection: 'column',
  gap: 14,
  padding: '22px 28px 22px 0',
  overflowY: 'auto',
};
