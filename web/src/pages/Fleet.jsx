// Fleet.jsx — home + showpiece: the Orrery, KPI strip, departures, kill switch.

import { useNavigate } from 'react-router-dom';
import { useStore } from '../store.js';
import { api } from '../api.js';
import { useConfirm } from '../components/ConfirmDialog.jsx';
import Orrery from '../components/Orrery.jsx';
import KpiStrip from '../components/KpiStrip.jsx';
import DeparturesStrip from '../components/DeparturesStrip.jsx';

export default function Fleet() {
  const { loops, kpis, error } = useStore();
  const confirm = useConfirm();
  const killSwitch = kpis?.killSwitch;

  async function toggleKill() {
    await confirm(api.killSwitch, [!killSwitch]);
  }

  if (error) return <ErrorState error={error} />;
  if (!loops.length) return <EmptyFleet />;

  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) 320px', gap: 20, alignItems: 'start' }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <KpiStrip kpis={kpis} />
        <div className="card" style={{ padding: 8, position: 'relative' }}>
          {killSwitch && (
            <div style={{ position: 'absolute', top: 14, left: 16, zIndex: 2, fontSize: 12, color: 'var(--action)', fontWeight: 600 }} className="mono">
              ALL LOOPS PAUSED
            </div>
          )}
          <Orrery loops={loops} killSwitch={killSwitch} />
        </div>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <DeparturesStrip loops={loops} />
        <button onClick={toggleKill} className="card" style={{ padding: '12px 16px', textAlign: 'left', cursor: 'pointer', background: killSwitch ? 'rgba(248,113,113,0.08)' : 'var(--bg-raised)', color: killSwitch ? 'var(--action)' : 'var(--text-dim)', fontSize: 13 }}>
          {killSwitch ? '▶  Resume all loops' : '⏸  Pause everything (kill switch)'}
        </button>
        <Legend />
      </div>
    </div>
  );
}

function Legend() {
  return (
    <div className="card" style={{ padding: '14px 16px', fontSize: 12, color: 'var(--text-dim)', lineHeight: 1.9 }}>
      <div style={{ fontSize: 11, letterSpacing: 1.5, color: 'var(--text-faint)', marginBottom: 8 }} className="mono">READING THE SKY</div>
      <div>· a <b style={{ color: 'var(--text)' }}>satellite</b> is a loop; it fires as it crosses the meridian</div>
      <div>· <b style={{ color: 'var(--ok)' }}>solid</b> satellites are in orbit; dim dashed ones are manual only</div>
      <div>· <b style={{ color: 'var(--text)' }}>orbit width</b> = trust tier (earned)</div>
      <div>· <b style={{ color: 'var(--ok)' }}>green</b> ok · <b style={{ color: 'var(--warn)' }}>amber</b> warn · <b style={{ color: 'var(--action)' }}>red</b> needs you</div>
      <div>· a dashed cyan ring = <b style={{ color: 'var(--accent)' }}>ready to promote</b></div>
    </div>
  );
}

function EmptyFleet() {
  const navigate = useNavigate();
  return (
    <div className="card" style={{ padding: 60, textAlign: 'center' }}>
      <div style={{ fontSize: 22, fontWeight: 700, marginBottom: 8 }}>An empty sky.</div>
      <div style={{ color: 'var(--text-dim)', marginBottom: 20, maxWidth: 460, marginInline: 'auto' }}>
        No loops yet. Point Orrery at a project — it reads the real code and explains what it is, in plain English, before suggesting any automation.
      </div>
      <button onClick={() => navigate('/understand')} style={{ padding: '11px 20px', borderRadius: 10, border: 'none', background: 'var(--accent)', color: '#04121a', fontWeight: 700, cursor: 'pointer', fontSize: 14 }}>Understand a project →</button>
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
