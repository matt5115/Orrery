// Orrery.jsx — the centerpiece. Your machine is the star; each project a planet;
// each loop a satellite orbiting it. Orbital mechanics ARE the schedule: a
// satellite sweeps toward the run meridian (12 o'clock) and fires when it
// crosses. Trust tier = orbit radius band. Status = satellite glow. ACTION =
// a beacon flare pinned at the meridian. Kill switch = the star goes dark.
//
// Positions are computed every animation frame from the real clock + each loop's
// nextRuns + cadence period, so the sky is always telling the truth.

import { useRef, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { RISK, STATUS } from './primitives.jsx';

const TIER_RADIUS = { 'read-only': 34, 'draft-local': 52, 'draft-pr': 70 };

function statusOf(loop) {
  if (loop.disabled) return 'disabled';
  const v = loop.lastTriage?.verdict;
  if (v) return v;
  const r = loop.lastRuns?.[0]?.status;
  return r || 'ok';
}

export default function Orrery({ loops, killSwitch, width = 880, height = 560 }) {
  const navigate = useNavigate();
  const rafRef = useRef();
  const svgRef = useRef();
  const [hover, setHover] = useState(null);

  // Group loops by project -> planets around the star.
  const planets = useMemo(() => {
    const byProject = {};
    for (const l of loops) (byProject[l.project] ||= { id: l.project, name: l.projectName, loops: [] }).loops.push(l);
    const arr = Object.values(byProject);
    const cx = width / 2;
    const cy = height / 2;
    const ringR = Math.min(width, height) * 0.32;
    return arr.map((p, i) => {
      const a = (i / Math.max(1, arr.length)) * Math.PI * 2 - Math.PI / 2;
      return { ...p, x: cx + ringR * Math.cos(a), y: cy + ringR * Math.sin(a), size: 8 + Math.min(p.loops.length, 6) * 1.6 };
    });
  }, [loops, width, height]);

  // Per-frame motion: set transform on each satellite from the live clock.
  useEffect(() => {
    if (killSwitch) return;
    const tick = () => {
      const now = Date.now();
      for (const p of planets) {
        for (const l of p.loops) {
          const el = svgRef.current?.querySelector(`#sat-${cssId(p.id, l.name)}`);
          if (!el) continue;
          const r = TIER_RADIUS[l.spec.risk] ?? 34;
          const inOrbit = !l.disabled && l.scheduler?.loaded;
          const period = l.cadenceModel?.periodMs;
          const next = l.nextRuns?.[0] ? new Date(l.nextRuns[0]).getTime() : null;
          let theta;
          if (!inOrbit || !period || !next) {
            theta = Math.PI / 2; // manual loops rest at the bottom
          } else {
            const remaining = ((next - now) % period + period) % period;
            const frac = remaining / period; // 0 at firing
            theta = -Math.PI / 2 + frac * Math.PI * 2; // ascend to the top meridian
          }
          const x = p.x + r * Math.cos(theta);
          const y = p.y + r * Math.sin(theta);
          el.setAttribute('transform', `translate(${x.toFixed(2)} ${y.toFixed(2)})`);
          // near-meridian brightening (about to fire)
          const near = Math.abs(((theta + Math.PI / 2) % (Math.PI * 2)));
          el.style.opacity = near < 0.25 || near > Math.PI * 2 - 0.25 ? 1 : 0.92;
        }
      }
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafRef.current);
  }, [planets, killSwitch]);

  const cx = width / 2;
  const cy = height / 2;

  return (
    <div style={{ position: 'relative' }}>
      <svg ref={svgRef} viewBox={`0 0 ${width} ${height}`} width="100%" style={{ display: 'block' }}>
        <defs>
          <radialGradient id="star" cx="50%" cy="50%">
            <stop offset="0%" stopColor={killSwitch ? '#3a3f52' : '#bfecff'} />
            <stop offset="55%" stopColor={killSwitch ? '#2a2f42' : 'var(--accent)'} />
            <stop offset="100%" stopColor="transparent" />
          </radialGradient>
        </defs>

        {/* run meridian — the firing line at 12 o'clock through the star */}
        <line x1={cx} y1={cy} x2={cx} y2={28} stroke="var(--accent)" strokeWidth="1" strokeDasharray="2 5" opacity={killSwitch ? 0.15 : 0.5} />
        <text x={cx} y={20} textAnchor="middle" fontSize="10" fill="var(--text-faint)" className="mono">RUN MERIDIAN</text>

        {/* the star */}
        <circle cx={cx} cy={cy} r="46" fill="url(#star)" opacity={killSwitch ? 0.4 : 0.9} />
        <circle cx={cx} cy={cy} r="7" fill={killSwitch ? 'var(--disabled)' : '#eaffff'} />

        {planets.map((p) => (
          <g key={p.id}>
            {/* faint link star -> planet */}
            <line x1={cx} y1={cy} x2={p.x} y2={p.y} stroke="var(--hairline)" strokeWidth="1" opacity="0.4" />
            {/* trust-tier orbit rings */}
            {p.loops.map((l) => (
              <circle key={`orbit-${l.name}`} cx={p.x} cy={p.y} r={TIER_RADIUS[l.spec.risk] ?? 34}
                fill="none" stroke={RISK[l.spec.risk]?.color || 'var(--hairline)'}
                strokeWidth="1" strokeDasharray={l.disabled || !l.scheduler?.loaded ? '3 4' : 'none'} opacity={l.disabled || !l.scheduler?.loaded ? 0.18 : 0.16} />
            ))}
            {/* planet */}
            <circle cx={p.x} cy={p.y} r={p.size} fill="var(--bg-overlay)" stroke="var(--hairline)" strokeWidth="1.5" />
            <text x={p.x} y={p.y + p.size + 14} textAnchor="middle" fontSize="11" fill="var(--text-dim)">{p.name}</text>

            {/* satellites */}
            {p.loops.map((l) => {
              const st = statusOf(l);
              const color = (STATUS[st] || STATUS.disabled).color;
              const isAction = st === 'ACTION';
              const inOrbit = !l.disabled && l.scheduler?.loaded;
              return (
                <g key={l.name} id={`sat-${cssId(p.id, l.name)}`} style={{ cursor: 'pointer' }}
                  onClick={() => navigate(`/loops/${l.project}/${l.name}`)}
                  onMouseEnter={() => setHover({ l, color })}
                  onMouseLeave={() => setHover(null)}>
                  {isAction && <circle r="11" fill={color} opacity="0.5" style={{ animation: 'pulse-flare 1.6s ease-in-out infinite' }} />}
                  <circle r="5.5" fill={color} opacity={inOrbit ? 0.22 : 0.12} />
                  <circle r="3.2" fill={l.disabled ? 'var(--disabled)' : color} opacity={inOrbit ? 1 : 0.55} />
                  {l.trust?.promotable && <circle r="8" fill="none" stroke="var(--accent)" strokeWidth="1" strokeDasharray="1 3" />}
                </g>
              );
            })}
          </g>
        ))}
      </svg>

      {hover && (
        <div style={{ position: 'absolute', left: 12, bottom: 12, pointerEvents: 'none' }} className="card">
          <div style={{ padding: '10px 13px' }}>
            <div style={{ fontWeight: 600, fontSize: 13.5 }}>{hover.l.name}</div>
            <div style={{ fontSize: 12, color: 'var(--text-dim)' }} className="mono">
              {hover.l.projectName} · {hover.l.spec.cadence} · {hover.l.spec.risk}
            </div>
            <div style={{ fontSize: 12, color: hover.color, marginTop: 3 }}>
              {hover.l.scheduler?.loaded ? (hover.l.lastTriage ? `${hover.l.lastTriage.verdict} — ${hover.l.lastTriage.ts}` : 'in orbit') : 'manual only'}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function cssId(project, name) { return `${project}-${name}`.replace(/[^a-z0-9-]/gi, '_'); }
