// KpiStrip.jsx — glanceable fleet vitals across the top of the Fleet screen.

export default function KpiStrip({ kpis }) {
  if (!kpis) return null;
  const items = [
    { label: 'loops live', value: `${kpis.loopsLive}/${kpis.loopsTotal}` },
    { label: 'runs today', value: kpis.runsToday },
    { label: 'cost today', value: kpis.costToday ? `$${kpis.costToday.toFixed(2)}` : '$0.00' },
    { label: 'actions waiting', value: kpis.actionsWaiting, alert: kpis.actionsWaiting > 0 },
  ];
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12 }}>
      {items.map((it) => (
        <div key={it.label} className="card" style={{ padding: '14px 16px' }}>
          <div className="tnum" style={{ fontSize: 26, fontWeight: 700, color: it.alert ? 'var(--action)' : 'var(--text)' }}>{it.value}</div>
          <div style={{ fontSize: 12, color: 'var(--text-faint)', letterSpacing: 0.4 }}>{it.label}</div>
        </div>
      ))}
    </div>
  );
}
