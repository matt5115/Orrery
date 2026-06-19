// Understand.jsx — the Understand-First loop builder. Five steps:
// pick a project -> watch it get read from five angles -> read the plain-English
// brief and answer/correct (Align) -> see loops proposed for its real phase ->
// build the ones you want. Understanding before automation.

import { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import { useConfirm } from '../components/ConfirmDialog.jsx';
import { RISK } from '../components/primitives.jsx';

const READER_TITLES = { purpose: 'Purpose', map: 'Map', phase: 'Phase', risk: 'Risk', checks: 'Checks' };

export default function Understand() {
  const { project: paramId } = useParams();
  const navigate = useNavigate();
  const confirm = useConfirm();

  const [projectId, setProjectId] = useState(paramId || null);
  const [step, setStep] = useState(paramId ? 'loading' : 'pick');
  const [projects, setProjects] = useState([]);
  const [path, setPath] = useState('');
  const [readers, setReaders] = useState([]);
  const [phaseLabel, setPhaseLabel] = useState('');
  const [jobId, setJobId] = useState(null);
  const [progress, setProgress] = useState({ done: 0, total: 5 });
  const [brief, setBrief] = useState('');
  const [editingBrief, setEditingBrief] = useState(false);
  const [questions, setQuestions] = useState([]);
  const [answers, setAnswers] = useState({});
  const [intent, setIntent] = useState('');
  const [proposals, setProposals] = useState([]);
  const [picked, setPicked] = useState({});
  const [created, setCreated] = useState([]);
  const [err, setErr] = useState(null);

  useEffect(() => { if (!paramId) api.projects().then(setProjects).catch(() => {}); }, [paramId]);

  useEffect(() => {
    if (!paramId) return;
    (async () => {
      try {
        const u = await api.getUnderstanding(paramId);
        setProjectId(paramId);
        if (u.proposals?.length) { setBrief(u.brief || ''); setQuestions(u.questions || []); setProposals(u.proposals); setStep('propose'); }
        else if (u.brief) { setBrief(u.brief); setQuestions(u.questions || []); setStep('align'); }
        else startUnderstand(paramId);
      } catch (e) { setErr(e); }
    })();
  }, [paramId]);

  // Poll the job (reliable everywhere; no dependency on SSE). Replays only new events.
  function pollJob(id, handle) {
    let idx = 0; let stopped = false;
    const tick = async () => {
      if (stopped) return;
      try {
        const s = await api.jobStatus(id);
        const fresh = (s.events || []).slice(idx); idx = (s.events || []).length;
        for (const ev of fresh) handle(ev, { close: () => { stopped = true; } });
        if (s.done || s.aborted) { stopped = true; return; }
      } catch { /* transient; keep polling */ }
      if (!stopped) setTimeout(tick, 1200);
    };
    tick();
    return { close: () => { stopped = true; } };
  }

  async function startUnderstand(id) {
    setStep('reading'); setReaders([]); setProgress({ done: 0, total: 5 }); setPhaseLabel('Sending readers into the code…'); setErr(null);
    try {
      const { jobId: jid } = await api.understandStart(id);
      setJobId(jid);
      pollJob(jid, (ev, es) => {
        if (ev.type === 'phase') { setPhaseLabel(ev.label || ev.name); if (ev.total) setProgress((p) => ({ ...p, total: ev.total })); }
        else if (ev.type === 'reader:start') setReaders((r) => upsert(r, { key: ev.key, title: ev.title, done: false }));
        else if (ev.type === 'reader:done') { setReaders((r) => upsert(r, { key: ev.key, title: ev.title, done: true, ok: ev.ok })); if (ev.done != null) setProgress({ done: ev.done, total: ev.total || 5 }); }
        else if (ev.type === 'brief') { setBrief(ev.brief); setQuestions(ev.questions || []); setStep('align'); es.close(); }
        else if (ev.type === 'cancelled') { setStep('pick'); es.close(); }
        else if (ev.type === 'error') { setErr(new Error(ev.message || 'understand failed')); es.close(); }
      });
    } catch (e) { setErr(e); }
  }

  async function cancelRun() {
    if (jobId) { try { await api.cancelJob(jobId); } catch { /* ignore */ } }
    setJobId(null); setStep('pick');
  }

  async function addAndStart(explicitPath) {
    setErr(null);
    const target = (typeof explicitPath === 'string' ? explicitPath : path).trim();
    if (!target) return;
    try {
      const proj = await api.addProject(target);
      setProjectId(proj.id);
      navigate(`/understand/${proj.id}`, { replace: true });
      startUnderstand(proj.id);
    } catch (e) { setErr(e); }
  }

  async function submitAnswers() {
    const md = [
      intent.trim() && `WHAT I WANT THIS LOOP TO DO (in my own words — this is the most important input):\n${intent.trim()}`,
      ...questions.map((q) => (answers[q.id]?.trim() ? `Q: ${q.q}\nA: ${answers[q.id].trim()}` : null)),
    ].filter(Boolean).join('\n\n');
    try {
      await api.saveAnswers(projectId, md, brief);
      setStep('proposing'); setPhaseLabel('Designing loops for this project…'); setErr(null);
      const { jobId: jid } = await api.propose(projectId);
      setJobId(jid);
      pollJob(jid, (ev, es) => {
        if (ev.type === 'phase') setPhaseLabel(ev.label || ev.name);
        else if (ev.type === 'proposals') { setProposals(ev.proposals || []); setPicked(Object.fromEntries((ev.proposals || []).slice(0, 1).map((p) => [p.name, true]))); setStep('propose'); es.close(); }
        else if (ev.type === 'cancelled') { setStep('align'); es.close(); }
        else if (ev.type === 'error') { setErr(new Error(ev.message || 'propose failed')); es.close(); }
      });
    } catch (e) { setErr(e); }
  }

  async function build() {
    const chosen = proposals.filter((p) => picked[p.name]);
    if (!chosen.length) return;
    const done = [];
    for (const p of chosen) {
      try { const r = await confirm(api.createLoop, [projectId, p.name, p.spec]); if (r?.ok) done.push(p.name); }
      catch (e) { setErr(e); }
    }
    setCreated(done); setStep('done');
  }

  return (
    <div style={{ maxWidth: 860, margin: '0 auto' }}>
      <Stepper step={step} />
      {err && <div className="card" style={{ padding: 14, borderColor: 'var(--action)', color: 'var(--action)', marginBottom: 16, fontSize: 13 }}>{String(err.message || err)}</div>}

      {step === 'pick' && (
        <Pick projects={projects} path={path} setPath={setPath} onAdd={addAndStart} onPick={(id) => { setProjectId(id); navigate(`/understand/${id}`); }} />
      )}
      {(step === 'loading' || step === 'reading') && <Reading readers={readers} phaseLabel={phaseLabel} progress={progress} onCancel={cancelRun} />}
      {step === 'align' && (
        <Align brief={brief} setBrief={setBrief} editingBrief={editingBrief} setEditingBrief={setEditingBrief}
          questions={questions} answers={answers} setAnswers={setAnswers}
          intent={intent} setIntent={setIntent} onSubmit={submitAnswers} />
      )}
      {step === 'proposing' && <Reading readers={[]} phaseLabel={phaseLabel} proposing onCancel={cancelRun} />}
      {step === 'propose' && (
        <Propose proposals={proposals} picked={picked} setPicked={setPicked} onBuild={build} riskCeilingNote />
      )}
      {step === 'done' && <Done created={created} onGo={() => navigate('/')} />}
    </div>
  );
}

function Stepper({ step }) {
  const order = ['Understand', 'Explain', 'Align', 'Propose', 'Build'];
  const map = { pick: 0, loading: 0, reading: 0, align: 2, proposing: 3, propose: 3, done: 4 };
  const cur = map[step] ?? 0;
  return (
    <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 22, fontSize: 12 }}>
      {order.map((s, i) => (
        <span key={s} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ padding: '4px 10px', borderRadius: 999, background: i <= cur ? 'var(--accent)' : 'var(--bg-overlay)', color: i <= cur ? '#04121a' : 'var(--text-faint)', fontWeight: 600 }}>{s}</span>
          {i < order.length - 1 && <span style={{ color: 'var(--text-faint)' }}>›</span>}
        </span>
      ))}
    </div>
  );
}

