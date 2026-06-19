import React, { useEffect, useMemo, useRef, useState } from 'react';
import { STATUS } from './primitives.jsx';

const HOST_PALETTE = ['#56d3ff', '#fbbf24', '#a78bfa', '#4ade80', '#fb923c', '#f472b6'];
const STATUS_COLORS = {
  idle: '#7f8aa7',
  healthy: '#4ade80',
  ok: '#4ade80',
  progress: '#56d3ff',
  running: '#56d3ff',
  warn: '#fbbf24',
  stale: '#fbbf24',
  action: '#f87171',
  blocked: '#f87171',
  complete: '#dfe5ff',
  paused: '#64748b',
};

const TRUST_RADIUS = {
  'read-only': 34,
  'draft-local': 46,
  'draft-pr': 58,
};

function keyFor(loop) {
  return `${loop.project}:${loop.name}`;
}

function normalizeStatus(status) {
  const raw = String(status || 'idle').toLowerCase();
  if (raw === 'fail' || raw === 'timeout' || raw === 'needs') return 'action';
  if (raw === 'ok') return 'healthy';
  return STATUS_COLORS[raw] ? raw : 'idle';
}

function colorFor(status) {
  return STATUS_COLORS[normalizeStatus(status)] || '#7f8aa7';
}

function progressRatio(loop) {
  if (loop.lifecycle?.status === 'complete') return 1;
  const progress = loop.lifecycle?.progress;
  if (!progress || progress.current == null || !progress.total) return null;
  return Math.max(0, Math.min(1, Number(progress.current) / Number(progress.total)));
}

function hash(input) {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h >>> 0);
}

function buildScene(loops) {
  const byProject = new Map();
  for (const loop of loops) {
    if (!byProject.has(loop.project)) {
      byProject.set(loop.project, {
        id: loop.project,
        name: loop.projectName || loop.project,
        loops: [],
      });
    }
    byProject.get(loop.project).loops.push(loop);
  }

  return [...byProject.values()].map((project, index, arr) => {
    const h = hash(project.id);
    const count = Math.max(1, arr.length);
    const base = (index / count) * Math.PI * 2 - Math.PI / 2;
    return {
      ...project,
      base,
      orbit: 170 + (index % 3) * 42 + Math.min(project.loops.length, 4) * 8,
      inclination: ((h % 23) - 11) * 0.012,
      speed: 0.18 + (h % 9) * 0.018,
      color: HOST_PALETTE[index % HOST_PALETTE.length],
      loops: [...project.loops].sort((a, b) => a.name.localeCompare(b.name)),
    };
  });
}

function makeStars() {
  let seed = 912367;
  const rnd = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
  return Array.from({ length: 180 }, () => ({
    x: rnd(),
    y: rnd(),
    z: 0.2 + rnd() * 1.4,
    size: 0.45 + rnd() * 1.2,
    alpha: 0.18 + rnd() * 0.55,
  }));
}

