// ConfirmDialog.jsx — the two-phase confirm UI. Always shows the literal command
// the server will run. Wraps any api call that can throw ConfirmRequired:
//   const confirm = useConfirm();
//   await confirm(api.schedule, [id, name, 'load']);

import React, { createContext, useContext, useState, useCallback } from 'react';
import { ConfirmRequired } from '../api.js';

const Ctx = createContext(null);

export function ConfirmProvider({ children }) {
  const [pending, setPending] = useState(null); // {preview, resolve}

  const confirm = useCallback(async (fn, args = []) => {
    try {
      return await fn(...args);
    } catch (e) {
      if (!(e instanceof ConfirmRequired)) throw e;
      const choice = await new Promise((resolve) => setPending({ preview: e.preview, resolve }));
      setPending(null);
      if (!choice) return undefined; // cancelled
      if (choice === 'run-one-time') return { action: 'run-one-time' };
      if (choice?.action === 'run-one-time') return choice;
      return await fn(...args, e.confirmToken);
    }
  }, []);

  return (
    <Ctx.Provider value={confirm}>
      {children}
      {pending && (
        <div style={backdrop} onClick={() => pending.resolve(null)}>
          {pending.preview?.kind === 'preflight' ? (
            <PreflightDialog preview={pending.preview} onCancel={() => pending.resolve(null)} onPrimary={() => pending.resolve(pending.preview?.canLaunch ? true : { action: 'run-one-time', confirmToken: pending.preview?.rehearsalConfirmToken })} />
          ) : (
            <CommandDialog preview={pending.preview} onCancel={() => pending.resolve(null)} onAuthorize={() => pending.resolve(true)} />
          )}
        </div>
      )}
    </Ctx.Provider>
  );
}

export function useConfirm() {
  return useContext(Ctx);
}

export function CommandDialog({ preview, onCancel, onAuthorize }) {
  return (
    <div className="card" style={dialog} onClick={(e) => e.stopPropagation()}>
      <div style={{ fontSize: 15, fontWeight: 600, marginBottom: 6 }}>{preview?.summary || 'Confirm action'}</div>
      <div style={{ color: 'var(--text-dim)', fontSize: 13, marginBottom: 12 }}>Orrery will run exactly this:</div>
      <pre className="mono" style={cmd}>{preview?.detail}</pre>
      <div style={actions}>
        <button style={btn(false)} onClick={onCancel}>Cancel</button>
        <button style={btn(true)} onClick={onAuthorize}>Authorize</button>
      </div>
    </div>
  );
}

export function PreflightDialog({ preview, onCancel, onPrimary }) {
  const ready = preview?.canLaunch;
  const latest = preview?.latestRehearsal;
  return (
    <div className="card" style={preflightDialog} onClick={(e) => e.stopPropagation()}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 16, alignItems: 'start', marginBottom: 18 }}>
        <div>
          <div className="mono" style={{ color: ready ? 'var(--ok)' : 'var(--warn)', fontSize: 12, letterSpacing: 1.6, marginBottom: 8 }}>
            {ready ? 'READY TO LAUNCH' : 'NOT READY'}
          </div>
          <div style={{ fontSize: 22, fontWeight: 800, color: 'var(--text)' }}>{preview?.loop}</div>
          <div style={{ color: 'var(--text-dim)', fontSize: 13, marginTop: 4 }}>{preview?.projectName}</div>
        </div>
        <div style={{ ...statusPill, borderColor: ready ? 'rgba(74,222,128,0.45)' : 'rgba(251,191,36,0.42)', color: ready ? 'var(--ok)' : 'var(--warn)' }}>
          {ready ? 'preflight passed' : 'rehearsal required'}
        </div>
      </div>

      {!!preview?.blockingIssues?.length && (
        <div style={notice}>
          {preview.blockingIssues.map((issue) => <div key={issue}>{issue}</div>)}
        </div>
      )}

      <div style={grid}>
        <Fact label="cadence" value={preview?.cadence || 'not set'} />
        <Fact label="next run" value={formatDate(preview?.nextRun)} />
        <Fact label="runtime" value={preview?.runtime || 'unknown'} />
        <Fact label="agent" value={preview?.agent || 'unknown'} />
        <Fact label="model" value={preview?.model || 'unknown'} />
        <Fact label="risk" value={preview?.risk || 'unknown'} />
      </div>

      <div style={rehearsal}>
        <div>
          <div className="mono" style={sectionLabel}>LATEST REHEARSAL</div>
          <div style={{ color: latest?.status === 'ok' ? 'var(--ok)' : 'var(--text-dim)', fontWeight: 800, marginTop: 5 }}>
            {latest ? latest.status : 'none yet'}
          </div>
        </div>
        <div style={{ color: 'var(--text-faint)', fontSize: 12, textAlign: 'right' }}>
          {latest ? `${formatDate(latest.ts)}${latest.secs ? ` · ${latest.secs}s` : ''}` : 'Run one-time check before launch'}
        </div>
      </div>

      <div style={lists}>
        <ListBlock title="allowed reads" items={preview?.allowedReads} empty="none declared" />
        <ListBlock title="allowed writes" items={preview?.allowedWrites} empty="none declared" />
        <ListBlock title="never" items={preview?.neverList} empty="none declared" />
      </div>

      <details style={rawDetails}>
        <summary style={{ cursor: 'pointer', color: 'var(--text-dim)', fontSize: 13 }}>Raw command and plist</summary>
        <div className="mono" style={{ color: 'var(--text-faint)', fontSize: 12, marginTop: 10 }}>{preview?.scheduleCommand}</div>
        <pre className="mono" style={{ ...cmd, marginTop: 8 }}>{preview?.detail}</pre>
      </details>

      <div style={actions}>
        <button style={btn(false)} onClick={onCancel}>Cancel</button>
        <button style={btn(true)} onClick={onPrimary}>{ready ? 'Launch into orbit' : 'Run one-time check first'}</button>
      </div>
    </div>
  );
}

