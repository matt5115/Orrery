// spec.js — parse / edit / serialize a loop spec (.claude/loops/<name>.md)
//
// Round-trip contract: serialize(parse(raw)) === raw. We keep the original raw
// text and apply only surgical, line-level edits for changed header fields, so a
// power user's hand-edits, comments, and unknown lines are never destroyed.
//
// Spec shape:
//   # loop: <name>
//   cadence: <human>
//   runtime: launchd | schedule | github-actions | interactive
//   risk: read-only | draft-local | draft-pr
//   model: haiku | sonnet | opus
//   allowed_tools: <comma list>
//   timeout_s: <int>
//   goal_type: finite | ongoing
//   goal_label: <short plain-English mission>
//   <blank>
//   TASK: ...
//   DONE WHEN: ...
//   HEALTHY WHEN: ...
//   PROGRESS SIGNALS: ...
//   may do: ...
//   never: ...

export const HEADER_KEYS = ['cadence', 'runtime', 'risk', 'model', 'allowed_tools', 'timeout_s', 'goal_type', 'goal_label'];
export const RISK_TIERS = ['read-only', 'draft-local', 'draft-pr'];
export const RUNTIMES = ['launchd', 'schedule', 'github-actions', 'interactive'];
export const MODELS = ['haiku', 'sonnet', 'opus', 'fable'];

const NAME_RE = /^#\s*loop:\s*(.+?)\s*$/i;
const HEADER_RE = /^([a-z_]+):\s*(.*)$/i;

function splitTools(value) {
  if (!value) return [];
  return value.split(',').map((t) => t.trim()).filter(Boolean);
}

function extractSection(lines, label) {
  // Body sections start with "LABEL:" and run until the next known section or EOF.
  const markers = ['TASK', 'DONE WHEN', 'HEALTHY WHEN', 'PROGRESS SIGNALS', 'may do', 'never'];
  const startIdx = lines.findIndex((l) => l.toLowerCase().startsWith(label.toLowerCase() + ':'));
  if (startIdx === -1) return null;
  const first = lines[startIdx].slice(label.length + 1).trim();
  const rest = [];
  for (let i = startIdx + 1; i < lines.length; i++) {
    const l = lines[i];
    if (markers.some((m) => m !== label && l.toLowerCase().startsWith(m.toLowerCase() + ':'))) break;
    rest.push(l);
  }
  return [first, ...rest].join('\n').trim();
}

export function parse(raw) {
  const lines = raw.split('\n');
  const header = {};
  const headerLineIndex = {};
  let name = null;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const nameMatch = line.match(NAME_RE);
    if (nameMatch && name === null) {
      name = nameMatch[1];
      continue;
    }
    const m = line.match(HEADER_RE);
    if (m) {
      const key = m[1].toLowerCase();
      if (HEADER_KEYS.includes(key) && !(key in header)) {
        header[key] = m[2].trim();
        headerLineIndex[key] = i;
      }
    }
  }

  return {
    name,
    cadence: header.cadence ?? '',
    runtime: header.runtime ?? 'launchd',
    risk: header.risk ?? 'read-only',
    model: header.model ?? 'sonnet',
    allowedTools: splitTools(header.allowed_tools),
    timeoutS: header.timeout_s ? parseInt(header.timeout_s, 10) : null,
    goalType: header.goal_type ?? null,
    goalLabel: header.goal_label ?? null,
    task: extractSection(lines, 'TASK'),
    doneWhen: extractSection(lines, 'DONE WHEN'),
    healthyWhen: extractSection(lines, 'HEALTHY WHEN'),
    progressSignals: extractSection(lines, 'PROGRESS SIGNALS'),
    mayDo: extractSection(lines, 'may do'),
    never: extractSection(lines, 'never'),
    raw,
    _headerLineIndex: headerLineIndex,
    _dirty: {},
  };
}

// Mark a header field for surgical replacement. Returns a new spec object.
export function withField(spec, key, value) {
  if (!HEADER_KEYS.includes(key)) throw new Error(`unknown header field: ${key}`);
  return { ...spec, _dirty: { ...spec._dirty, [key]: String(value) } };
}

// Promote/demote the risk tier by one step, capped at a ceiling. Returns
// { spec, from, to, changed } so callers can show the literal one-line diff.
export function changeRisk(spec, direction, ceiling = 'draft-pr') {
  const order = RISK_TIERS;
  const cur = order.indexOf(spec.risk);
  const cap = order.indexOf(ceiling);
  let next = cur;
  if (direction === 'promote') next = Math.min(cur + 1, cap);
  else if (direction === 'demote') next = Math.max(cur - 1, 0);
  const to = order[next];
  return { spec: withField(spec, 'risk', to), from: spec.risk, to, changed: to !== spec.risk };
}

export function serialize(spec) {
  // No raw (a brand-new spec) -> render canonical form.
  if (spec.raw == null) return render(spec);
  const dirtyKeys = Object.keys(spec._dirty || {});
  if (dirtyKeys.length === 0) return spec.raw; // identity round-trip

  const lines = spec.raw.split('\n');
  for (const key of dirtyKeys) {
    const value = spec._dirty[key];
    const idx = spec._headerLineIndex?.[key];
    if (idx != null && idx < lines.length) {
      lines[idx] = `${key}: ${value}`;
    } else {
      // Header key absent in original — insert after the last present header line.
      const lastHeaderIdx = Math.max(-1, ...Object.values(spec._headerLineIndex || {}));
      lines.splice(lastHeaderIdx + 1, 0, `${key}: ${value}`);
    }
  }
  return lines.join('\n');
}

// Canonical render for brand-new specs (the wizard path).
export function render({
  name,
  cadence,
  runtime = 'launchd',
  risk = 'read-only',
  model = 'sonnet',
  allowedTools = [],
  timeoutS = 900,
  goalType,
  goalLabel,
  task = '',
  doneWhen = '',
  healthyWhen = '',
  progressSignals = '',
  mayDo = '',
  never = '',
}) {
  const lines = [
    `# loop: ${name}`,
    `cadence: ${cadence}`,
    `runtime: ${runtime}`,
    `risk: ${risk}`,
    `model: ${model}`,
    `allowed_tools: ${allowedTools.join(',')}`,
    `timeout_s: ${timeoutS}`,
  ];
  if (goalType) lines.push(`goal_type: ${goalType}`);
  if (goalLabel) lines.push(`goal_label: ${goalLabel}`);
  lines.push('');
  lines.push(`TASK: ${task}`);
  if (doneWhen) lines.push(`DONE WHEN: ${doneWhen}`);
  if (healthyWhen) lines.push(`HEALTHY WHEN: ${healthyWhen}`);
  if (progressSignals) lines.push(`PROGRESS SIGNALS: ${progressSignals}`);
  lines.push(`may do: ${mayDo}`);
  lines.push(`never: ${never}`);
  lines.push('');
  return lines.join('\n');
}
