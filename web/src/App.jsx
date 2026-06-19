// App.jsx — shell: top nav, routes, connection indicator.

import { Routes, Route, NavLink, useLocation } from 'react-router-dom';
import { useStore } from './store.js';
import Fleet from './pages/Fleet.jsx';
import LoopDetail from './pages/LoopDetail.jsx';
import Triage from './pages/Triage.jsx';
import Understand from './pages/Understand.jsx';

export default function App() {
  const { connected, kpis, error } = useStore();
  const location = useLocation();
  const actions = kpis?.actionsWaiting || 0;
  const status = connectionLabel(connected, error);
  const isFleet = location.pathname === '/';
  return (
    <div style={{ minHeight: '100vh', height: isFleet ? '100vh' : undefined, overflow: isFleet ? 'hidden' : undefined }}>
      <header style={{ display: 'flex', alignItems: 'center', gap: 24, height: 57, padding: '0 28px', borderBottom: '1px solid var(--hairline)', position: 'sticky', top: 0, background: 'color-mix(in srgb, var(--bg) 88%, transparent)', backdropFilter: 'blur(8px)', zIndex: 50 }}>
        <NavLink to="/" style={{ display: 'flex', alignItems: 'center', gap: 9, fontWeight: 700, fontSize: 16 }}>
          <Mark /> Orrery
        </NavLink>
        <nav style={{ display: 'flex', gap: 4, marginLeft: 8 }}>
          <Tab to="/" label="Fleet" />
          <Tab to="/understand" label="Understand" />
          <Tab to="/triage" label="Triage" badge={actions} />
        </nav>
        <div title={error?.message || ''} style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: 'var(--text-faint)' }}>
          <span className="dot" style={{ width: 7, height: 7, background: connected ? 'var(--ok)' : 'var(--disabled)' }} />
          {status}
        </div>
      </header>
      <main style={isFleet ? { height: 'calc(100vh - 57px)', overflow: 'hidden' } : { padding: '28px', maxWidth: 1280, margin: '0 auto' }}>
        <Routes>
          <Route path="/" element={<Fleet />} />
          <Route path="/understand" element={<Understand />} />
          <Route path="/understand/:project" element={<Understand />} />
          <Route path="/loops/:project/:name" element={<LoopDetail />} />
          <Route path="/triage" element={<Triage />} />
        </Routes>
      </main>
    </div>
  );
}

function connectionLabel(connected, error) {
  if (connected) return 'live';
  if (!error) return 'connecting…';
  if (error.status === 401) return 'signed out';
  if (error.status === 403) return 'blocked';
  return 'offline';
}

function Tab({ to, label, badge }) {
  return (
    <NavLink to={to} end style={({ isActive }) => ({ padding: '7px 14px', borderRadius: 9, fontSize: 14, color: isActive ? 'var(--text)' : 'var(--text-dim)', background: isActive ? 'var(--bg-overlay)' : 'transparent', display: 'flex', alignItems: 'center', gap: 7 })}>
      {label}
      {badge > 0 && <span style={{ background: 'var(--action)', color: '#1a0606', borderRadius: 999, padding: '0 7px', fontSize: 11, fontWeight: 700 }}>{badge}</span>}
    </NavLink>
  );
}

function Mark() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none">
      <circle cx="12" cy="12" r="2.4" fill="var(--accent)" />
      <circle cx="12" cy="12" r="6" stroke="var(--accent)" strokeWidth="1" opacity="0.5" />
      <circle cx="12" cy="12" r="9.5" stroke="var(--text-faint)" strokeWidth="1" opacity="0.4" />
      <circle cx="18" cy="12" r="1.4" fill="var(--ok)" />
      <circle cx="6.5" cy="9" r="1.1" fill="var(--warn)" />
    </svg>
  );
}