function Pick({ projects, path, setPath, onAdd, onPick }) {
  const [typing, setTyping] = useState(false);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div>
        <h1 style={{ fontSize: 24, margin: '0 0 6px' }}>Understand a project</h1>
        <p style={{ color: 'var(--text-dim)', margin: 0 }}>Point Orrery at a project and it reads the real code first — then explains what it is, in plain English, before suggesting any automation.</p>
      </div>

      <FolderPicker onChoose={(full) => { setPath(full); onAdd(full); }} />

      <div style={{ fontSize: 12, color: 'var(--text-faint)' }}>
        {typing ? (
          <div className="card" style={{ padding: 14, display: 'flex', gap: 10 }}>
            <input className="mono" value={path} onChange={(e) => setPath(e.target.value)} placeholder="~/Documents/Code/my-project"
              onKeyDown={(e) => e.key === 'Enter' && path.trim() && onAdd()}
              style={{ flex: 1, padding: '9px 12px', borderRadius: 10, border: '1px solid var(--hairline)', background: 'var(--bg)', color: 'var(--text)', fontSize: 13 }} />
            <button onClick={() => path.trim() && onAdd()} disabled={!path.trim()} style={primary(!path.trim())}>Go →</button>
          </div>
        ) : (
          <button onClick={() => setTyping(true)} style={{ ...ghost, fontSize: 12 }}>or paste a path</button>
        )}
      </div>

      {projects.length > 0 && (
        <div>
          <div style={{ fontSize: 11, letterSpacing: 1.5, color: 'var(--text-faint)', marginBottom: 10 }} className="mono">ALREADY KNOWN</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {projects.map((p) => (
              <button key={p.id} onClick={() => onPick(p.id)} className="card" style={{ padding: '8px 14px', cursor: 'pointer', fontSize: 13 }}>{p.name}</button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// A Finder-like folder browser over marcus's filesystem.
function FolderPicker({ onChoose }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState(null);
  const requestId = useRef(0);

  function load(path) {
    const id = ++requestId.current;
    setLoading(true); setErr(null);
    api.fsList(path)
      .then((d) => {
        if (id !== requestId.current) return;
        setData(d);
        if (d?.error) setErr(new Error(`Could not read ${d.path || 'that folder'} (${d.error}).`));
        setLoading(false);
      })
      .catch((e) => {
        if (id !== requestId.current) return;
        setErr(e);
        setLoading(false);
      });
  }
  useEffect(() => { load(); }, []);

  const cur = data?.path || '';
  const curName = cur.split('/').filter(Boolean).pop() || cur;
  const entryCount = data?.entries?.length ?? 0;
  const roots = data?.roots || [];
  return (
    <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '12px 16px', borderBottom: '1px solid var(--hairline)' }}>
        <button onClick={() => data?.parent && load(data.parent)} disabled={!data?.parent} style={{ ...ghost, opacity: data?.parent ? 1 : 0.4, padding: '4px 9px' }}>↑ up</button>
        <span className="mono" style={{ fontSize: 12.5, color: 'var(--text-dim)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: 1 }}>{cur || '…'}</span>
        {!loading && !err && <span style={{ color: 'var(--text-faint)', fontSize: 12, whiteSpace: 'nowrap' }}>{entryCount} folder{entryCount === 1 ? '' : 's'}</span>}
        <button onClick={() => load(cur || undefined)} style={{ ...ghost, padding: '4px 9px' }}>retry</button>
        <button onClick={() => cur && onChoose(cur)} disabled={!cur} style={primary(!cur)}>Understand “{curName}” →</button>
      </div>
      {roots.length > 0 && (
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', padding: '8px 16px', borderBottom: '1px solid var(--hairline)', overflowX: 'auto', scrollbarGutter: 'stable' }}>
          {roots.map((root) => (
            <button
              key={root}
              onClick={() => load(root)}
              title={root}
              style={{
                ...ghost,
                padding: '4px 10px',
                color: root === cur ? 'var(--accent)' : 'var(--text-dim)',
                borderColor: root === cur ? 'var(--accent-dim)' : 'var(--hairline)',
                whiteSpace: 'nowrap',
              }}
            >
              {shortPath(root)}
            </button>
          ))}
        </div>
      )}
      <div
        tabIndex={0}
        aria-label="Folders"
        style={{
          maxHeight: 'min(54vh, 520px)',
          minHeight: entryCount > 8 ? 320 : undefined,
          overflowY: 'auto',
          overflowX: 'hidden',
          overscrollBehavior: 'contain',
          WebkitOverflowScrolling: 'touch',
          scrollbarGutter: 'stable',
        }}
      >
        {loading && <div style={{ padding: 16, color: 'var(--text-faint)', fontSize: 13 }}>reading folders…</div>}
        {err && (
          <div style={{ padding: 16, color: 'var(--action)', fontSize: 13 }}>
            <div style={{ marginBottom: 10 }}>{folderError(err)}</div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button onClick={() => load(cur || undefined)} style={ghost}>retry</button>
              {cur && <button onClick={() => onChoose(cur)} style={primary(false)}>Use this path →</button>}
            </div>
          </div>
        )}
        {!loading && !err && data?.entries?.length === 0 && <div style={{ padding: 16, color: 'var(--text-faint)', fontSize: 13 }}>no sub-folders here</div>}
        {!loading && data?.entries?.map((e) => (
          <div key={e.path} onClick={() => load(e.path)} className="dep-row"
            style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '9px 16px', cursor: 'pointer', fontSize: 13.5, borderTop: '1px solid color-mix(in srgb, var(--hairline) 50%, transparent)' }}>
            <span style={{ color: 'var(--text-faint)' }}>📁</span>
            <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{e.name}</span>
            {e.isProject && (
              <button
                onClick={(event) => { event.stopPropagation(); onChoose(e.path); }}
                style={{ ...ghost, color: 'var(--accent)', borderColor: 'var(--accent-dim)', padding: '4px 10px', fontWeight: 700 }}
              >
                Choose
              </button>
            )}
            <button
              onClick={(event) => { event.stopPropagation(); load(e.path); }}
              aria-label={`Open ${e.name}`}
              style={{ ...ghost, padding: '4px 9px' }}
            >
              open
            </button>
          </div>
        ))}
      </div>
      <style>{`.dep-row:hover{background:var(--bg-overlay)}`}</style>
    </div>
  );
}

function shortPath(path) {
  const parts = String(path || '').split('/').filter(Boolean);
  if (!parts.length) return '/';
  const last = parts[parts.length - 1];
  if (parts.length === 1) return 'Home';
  if (parts.slice(-2).join('/') === 'Documents/Code') return 'Code';
  return last;
}

function folderError(err) {
  if (err?.code === 'timeout' || err?.status === 0) return err.message || 'Orrery did not answer.';
  if (err?.status === 401) return 'This browser is not signed in to the Orrery server.';
  if (err?.status === 403) return 'This address is not allowed by the Orrery server.';
  return String(err?.message || err || 'Could not read folders.');
}

function Reading({ readers, phaseLabel, proposing, progress, onCancel }) {
  const all = ['purpose', 'map', 'phase', 'risk', 'checks'];
  const done = progress?.done || 0;
  const total = progress?.total || 5;
  const pct = proposing ? null : Math.round((done / total) * 100);
  return (
    <div className="card" style={{ padding: 28 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
        <div style={{ fontSize: 18, fontWeight: 700 }}>{proposing ? 'Designing loops' : 'Reading the code'}</div>
        {onCancel && <button onClick={onCancel} style={ghost}>cancel</button>}
      </div>
      <div style={{ color: 'var(--text-dim)', margin: '4px 0 16px', fontSize: 13 }}>
        {phaseLabel || '…'} <span style={{ color: 'var(--text-faint)' }}>· usually a minute or two</span>
      </div>
      {pct != null && (
        <div style={{ height: 6, background: 'var(--bg)', borderRadius: 999, overflow: 'hidden', marginBottom: 18 }}>
          <div style={{ width: `${Math.max(5, pct)}%`, height: '100%', background: 'var(--accent)', transition: 'width 0.5s ease' }} />
        </div>
      )}
      {!proposing && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {all.map((k) => {
            const r = readers.find((x) => x.key === k);
            const state = !r ? 'wait' : r.done ? (r.ok ? 'done' : 'warn') : 'run';
            return (
              <div key={k} style={{ display: 'flex', alignItems: 'center', gap: 12, fontSize: 14 }}>
                <span style={{ width: 18, color: state === 'done' ? 'var(--ok)' : state === 'warn' ? 'var(--warn)' : 'var(--text-faint)' }}>{state === 'done' ? '✓' : state === 'warn' ? '!' : state === 'run' ? <Spinner /> : '·'}</span>
                <span style={{ color: state === 'wait' ? 'var(--text-faint)' : 'var(--text)' }}>{READER_TITLES[k]}</span>
                <span style={{ color: 'var(--text-faint)', fontSize: 12 }}>{state === 'run' ? 'reading…' : state === 'done' ? 'done' : ''}</span>
              </div>
            );
          })}
        </div>
      )}
      {proposing && <div style={{ marginTop: 4 }}><Spinner /></div>}
    </div>
  );
}

function Align({ brief, setBrief, editingBrief, setEditingBrief, questions, answers, setAnswers, intent, setIntent, onSubmit }) {
  const [showQuestions, setShowQuestions] = useState(false);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
          <h1 style={{ fontSize: 22, margin: '0 0 4px' }}>Here's what I think this project is</h1>
          <button onClick={() => setEditingBrief((e) => !e)} style={ghost}>{editingBrief ? 'done editing' : 'something wrong? edit'}</button>
        </div>
        <p style={{ color: 'var(--text-dim)', margin: '0 0 12px', fontSize: 13 }}>Read it, fix anything I got wrong, then tell me what you want below.</p>
        {editingBrief
          ? <textarea value={brief} onChange={(e) => setBrief(e.target.value)} style={textarea(280)} />
          : <div className="card" style={{ padding: 22 }}><Markdownish text={brief} /></div>}
      </div>

      {/* The primary input: say it in your own words. */}
      <div className="card" style={{ padding: 18, borderColor: 'var(--accent-dim)' }}>
        <div style={{ fontSize: 15, fontWeight: 700, marginBottom: 4 }}>In your own words — what should this loop do?</div>
        <div style={{ fontSize: 13, color: 'var(--text-dim)', marginBottom: 10 }}>This is the most important input. Describe the job, how often, and what "good" looks like. Plain English — no need to answer anything else.</div>
        <textarea value={intent} onChange={(e) => setIntent(e.target.value)} autoFocus
          placeholder="e.g. Run my nightly regression check repeatedly and show pass rate, newest failures, and the files most likely involved. If it fails, open an ACTION item with the exact command output…"
          style={textarea(150)} />
      </div>

      {questions.length > 0 && (
        <div>
          <button onClick={() => setShowQuestions((s) => !s)} style={{ ...ghost, fontSize: 12 }}>
            {showQuestions ? 'hide' : 'optional:'} {questions.length} questions I had {showQuestions ? '' : '(skip if your description above covers it)'}
          </button>
          {showQuestions && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14, marginTop: 12 }}>
              {questions.map((q) => (
                <div key={q.id} className="card" style={{ padding: 16 }}>
                  <div style={{ fontSize: 14, fontWeight: 600 }}>{q.q}</div>
                  {q.why && <div style={{ fontSize: 12, color: 'var(--text-faint)', margin: '2px 0 8px' }}>{q.why}</div>}
                  <textarea value={answers[q.id] || ''} onChange={(e) => setAnswers((a) => ({ ...a, [q.id]: e.target.value }))}
                    placeholder="plain English is fine…" style={textarea(64)} />
                </div>
              ))}
            </div>
          )}
        </div>
      )}
      <div>
        <button onClick={onSubmit} style={primary(false)}>Suggest loops →</button>
      </div>
    </div>
  );
}

function Propose({ proposals, picked, setPicked, onBuild }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div>
        <h1 style={{ fontSize: 22, margin: '0 0 4px' }}>Loops that fit where this project actually is</h1>
        <p style={{ color: 'var(--text-dim)', margin: 0, fontSize: 13 }}>Pick the ones to build. Each is born read-only and earns more autonomy by proving itself.</p>
      </div>
      {!proposals.length && <div className="card" style={{ padding: 20, color: 'var(--text-faint)' }}>No proposals came back — try editing the brief with more detail and re-running.</div>}
      {proposals.map((p) => (
        <label key={p.name} className="card" style={{ padding: 18, cursor: 'pointer', borderColor: picked[p.name] ? 'var(--accent)' : 'var(--hairline)' }}>
          <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
            <input type="checkbox" checked={!!picked[p.name]} onChange={(e) => setPicked((x) => ({ ...x, [p.name]: e.target.checked }))} style={{ marginTop: 4 }} />
            <div style={{ flex: 1 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span className="mono" style={{ fontWeight: 700 }}>{p.name}</span>
                <Tag>{p.cadence}</Tag>
                <Tag color={RISK[p.risk]?.color}>{p.risk}</Tag>
              </div>
              <p style={{ color: 'var(--text-dim)', fontSize: 13.5, margin: '8px 0 0', lineHeight: 1.55 }}>{p.summary}</p>
              <details style={{ marginTop: 10 }}>
                <summary style={{ cursor: 'pointer', fontSize: 12, color: 'var(--text-faint)' }}>see the spec</summary>
                <pre className="mono" style={{ fontSize: 11.5, color: 'var(--text-dim)', whiteSpace: 'pre-wrap', background: 'var(--bg)', padding: 12, borderRadius: 8, marginTop: 8 }}>{p.spec}</pre>
              </details>
            </div>
          </div>
        </label>
      ))}
      <div>
        <button onClick={onBuild} disabled={!Object.values(picked).some(Boolean)} style={primary(!Object.values(picked).some(Boolean))}>
          Build selected →
        </button>
      </div>
    </div>
  );
}

function Done({ created, onGo }) {
  return (
    <div className="card" style={{ padding: 40, textAlign: 'center' }}>
      <div style={{ fontSize: 22, fontWeight: 700, marginBottom: 8 }}>{created.length ? `${created.length} loop${created.length > 1 ? 's' : ''} created.` : 'Nothing built.'}</div>
      {created.length > 0 && <div style={{ color: 'var(--text-dim)', marginBottom: 18 }}>They're in the sky now — {created.join(', ')}. Born read-only; run one and it starts earning trust.</div>}
      <button onClick={onGo} style={primary(false)}>See them in the sky →</button>
    </div>
  );
}

// --- bits -----------------------------------------------------------------
function Markdownish({ text }) {
  const blocks = (text || '').split(/\n{2,}/);
  return (
    <div style={{ lineHeight: 1.6, fontSize: 14.5, color: 'var(--text)' }}>
      {blocks.map((b, i) => {
        const h = b.match(/^#{1,3}\s+(.*)$/);
        if (h) return <h3 key={i} style={{ fontSize: 14, letterSpacing: 0.3, color: 'var(--accent)', margin: '16px 0 4px', textTransform: 'none' }}>{h[1]}</h3>;
        if (/^[-*]\s+/m.test(b)) {
          return <ul key={i} style={{ margin: '4px 0', paddingLeft: 20 }}>{b.split('\n').map((li, j) => <li key={j} style={{ margin: '2px 0' }}>{inline(li.replace(/^[-*]\s+/, ''))}</li>)}</ul>;
        }
        return <p key={i} style={{ margin: '6px 0', color: 'var(--text-dim)' }}>{inline(b)}</p>;
      })}
    </div>
  );
}
function inline(s) {
  // bold **x** -> <b>, safe (text nodes only)
  const parts = String(s).split(/(\*\*[^*]+\*\*)/g);
  return parts.map((p, i) => p.startsWith('**') && p.endsWith('**') ? <b key={i} style={{ color: 'var(--text)' }}>{p.slice(2, -2)}</b> : p);
}
function Tag({ children, color }) {
  return <span style={{ fontSize: 11.5, padding: '2px 8px', borderRadius: 999, border: '1px solid var(--hairline)', color: color || 'var(--text-dim)' }} className="mono">{children}</span>;
}
function Spinner() { return <span style={{ display: 'inline-block', width: 12, height: 12, border: '2px solid var(--hairline)', borderTopColor: 'var(--accent)', borderRadius: '50%', animation: 'spin 0.8s linear infinite' }} />; }
function upsert(arr, item) { const i = arr.findIndex((x) => x.key === item.key); if (i === -1) return [...arr, item]; const c = [...arr]; c[i] = { ...c[i], ...item }; return c; }

const primary = (disabled) => ({ padding: '11px 18px', borderRadius: 10, border: 'none', background: disabled ? 'var(--hairline)' : 'var(--accent)', color: disabled ? 'var(--text-faint)' : '#04121a', fontWeight: 700, fontSize: 14, cursor: disabled ? 'default' : 'pointer' });
const ghost = { background: 'transparent', border: '1px solid var(--hairline)', borderRadius: 8, color: 'var(--text-dim)', fontSize: 12, padding: '4px 10px', cursor: 'pointer' };
const textarea = (h) => ({ width: '100%', minHeight: h, padding: 12, borderRadius: 10, border: '1px solid var(--hairline)', background: 'var(--bg)', color: 'var(--text)', fontSize: 13.5, fontFamily: 'inherit', resize: 'vertical' });