export default function Orrery3D({
  loops = [],
  killSwitch,
  selectedKey,
  onSelect,
  effectiveT = 0,
  mode = 'live',
  statusAt,
  runEvents = [],
}) {
  const canvasRef = useRef(null);
  const frameRef = useRef(null);
  const cameraRef = useRef({ yaw: -0.48, pitch: 0.67, zoom: 1, dragging: false, moved: false, lastX: 0, lastY: 0 });
  const bodiesRef = useRef([]);
  const [hover, setHover] = useState(null);
  const [spin, setSpin] = useState(0.78);
  const scene = useMemo(() => buildScene(loops), [loops]);
  const stars = useMemo(() => makeStars(), []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext('2d');
    const prefersReduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    let width = 0;
    let height = 0;
    let dpr = 1;
    let hovering = null;
    let lastFrameTs = 0;

    function resize() {
      const rect = canvas.getBoundingClientRect();
      width = Math.max(320, rect.width);
      height = Math.max(280, rect.height);
      dpr = Math.max(1, Math.min(2, window.devicePixelRatio || 1));
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    function project(point) {
      const camera = cameraRef.current;
      const cy = Math.cos(camera.yaw);
      const sy = Math.sin(camera.yaw);
      const cp = Math.cos(camera.pitch);
      const sp = Math.sin(camera.pitch);
      const x1 = point.x * cy - point.z * sy;
      const z1 = point.x * sy + point.z * cy;
      const y1 = point.y * cp - z1 * sp;
      const z2 = point.y * sp + z1 * cp;
      const focal = 640;
      const scale = (focal / (focal + z2)) * camera.zoom;
      return {
        x: width / 2 + x1 * scale,
        y: height * 0.53 + y1 * scale,
        z: z2,
        scale,
      };
    }

    function drawWorldPolyline(points, color, alpha = 1, lineWidth = 1, dash = []) {
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = color;
      ctx.lineWidth = lineWidth;
      ctx.setLineDash(dash);
      ctx.beginPath();
      points.forEach((point, index) => {
        const p = project(point);
        if (index === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      });
      ctx.stroke();
      ctx.restore();
    }

    function drawWorldRing(center, radius, axis, color, alpha, lineWidth = 1, dash = []) {
      const points = [];
      const steps = 96;
      for (let i = 0; i <= steps; i += 1) {
        const a = (i / steps) * Math.PI * 2;
        if (axis === 'xy') points.push({ x: center.x + Math.cos(a) * radius, y: center.y + Math.sin(a) * radius, z: center.z });
        else if (axis === 'yz') points.push({ x: center.x, y: center.y + Math.sin(a) * radius, z: center.z + Math.cos(a) * radius });
        else points.push({ x: center.x + Math.cos(a) * radius, y: center.y, z: center.z + Math.sin(a) * radius });
      }
      drawWorldPolyline(points, color, alpha, lineWidth, dash);
    }

    function drawWorldArc(center, radius, axis, from, to, color, alpha) {
      const points = [];
      const steps = 72;
      for (let i = 0; i <= steps; i += 1) {
        const a = from + (to - from) * (i / steps);
        if (axis === 'xy') points.push({ x: center.x + Math.cos(a) * radius, y: center.y + Math.sin(a) * radius, z: center.z });
        else points.push({ x: center.x + Math.cos(a) * radius, y: center.y, z: center.z + Math.sin(a) * radius });
      }
      drawWorldPolyline(points, color, alpha, 3);
    }

    function drawOrb(body) {
      const { p, radius, color, label, selected, status, loop, project, kind, manual, progress } = body;
      const r = Math.max(3, radius * p.scale);
      const glow = normalizeStatus(status);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.globalAlpha = body.alpha ?? 1;

      if (glow === 'running') {
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.5;
        ctx.setLineDash([4, 7]);
        ctx.rotate((performance.now() / 450) % (Math.PI * 2));
        ctx.beginPath();
        ctx.arc(0, 0, r + 14, 0, Math.PI * 1.55);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      if (glow === 'action' || glow === 'blocked') {
        const pulse = prefersReduced ? 1 : 0.72 + Math.sin(performance.now() / 190) * 0.22;
        ctx.fillStyle = color;
        ctx.globalAlpha = 0.23 * pulse;
        ctx.beginPath();
        ctx.arc(0, 0, r + 24 * pulse, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = body.alpha ?? 1;
      }

      if (kind === 'ongoing' && glow !== 'running' && glow !== 'action') {
        const heartbeat = prefersReduced ? 1 : 0.68 + Math.sin(performance.now() / 420) * 0.24;
        ctx.strokeStyle = color;
        ctx.globalAlpha = 0.3 * heartbeat;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, r + 12 * heartbeat, 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = body.alpha ?? 1;
      }

      if (selected) {
        ctx.strokeStyle = '#e7e9f3';
        ctx.lineWidth = 1.2;
        ctx.setLineDash([2, 4]);
        ctx.beginPath();
        ctx.arc(0, 0, r + 18, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      if (progress != null) {
        ctx.strokeStyle = color;
        ctx.lineWidth = 2.5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(0, 0, r + 9, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(0.04, progress));
        ctx.stroke();
      }

      const gradient = ctx.createRadialGradient(-r * 0.35, -r * 0.45, 0, 0, 0, r * 1.6);
      gradient.addColorStop(0, '#f8fbff');
      gradient.addColorStop(0.18, color);
      gradient.addColorStop(1, '#151826');
      ctx.fillStyle = gradient;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = manual ? 'rgba(231,233,243,0.22)' : color;
      ctx.lineWidth = manual ? 1 : 1.6;
      ctx.stroke();

      if (loop?.trust?.promotable) {
        ctx.strokeStyle = '#56d3ff';
        ctx.lineWidth = 1;
        ctx.setLineDash([1, 4]);
        ctx.beginPath();
        ctx.arc(0, 0, r + 7, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      const shouldLabel = selected || body.important || body.hover;
      if (shouldLabel) {
        const short = shortLabel(label);
        ctx.font = '11px ui-monospace, "SF Mono", Menlo, monospace';
        const textW = ctx.measureText(short).width;
        const x = r + 9;
        const y = -r - 2;
        ctx.fillStyle = 'rgba(7,8,13,0.88)';
        ctx.strokeStyle = color;
        roundRect(ctx, x, y - 13, textW + 14, 20, 6);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#e7e9f3';
        ctx.fillText(short, x + 7, y + 1);
      }

      if (project) {
        ctx.fillStyle = '#9aa0b8';
        ctx.font = '12px Inter, ui-sans-serif, system-ui, -apple-system, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(shortLabel(label, 22), 0, r + 18);
      }

      ctx.restore();
    }

    function draw(ts) {
      if (!width || !height) resize();
      const dt = lastFrameTs ? Math.min(48, ts - lastFrameTs) : 16;
      lastFrameTs = ts;
      ctx.clearRect(0, 0, width, height);
      bodiesRef.current = [];

      const camera = cameraRef.current;
      const motionSpin = Math.max(0, spin);
      if (!camera.dragging && !prefersReduced && motionSpin > 0) {
        camera.yaw += dt * 0.000035 * motionSpin;
      }

      const background = ctx.createLinearGradient(0, 0, width, height);
      background.addColorStop(0, '#070916');
      background.addColorStop(0.48, '#04050d');
      background.addColorStop(1, '#090a13');
      ctx.fillStyle = background;
      ctx.fillRect(0, 0, width, height);

      const nebula = ctx.createRadialGradient(width * 0.48, height * 0.5, 0, width * 0.48, height * 0.5, Math.min(width, height) * 0.55);
      nebula.addColorStop(0, killSwitch ? 'rgba(100,116,139,0.12)' : 'rgba(86,211,255,0.13)');
      nebula.addColorStop(0.42, 'rgba(167,139,250,0.045)');
      nebula.addColorStop(1, 'rgba(4,5,13,0)');
      ctx.fillStyle = nebula;
      ctx.fillRect(0, 0, width, height);

      for (const star of stars) {
        const parallaxX = Math.sin(camera.yaw * star.z) * 18 * star.z;
        const parallaxY = Math.cos(camera.pitch * star.z) * 9 * star.z;
        const twinkle = prefersReduced ? 1 : 0.72 + Math.sin(ts / (900 + star.z * 600) + star.x * 18) * 0.28;
        ctx.globalAlpha = star.alpha * twinkle;
        ctx.fillStyle = star.z > 1.15 ? '#56d3ff' : '#e7e9f3';
        ctx.fillRect((star.x * width + parallaxX) % width, (star.y * height + parallaxY) % height, star.size, star.size);
      }
      ctx.globalAlpha = 1;

      const visualDrift = prefersReduced ? 0 : (ts / 1000) * 0.018 * motionSpin;
      const t = effectiveT + visualDrift;
      const hostBodies = [];
      const moonBodies = [];
      const sun = { x: 0, y: 0, z: 0 };
      const sunP = project(sun);

      drawWorldRing({ x: 0, y: 0, z: 0 }, 282, 'yz', '#56d3ff', killSwitch ? 0.1 : 0.22, 1, [3, 7]);
      drawWorldPolyline([{ x: 0, y: 0, z: 0 }, { x: 0, y: -292, z: 0 }], '#56d3ff', killSwitch ? 0.16 : 0.42, 1, [2, 6]);
      ctx.save();
      ctx.fillStyle = '#5c6178';
      ctx.font = '10px ui-monospace, "SF Mono", Menlo, monospace';
      ctx.textAlign = 'center';
      const meridianTop = project({ x: 0, y: -292, z: 0 });
      ctx.fillText('RUN MERIDIAN', meridianTop.x, Math.max(16, meridianTop.y - 8));
      ctx.restore();

      for (const host of scene) {
        const h = hash(host.id);
        const angle = host.base + t * Math.PI * 2 * host.speed * spin;
        const hostPos = {
          x: Math.cos(angle) * host.orbit,
          y: Math.sin(angle * 1.7 + host.inclination) * 20,
          z: Math.sin(angle) * host.orbit * 0.74,
        };
        host.pos = hostPos;
        drawWorldRing({ x: 0, y: 0, z: 0 }, host.orbit, 'xz', host.color, 0.08, 1);
        drawWorldPolyline([sun, hostPos], '#232739', 0.46, 1);

        const hostStatus = host.loops.some((loop) => normalizeStatus(statusAt?.(loop, effectiveT) || loop.lifecycle?.status) === 'action') ? 'action'
          : host.loops.some((loop) => loop.activeRun) ? 'running'
            : host.loops.some((loop) => normalizeStatus(statusAt?.(loop, effectiveT) || loop.lifecycle?.status) === 'warn') ? 'warn'
              : 'healthy';

        hostBodies.push({
          p: project(hostPos),
          world: hostPos,
          radius: 9 + Math.min(host.loops.length, 6),
          color: host.color,
          status: hostStatus,
          label: host.name,
          project: host,
          important: false,
        });

        host.loops.forEach((loop, i) => {
          const loopKey = keyFor(loop);
          const status = normalizeStatus(statusAt?.(loop, effectiveT) || loop.lifecycle?.status || loop.lastTriage?.verdict || 'idle');
          const color = colorFor(status);
          const manual = !loop.scheduler?.loaded;
          const trustR = TRUST_RADIUS[loop.spec?.risk] || 38;
          const missionR = trustR + i * 14;
          const completeDock = loop.lifecycle?.goalType === 'finite' && status === 'complete';
          const base = (i / Math.max(1, host.loops.length)) * Math.PI * 2 + (h % 31) / 31;
          const phase = manual ? Math.PI / 2 + i * 0.22 : base + t * Math.PI * 2 * (0.55 + ((h + i) % 7) * 0.045) * spin;
          const moonPos = completeDock
            ? {
                x: hostPos.x + Math.cos(base) * 24,
                y: hostPos.y - 28 - i * 5,
                z: hostPos.z + Math.sin(base) * 18,
              }
            : {
                x: hostPos.x + Math.cos(phase) * missionR,
                y: hostPos.y + Math.sin(phase * 0.7) * 12,
                z: hostPos.z + Math.sin(phase) * missionR * 0.72,
              };

          drawWorldRing(hostPos, missionR, 'xz', color, manual ? 0.08 : 0.18, 1, manual ? [3, 5] : []);
          if (loop.lifecycle?.goalType === 'finite') {
            const ratio = progressRatio(loop);
            if (ratio != null) drawWorldArc(hostPos, missionR, 'xz', -Math.PI / 2, -Math.PI / 2 + ratio * Math.PI * 2, color, 0.58);
          }
          if (loop.activeRun || status === 'running') drawWorldPolyline([hostPos, moonPos], color, 0.56, 1.6, [6, 8]);

          const recent = runEvents.some((event) => event.loopKey === loopKey && Math.abs(event.t - effectiveT) < 0.012);
          moonBodies.push({
            p: project(moonPos),
            world: moonPos,
            radius: loop.lifecycle?.goalType === 'finite' ? 6.2 : 5.4,
            color,
            status,
            label: loop.name,
            loop,
            selected: selectedKey === loopKey,
            kind: loop.lifecycle?.goalType || 'ongoing',
            manual,
            progress: loop.lifecycle?.goalType === 'finite' ? progressRatio(loop) : null,
            important: loop.activeRun || status === 'action' || status === 'running' || status === 'complete' || recent,
            alpha: manual ? 0.72 : 1,
          });
        });
      }

      ctx.save();
      const sunGlow = ctx.createRadialGradient(sunP.x, sunP.y, 0, sunP.x, sunP.y, 64 * sunP.scale);
      sunGlow.addColorStop(0, killSwitch ? 'rgba(100,116,139,0.75)' : 'rgba(230,251,255,0.98)');
      sunGlow.addColorStop(0.22, killSwitch ? 'rgba(100,116,139,0.34)' : 'rgba(86,211,255,0.84)');
      sunGlow.addColorStop(1, 'rgba(86,211,255,0)');
      ctx.fillStyle = sunGlow;
      ctx.beginPath();
      ctx.arc(sunP.x, sunP.y, 74 * sunP.scale, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = killSwitch ? '#64748b' : '#eaffff';
      ctx.beginPath();
      ctx.arc(sunP.x, sunP.y, 8 * sunP.scale, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      const allBodies = [...hostBodies, ...moonBodies].sort((a, b) => b.p.z - a.p.z);
      for (const body of allBodies) {
        const isHover = hovering && ((body.loop && keyFor(body.loop) === hovering.key) || (body.project && body.project.id === hovering.projectId));
        body.hover = isHover;
        drawOrb(body);
        bodiesRef.current.push({
          ...body,
          hitRadius: Math.max(14, body.radius * body.p.scale + 10),
        });
      }

      if (!prefersReduced && mode === 'live') drawMeteors(ctx, width, height, ts, killSwitch);
      frameRef.current = requestAnimationFrame(draw);
    }

    function pointerPosition(event) {
      const rect = canvas.getBoundingClientRect();
      return { x: event.clientX - rect.left, y: event.clientY - rect.top };
    }

    function hitAt(event) {
      const pos = pointerPosition(event);
      let best = null;
      for (const body of bodiesRef.current) {
        const dx = pos.x - body.p.x;
        const dy = pos.y - body.p.y;
        const d = Math.sqrt(dx * dx + dy * dy);
        if (d <= body.hitRadius && (!best || d < best.d)) best = { ...body, d, sx: pos.x, sy: pos.y };
      }
      return best;
    }

    function onPointerDown(event) {
      const camera = cameraRef.current;
      camera.dragging = true;
      camera.moved = false;
      camera.lastX = event.clientX;
      camera.lastY = event.clientY;
      canvas.setPointerCapture?.(event.pointerId);
    }

    function onPointerMove(event) {
      const camera = cameraRef.current;
      if (camera.dragging) {
        const dx = event.clientX - camera.lastX;
        const dy = event.clientY - camera.lastY;
        camera.lastX = event.clientX;
        camera.lastY = event.clientY;
        camera.yaw += dx * 0.006;
        camera.pitch = Math.max(0.25, Math.min(1.18, camera.pitch + dy * 0.004));
        camera.moved ||= Math.abs(dx) + Math.abs(dy) > 3;
        return;
      }
      const hit = hitAt(event);
      hovering = hit?.loop ? { key: keyFor(hit.loop) } : hit?.project ? { projectId: hit.project.id } : null;
      setHover(hit || null);
    }

    function onPointerUp(event) {
      const camera = cameraRef.current;
      canvas.releasePointerCapture?.(event.pointerId);
      if (!camera.dragging) return;
      camera.dragging = false;
      const hit = hitAt(event);
      if (!camera.moved && hit) {
        if (hit.loop) onSelect?.(hit.loop);
        else if (hit.project?.loops?.[0]) onSelect?.(hit.project.loops[0]);
      }
    }

    function onWheel(event) {
      event.preventDefault();
      const camera = cameraRef.current;
      camera.zoom = Math.max(0.62, Math.min(1.8, camera.zoom - event.deltaY * 0.0012));
    }

    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('pointerleave', () => { setHover(null); hovering = null; });
    canvas.addEventListener('wheel', onWheel, { passive: false });
    frameRef.current = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(frameRef.current);
      observer.disconnect();
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('wheel', onWheel);
    };
  }, [scene, selectedKey, killSwitch, effectiveT, mode, statusAt, runEvents, spin, onSelect, stars]);

  const selectedLoop = loops.find((loop) => keyFor(loop) === selectedKey);

  return (
    <div className="orrery-3d" style={{ position: 'relative', flex: 1, minHeight: 360, borderRadius: 18, overflow: 'hidden', border: '1px solid var(--hairline)', background: '#04050d' }}>
      <canvas
        ref={canvasRef}
        aria-label="Interactive 3D fleet orrery"
        style={{ width: '100%', height: '100%', display: 'block', cursor: hover ? 'pointer' : 'grab' }}
      />
      <div className="mono" style={{ position: 'absolute', left: 18, top: 14, fontSize: 10, letterSpacing: 1.6, color: 'var(--text-faint)' }}>
        {mode === 'live' ? 'LIVE SKY' : 'FLIGHT RECORDER REVIEW'}
      </div>
      {killSwitch && (
        <div className="mono" style={{ position: 'absolute', left: 18, top: 34, fontSize: 11, color: 'var(--action)', fontWeight: 800 }}>
          ALL LOOPS PAUSED
        </div>
      )}
      {selectedLoop && (
        <div style={{ position: 'absolute', left: 18, bottom: 18, width: 276, pointerEvents: 'none' }} className="card">
          <div style={{ padding: 12 }}>
            <div style={{ fontWeight: 850, fontSize: 16 }}>{selectedLoop.name}</div>
            <div className="mono" style={{ color: 'var(--text-faint)', fontSize: 12, marginTop: 3 }}>
              {selectedLoop.projectName} - {selectedLoop.lifecycle?.goalType || 'unknown'} - {selectedLoop.scheduler?.loaded ? 'in orbit' : 'manual'}
            </div>
            <div style={{ color: colorFor(statusAt?.(selectedLoop, effectiveT) || selectedLoop.lifecycle?.status), marginTop: 8, fontSize: 12, fontWeight: 800 }}>
              {statusLabel(statusAt?.(selectedLoop, effectiveT) || selectedLoop.lifecycle?.status)}
            </div>
          </div>
        </div>
      )}
      {hover && (
        <div style={{ position: 'absolute', right: 18, bottom: 18, width: 300, pointerEvents: 'none' }} className="card">
          <div style={{ padding: 12 }}>
            <div style={{ fontWeight: 800 }}>{hover.loop?.name || hover.project?.name}</div>
            <div className="mono" style={{ color: 'var(--text-faint)', fontSize: 12, marginTop: 3 }}>
              {hover.loop ? `${hover.loop.projectName} - ${hover.loop.lifecycle?.goalType || 'unknown'} - ${hover.loop.scheduler?.loaded ? 'in orbit' : 'manual'}` : `${hover.project.loops.length} missions`}
            </div>
            {hover.loop?.lifecycle?.nextBestAction && (
              <div style={{ color: 'var(--text-dim)', fontSize: 12, lineHeight: 1.35, marginTop: 8 }}>
                {hover.loop.lifecycle.nextBestAction}
              </div>
            )}
          </div>
        </div>
      )}
      <label className="mono" style={{ position: 'absolute', right: 18, top: 14, display: 'flex', alignItems: 'center', gap: 8, color: 'var(--text-faint)', fontSize: 10, letterSpacing: 1.2 }}>
        SPIN
        <input
          aria-label="Orrery spin speed"
          type="range"
          min="0"
          max="1.6"
          step="0.05"
          value={spin}
          onChange={(event) => setSpin(Number(event.target.value))}
          style={{ width: 96 }}
        />
      </label>
    </div>
  );
}

function drawMeteors(ctx, width, height, ts, killSwitch) {
  if (killSwitch) return;
  ctx.save();
  ctx.lineCap = 'round';
  for (let i = 0; i < 3; i += 1) {
    const cycle = ((ts / (5400 + i * 900)) + i * 0.35) % 1;
    const x = width * (0.2 + cycle * 0.72);
    const y = height * (0.12 + i * 0.21 + cycle * 0.08);
    const gradient = ctx.createLinearGradient(x - 46, y - 18, x + 18, y + 8);
    gradient.addColorStop(0, 'rgba(86,211,255,0)');
    gradient.addColorStop(1, 'rgba(86,211,255,0.5)');
    ctx.strokeStyle = gradient;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(x - 46, y - 18);
    ctx.lineTo(x + 18, y + 8);
    ctx.stroke();
  }
  ctx.restore();
}

function roundRect(ctx, x, y, width, height, radius) {
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + width, y, x + width, y + height, radius);
  ctx.arcTo(x + width, y + height, x, y + height, radius);
  ctx.arcTo(x, y + height, x, y, radius);
  ctx.arcTo(x, y, x + width, y, radius);
  ctx.closePath();
}

function shortLabel(label, max = 18) {
  const text = String(label || '');
  return text.length > max ? `${text.slice(0, max - 3)}...` : text;
}

function statusLabel(status) {
  const normalized = normalizeStatus(status);
  return (STATUS[normalized]?.label || normalized).toUpperCase();
}
