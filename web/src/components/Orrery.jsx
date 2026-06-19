// Orrery.jsx — the centerpiece. Your machine is the star; each project a planet;
// each loop a satellite orbiting it. Orbital mechanics ARE the schedule: a
// satellite sweeps toward the run meridian (12 o'clock) and fires when it
// crosses. Trust tier = orbit radius band. Status = satellite glow. ACTION =
// a beacon flare pinned at the meridian. Kill switch = the star goes dark.
//
// Positions are computed every animation frame from the real clock + each loop's
// nextRuns + cadence period, so the sky is always telling the truth.

import React, { useRef, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { RISK, STATUS } from './primitives.jsx';

const TIER_RADIUS = { 'read-only': 34, 'draft-local': 52, 'draft-pr': 70 };

function loopKey(loop) { return `${loop.project}:${loop.name}`; }

function statusOf(loop) {
  if (loop.disabled) return 'disabled';
  if (loop.activeRun) return 'running';
  if (loop.lifecycle?.status) return loop.lifecycle.status;
  const v = loop.lastTriage?.verdict;
  if (v) return v;
  const r = loop.lastRuns?.[0]?.status;
  return r || 'ok';
}

function progressRatio(loop) {
  const p = loop.lifecycle?.progress;
  if (!p || p.current == null || !p.total) return loop.lifecycle?.status === 'complete' ? 1 : 0;
  return Math.max(0, Math.min(1, Number(p.current) / Number(p.total)));
}

export default function Orrery({ loops, killSwitch, selectedKey, onSelect, width = 880, height = 560 }) {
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
    const tick = () => {
      const now = Date.now();
      for (const p of planets) {
        for (const l of p.loops) {
          const el = svgRef.current?.querySelector(`#sat-${cssId(p.id, l.name)}`);
          if (!el) continue;
          const completeDock = l.lifecycle?.goalType === 'finite' && l.lifecycle?.status === 'complete';
          const r = completeDock ? p.size + 24 : (TIER_RADIUS[l.spec.risk] ?? 34);
          const inOrbit = !l.disabled && l.scheduler?.loaded;
          const period = l.cadenceModel?.periodMs;
          const next = l.nextRuns?.[0] ? new Date(l.nextRuns[0]).getTime() : null;
          let theta;
          if (completeDock) {
            theta = -Math.PI / 2;
          } else if (!inOrbit || !period || !next) {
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
            {p.loops.map((l) => {
              if (l.lifecycle?.goalType !== 'finite') return null;
              const ratio = progressRatio(l);
              const r = TIER_RADIUS[l.spec.risk] ?? 34;
              const circumference = Math.PI * 2 * r;
              const stroke = (STATUS[statusOf(l)] || STATUS.disabled).color;
              return (
                <circle key={`arc-${l.name}`} cx={p.x} cy={p.y} r={r}
                  fill="none" stroke={stroke} strokeWidth="2.2" strokeLinecap="round"
                  strokeDasharray={`${circumference * Math.max(0.05, ratio)} ${circumference}`}
                  transform={`rotate(-90 ${p.x} ${p.y})`}
                  opacity={ratio ? 0.85 : 0.25} />
              );
            })}
            {/* planet */}
            <circle cx={p.x} cy={p.y} r={p.size} fill="var(--bg-overlay)" stroke="var(--hairline)" strokeWidth="1.5" />
            <text x={p.x} y={p.y + p.size + 14} textAnchor="middle" fontSize="11" fill="var(--text-dim)">{p.name}</text>

            {/* satellites */}
            {p.loops.map((l) => {
              const st = statusOf(l);
              const color = (STATUS[st] || STATUS.disabled).color;
              const isAction = st === 'ACTION' || st === 'action' || st === 'blocked' || st === 'FAIL';
              const isWarn = st === 'WARN' || st === 'warn' || st === 'TIMEOUT' || st === 'stale';
              const isRunning = st === 'running';
              const isComplete = l.lifecycle?.goalType === 'finite' && st === 'complete';
              const isOngoing = l.lifecycle?.goalType === 'ongoing';
              const inOrbit = !l.disabled && l.scheduler?.loaded;
              const selected = selectedKey === loopKey(l);
              const showLabel = selected || isRunning || isAction || isComplete;
              const label = shortLabel(l.name);
              const labelW = Math.max(44, label.length * 6.5 + 16);
              return (
                <g key={l.name} id={`sat-${cssId(p.id, l.name)}`} style={{ cursor: 'pointer' }}
                  onClick={(ev) => { ev.stopPropagation(); onSelect ? onSelect(l) : navigate(`/loops/${l.project}/${l.name}`); }}
                  onDoubleClick={() => navigate(`/loops/${l.project}/${l.name}`)}
                  onMouseEnter={() => setHover({ l, color })}
                  onMouseLeave={() => setHover(null)}>
                  {selected && <circle r="19" fill="none" stroke="var(--text)" strokeWidth="1.2" strokeDasharray="2 3" opacity="0.8" />}
                  {selected && <circle r="9" fill="none" stroke={color} strokeWidth="1.4" opacity="0.9" />}
                  {selected && <line x1="-16" y1="0" x2="-8" y2="0" stroke="var(--text)" strokeWidth="1" opacity="0.65" />}
                  {selected && <line x1="8" y1="0" x2="16" y2="0" stroke="var(--text)" strokeWidth="1" opacity="0.65" />}
                  {selected && <line x1="0" y1="-16" x2="0" y2="-8" stroke="var(--text)" strokeWidth="1" opacity="0.65" />}
                  {selected && <line x1="0" y1="8" x2="0" y2="16" stroke="var(--text)" strokeWidth="1" opacity="0.65" />}
                  {isRunning && <circle r="17" fill="none" stroke={color} strokeWidth="1.3" strokeDasharray="3 5" style={{ animation: 'orbit-dash 1.4s linear infinite' }} opacity="0.9" />}
                  {isRunning && <circle r="12" fill={color} opacity="0.22" style={{ animation: 'comet 1.2s ease-in-out infinite' }} />}
                  {isAction && <circle r="14" fill={color} opacity="0.5" style={{ animation: 'pulse-flare 1.6s ease-in-out infinite' }} />}
                  {isWarn && <circle r="12" fill="none" stroke={color} strokeWidth="1.2" opacity="0.75" />}
                  {isOngoing && !isRunning && !isAction && <circle r="10" fill={color} opacity="0.16" style={{ animation: 'heartbeat 2.2s ease-in-out infinite' }} />}
                  <circle r="5.5" fill={color} opacity={inOrbit ? 0.22 : 0.12} />
                  <circle r="3.2" fill={l.disabled ? 'var(--disabled)' : color} opacity={inOrbit ? 1 : 0.55} />
                  {isComplete && <text y="-10" textAnchor="middle" fontSize="7" fill={color} className="mono">DONE</text>}
                  {l.trust?.promotable && <circle r="8" fill="none" stroke="var(--accent)" strokeWidth="1" strokeDasharray="1 3" />}
                  {showLabel && (
                    <g transform="translate(10 -18)">
                      <rect x="0" y="-11" width={labelW} height="18" rx="6" fill="var(--bg)" stroke={color} strokeWidth="0.8" opacity="0.92" />
                      <text x="8" y="2" fontSize="10" fill="var(--text)" className="mono">{label}</text>
                    </g>
                  )}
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
              {hover.l.lifecycle?.mission || (hover.l.scheduler?.loaded ? (hover.l.lastTriage ? `${hover.l.lastTriage.verdict} — ${hover.l.lastTriage.ts}` : 'in orbit') : 'manual only')}
            </div>
            {hover.l.lifecycle?.nextBestAction && (
              <div style={{ fontSize: 11.5, color: 'var(--text-faint)', marginTop: 3, maxWidth: 360 }}>
                {hover.l.lifecycle.nextBestAction}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function cssId(project, name) { return `${project}-${name}`.replace(/[^a-z0-9-]/gi, '_'); }
function shortLabel(name) {
  const s = String(name || '');
  return s.length > 18 ? `${s.slice(0, 15)}...` : s;
}
