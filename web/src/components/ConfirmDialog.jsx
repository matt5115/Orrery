// ConfirmDialog.jsx — the two-phase confirm UI. Always shows the literal command
// the server will run. Wraps any api call that can throw ConfirmRequired:
//   const confirm = useConfirm();
//   await confirm(api.schedule, [id, name, 'load']);

import { createContext, useContext, useState, useCallback } from 'react';
import { ConfirmRequired } from '../api.js';

const Ctx = createContext(null);

export function ConfirmProvider({ children }) {
  const [pending, setPending] = useState(null); // {preview, resolve}

  const confirm = useCallback(async (fn, args = []) => {
    try {
      return await fn(...args);
    } catch (e) {
      if (!(e instanceof ConfirmRequired)) throw e;
      const token = await new Promise((resolve) => setPending({ preview: e.preview, resolve }));
      setPending(null);
      if (!token) return undefined; // cancelled
      return await fn(...args, e.confirmToken);
    }
  }, []);

  return (
    <Ctx.Provider value={confirm}>
      {children}
      {pending && (
        <div style={backdrop} onClick={() => pending.resolve(null)}>
          <div className="card" style={dialog} onClick={(e) => e.stopPropagation()}>
            <div style={{ fontSize: 15, fontWeight: 600, marginBottom: 6 }}>{pending.preview?.summary || 'Confirm action'}</div>
            <div style={{ color: 'var(--text-dim)', fontSize: 13, marginBottom: 12 }}>Orrery will run exactly this:</div>
            <pre className="mono" style={cmd}>{pending.preview?.detail}</pre>
            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 16 }}>
              <button style={btn(false)} onClick={() => pending.resolve(null)}>Cancel</button>
              <button style={btn(true)} onClick={() => pending.resolve(pending.preview?.confirmToken || true)}>Authorize</button>
            </div>
          </div>
        </div>
      )}
    </Ctx.Provider>
  );
}

export function useConfirm() {
  return useContext(Ctx);
}

const backdrop = { position: 'fixed', inset: 0, background: 'rgba(3,4,8,0.7)', backdropFilter: 'blur(3px)', display: 'grid', placeItems: 'center', zIndex: 100 };
const dialog = { width: 'min(560px, 92vw)', padding: 24 };
const cmd = { background: 'var(--bg)', border: '1px solid var(--hairline)', borderRadius: 10, padding: 14, fontSize: 12.5, color: 'var(--text-dim)', whiteSpace: 'pre-wrap', maxHeight: 320, overflow: 'auto', margin: 0 };
function btn(primary) {
  return { padding: '8px 16px', borderRadius: 10, fontSize: 13, fontWeight: 600, cursor: 'pointer', border: '1px solid var(--hairline)', background: primary ? 'var(--accent)' : 'transparent', color: primary ? '#04121a' : 'var(--text-dim)' };
}
