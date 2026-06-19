// api.js — single fetch client. Reads the bearer token from the URL fragment
// (#t=...), keeps it in sessionStorage, and injects it on every call. The
// 409-confirm loop is a first-class capability: any mutating call can return a
// ConfirmRequired the caller catches, shows the dialog, then retries.

function readToken() {
  // Persist in localStorage so the token survives refreshes, new tabs, and
  // restarts. Once you've opened the app with #t=..., every later load is signed
  // in. (Migrate any older sessionStorage value forward.)
  const m = location.hash.match(/[#&]t=([a-f0-9]+)/i);
  if (m) {
    localStorage.setItem('orrery_token', m[1]);
    history.replaceState(null, '', location.pathname + location.search);
    return m[1];
  }
  return localStorage.getItem('orrery_token') || sessionStorage.getItem('orrery_token') || '';
}

let TOKEN = readToken();
export function token() { return TOKEN; }

export class ApiError extends Error {
  constructor(status, code, message) { super(message || code); this.status = status; this.code = code; }
}
export class ConfirmRequired extends Error {
  constructor(confirmToken, preview) { super('confirm required'); this.confirmToken = confirmToken; this.preview = preview; }
}

async function request(method, path, body, { confirm, timeoutMs = 15000 } = {}) {
  const headers = { Authorization: `Bearer ${TOKEN}` };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (confirm) headers['X-Confirm'] = confirm;
  const controller = new AbortController();
  const timeout = timeoutMs ? setTimeout(() => controller.abort(), timeoutMs) : null;
  let res;
  try {
    res = await fetch(`/api${path}`, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined, signal: controller.signal });
  } catch (e) {
    if (e?.name === 'AbortError') throw new ApiError(0, 'timeout', 'Orrery did not answer. Check that the server is still running and reachable.');
    throw e;
  } finally {
    if (timeout) clearTimeout(timeout);
  }
  if (res.status === 409) {
    const j = await res.json();
    if (j.needsConfirm) throw new ConfirmRequired(j.confirmToken, j.preview);
    throw new ApiError(409, j.code || 'conflict', j.error);
  }
  if (!res.ok) {
    let j = {};
    try { j = await res.json(); } catch { /* non-json */ }
    throw new ApiError(res.status, j.code, j.error || res.statusText);
  }
  return res.status === 204 ? null : res.json();
}

export const api = {
  health: () => request('GET', '/health'),
  projects: () => request('GET', '/projects'),
  loops: () => request('GET', '/loops'),
  loop: (id, name) => request('GET', `/loops/${id}/${name}`),
  kpis: () => request('GET', '/kpis'),
  triage: () => request('GET', '/triage'),
  runs: (q = '') => request('GET', `/runs${q}`),
  setupStatus: () => request('GET', '/setup/status'),
  cadencePreview: (cadence) => request('POST', '/cadence/preview', { cadence }),

  // mutating (may throw ConfirmRequired)
  acceptTriage: (id, project, confirm) => request('POST', `/triage/${id}/accept`, { project }, { confirm }),
  rejectTriage: (id, project, confirm) => request('POST', `/triage/${id}/reject`, { project }, { confirm }),
  runNow: (id, name, confirm) => request('POST', `/loops/${id}/${name}/run`, {}, { confirm }),
  runStatus: (runId) => request('GET', `/runs/${runId}/status`),
  cancelRun: (runId) => request('POST', `/runs/${runId}/cancel`, {}),
  setDisabled: (id, name, disabled) => request('POST', `/loops/${id}/${name}/set-disabled`, { disabled }),
  schedule: (id, name, action, confirm) => request('POST', `/loops/${id}/${name}/schedule/${action}`, {}, { confirm }),
  trust: (id, name, dir, confirm) => request('POST', `/loops/${id}/${name}/trust/${dir}`, {}, { confirm }),
  killSwitch: (on, confirm) => request('POST', '/killswitch', { on }, { confirm }),

  // Understand-first loop builder
  fsList: (path) => request('GET', `/fs/list${path ? `?path=${encodeURIComponent(path)}` : ''}`),
  addProject: (path) => request('POST', '/projects/add', { path }),
  understandStart: (id) => request('POST', `/understand/${id}/start`, {}),
  getUnderstanding: (id) => request('GET', `/understand/${id}`),
  saveAnswers: (id, answers, brief) => request('POST', `/understand/${id}/answers`, { answers, brief }),
  propose: (id) => request('POST', `/understand/${id}/propose`, {}),
  jobStatus: (jobId) => request('GET', `/jobs/${jobId}`),
  cancelJob: (jobId) => request('POST', `/jobs/${jobId}/cancel`, {}),
  createLoop: (id, name, markdown, confirm) => request('POST', `/loops/${id}/create`, { name, markdown }, { confirm }),
};

// EventSource with the token as a query param (EventSource can't set headers).
export function eventSource(path) {
  return new EventSource(`/api${path}${path.includes('?') ? '&' : '?'}token=${TOKEN}`);
}