function Fact({ label, value }) {
  return (
    <div style={fact}>
      <div className="mono" style={sectionLabel}>{label}</div>
      <div style={{ color: 'var(--text)', fontWeight: 700, marginTop: 4 }}>{value}</div>
    </div>
  );
}

function ListBlock({ title, items = [], empty }) {
  return (
    <div>
      <div className="mono" style={sectionLabel}>{title}</div>
      <ul style={{ margin: '8px 0 0', paddingLeft: 17, color: 'var(--text-dim)', fontSize: 13, lineHeight: 1.55 }}>
        {items.length ? items.map((item) => <li key={item}>{item}</li>) : <li style={{ color: 'var(--text-faint)' }}>{empty}</li>}
      </ul>
    </div>
  );
}

function formatDate(iso) {
  if (!iso) return 'not scheduled';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

const backdrop = { position: 'fixed', inset: 0, background: 'rgba(3,4,8,0.7)', backdropFilter: 'blur(3px)', display: 'grid', placeItems: 'center', zIndex: 100 };
const dialog = { width: 'min(560px, 92vw)', padding: 24 };
const preflightDialog = { width: 'min(760px, 94vw)', maxHeight: '88vh', overflow: 'auto', padding: 24 };
const cmd = { background: 'var(--bg)', border: '1px solid var(--hairline)', borderRadius: 10, padding: 14, fontSize: 12.5, color: 'var(--text-dim)', whiteSpace: 'pre-wrap', maxHeight: 320, overflow: 'auto', margin: 0 };
const actions = { display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 16 };
const statusPill = { border: '1px solid var(--hairline)', borderRadius: 999, padding: '6px 10px', fontSize: 12, fontWeight: 800 };
const notice = { border: '1px solid rgba(251,191,36,0.35)', background: 'rgba(251,191,36,0.08)', borderRadius: 10, padding: 12, color: 'var(--warn)', fontSize: 13, marginBottom: 14, display: 'flex', flexDirection: 'column', gap: 5 };
const grid = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 10, marginBottom: 12 };
const fact = { border: '1px solid var(--hairline)', borderRadius: 8, padding: 10, minWidth: 0 };
const sectionLabel = { color: 'var(--text-faint)', fontSize: 10.5, letterSpacing: 1.2, textTransform: 'uppercase' };
const rehearsal = { display: 'flex', justifyContent: 'space-between', gap: 16, border: '1px solid var(--hairline)', borderRadius: 8, padding: 12, marginBottom: 12 };
const lists = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 14, border: '1px solid var(--hairline)', borderRadius: 8, padding: 12 };
const rawDetails = { borderTop: '1px solid var(--hairline)', marginTop: 16, paddingTop: 12 };
function btn(primary) {
  return { padding: '8px 16px', borderRadius: 10, fontSize: 13, fontWeight: 600, cursor: 'pointer', border: '1px solid var(--hairline)', background: primary ? 'var(--accent)' : 'transparent', color: primary ? '#04121a' : 'var(--text-dim)' };
}
