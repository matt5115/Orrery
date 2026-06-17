// DeparturesStrip.jsx — the functional backstop that keeps the art honest. A
// split-flap "next runs" board: which loops fire next, exact times. Always
// glanceable, and the board-view fallback below 1024px.

import { useNavigate } from 'react-router-dom';
import { fmtTime, STATUS } from './primitives.jsx';

export default function DeparturesStrip({ loops }) {
  const navigate = useNavigate();
  const upcoming = loops
    .filter((l) => !l.disabled && l.scheduler?.loaded && l.nextRuns?.[0])
    .map((l) => ({ l, t: new Date(l.nextRuns[0]).getTime() }))
    .sort((a, b) => a.t - b.t)
    .slice(0, 8);

  if (!upcoming.length) {
    return (
      <div className="card" style={{ padding: '12px 16px' }}>
        <div style={{ fontSize: 11, letterSpacing: 1.5, color: 'var(--text-faint)', marginBottom: 8 }} className="mono">NEXT DEPARTURES</div>
        <div style={{ color: 'var(--text-faint)', fontSize: 13 }}>No loops in orbit.</div>
      </div>
    );
  }

  return (
    <div className="card" style={{ padding: '12px 16px' }}>
      <div style={{ fontSize: 11, letterSpacing: 1.5, color: 'var(--text-faint)', marginBottom: 10 }} className="mono">NEXT DEPARTURES</div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
        {upcoming.map(({ l }) => {
          const st = l.lastTriage?.verdict || l.lastRuns?.[0]?.status || 'ok';
          return (
            <div key={`${l.project}-${l.name}`} onClick={() => navigate(`/loops/${l.project}/${l.name}`)}
              style={{ display: 'grid', gridTemplateColumns: '92px 1fr auto', gap: 12, alignItems: 'center', padding: '7px 8px', borderRadius: 8, cursor: 'pointer', fontSize: 13 }}
              className="dep-row">
              <span className="mono tnum" style={{ color: 'var(--accent)' }}>{fmtTime(l.nextRuns[0])}</span>
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                <span style={{ fontWeight: 600 }}>{l.name}</span>
                <span style={{ color: 'var(--text-faint)', marginLeft: 8 }} className="mono">{l.projectName}</span>
              </span>
              <span className="dot" style={{ background: (STATUS[st] || STATUS.disabled).color, width: 7, height: 7 }} />
            </div>
          );
        })}
      </div>
      <style>{`.dep-row:hover{background:var(--bg-overlay)}`}</style>
    </div>
  );
}
