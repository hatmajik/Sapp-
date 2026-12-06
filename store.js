// App state: settings, voice range, practice history, custom drills and
// achievements, persisted as JSON in localStorage.
// Pure module: storage is injected, no DOM access.

export const STORAGE_KEY = 'ovt-state-v1';

export const DEFAULT_SETTINGS = {
  headphones: true,
  gateDb: -50,
  instrument: 'piano',
  volume: 0.8,
  clickVolume: 0.6,
  a4: 440,
  latencyMs: 0,
  tolerance: 'standard',
  octaveFold: false,
  naming: 'letter',
  accidentals: 'sharp',
  dailyGoalMin: 15,
  theme: 'dark',
  keepAwake: true,
};

const ENUMS = {
  instrument: ['piano', 'soft', 'organ'],
  tolerance: ['relaxed', 'standard', 'strict'],
  naming: ['letter', 'solfege'],
  accidentals: ['sharp', 'flat'],
  theme: ['system', 'dark', 'light'],
};

const RANGES = {
  gateDb: [-80, -20],
  volume: [0, 1],
  clickVolume: [0, 1],
  a4: [415, 466],
  latencyMs: [-500, 500],
  dailyGoalMin: [1, 120],
};

const CAPS = { drills: 2000, sustain: 500, pitch: 500, range: 500 };

export const ACHIEVEMENTS = [
  { id: 'first-drill', name: 'First steps', description: 'Finish your first drill.' },
  { id: 'three-stars', name: 'Three stars', description: 'Score 85% or more on a drill.' },
  { id: 'streak-7', name: 'One-week streak', description: 'Practice 7 days in a row.' },
  { id: 'streak-30', name: 'Month of singing', description: 'Practice 30 days in a row.' },
  { id: 'minutes-100', name: '100 minutes', description: 'Practice for 100 minutes in total.' },
  { id: 'range-wider', name: 'Range grew', description: 'Measure a wider range than in your first test.' },
  { id: 'pitch-90', name: 'Sharp ears', description: 'Score 90% or more on the pitch test.' },
  { id: 'hard-level', name: 'From memory', description: 'Score 70% or more on a Hard drill.' },
  { id: 'sustain-15', name: 'Long breath', description: 'Hold a note in tune for 15 seconds.' },
  { id: 'custom-drill', name: 'Composer', description: 'Make your own drill.' },
];

export function defaultState() {
  return {
    version: 1,
    onboarded: false,
    settings: { ...DEFAULT_SETTINGS },
    profile: null,
    history: { range: [], pitch: [], drills: [], sustain: [], practice: {} },
    customDrills: [],
    achievements: {},
    levels: {},
  };
}

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isStr = (v) => typeof v === 'string';

function sanitizeSettings(raw) {
  const out = { ...DEFAULT_SETTINGS };
  if (!isObj(raw)) return out;
  for (const [key, def] of Object.entries(DEFAULT_SETTINGS)) {
    const v = raw[key];
    if (typeof v !== typeof def) continue;
    if (ENUMS[key] && !ENUMS[key].includes(v)) continue;
    if (RANGES[key] && (!isNum(v) || v < RANGES[key][0] || v > RANGES[key][1])) continue;
    out[key] = v;
  }
  return out;
}

function sanitizeProfile(p) {
  if (!isObj(p) || !isNum(p.low) || !isNum(p.high) || p.low >= p.high || p.low < 21 || p.high > 108) return null;
  return {
    low: p.low,
    high: p.high,
    source: ['preset', 'test', 'manual'].includes(p.source) ? p.source : 'manual',
    updated: isStr(p.updated) ? p.updated : '',
  };
}

const VALID_ENTRY = {
  range: (e) => isNum(e.low) && isNum(e.high),
  pitch: (e) => isNum(e.accuracy),
  drills: (e) => isStr(e.drillId) && isStr(e.level) && isNum(e.score),
  sustain: (e) => isNum(e.midi) && isNum(e.longestHold),
};

function sanitizeList(list, kind) {
  if (!Array.isArray(list)) return [];
  const ok = list.filter((e) => isObj(e) && isStr(e.date) && VALID_ENTRY[kind](e));
  if (kind === 'drills') for (const e of ok) if (!Array.isArray(e.notes)) e.notes = [];
  return ok.slice(-CAPS[kind]);
}

function sanitizePractice(p) {
  const out = {};
  if (!isObj(p)) return out;
  for (const [k, v] of Object.entries(p)) if (/^\d{4}-\d{2}-\d{2}$/.test(k) && isNum(v) && v >= 0) out[k] = v;
  return out;
}

function sanitizeDrill(d) {
  if (!isObj(d) || !isStr(d.id) || !isStr(d.name) || !Array.isArray(d.steps) || !d.steps.length) return null;
  if (!d.steps.every((st) => isObj(st) && isNum(st.s) && isNum(st.b) && st.b > 0)) return null;
  return {
    ...d,
    group: 'custom',
    kind: 'pattern',
    bpm: isNum(d.bpm) && d.bpm >= 30 && d.bpm <= 240 ? d.bpm : 96,
    tip: isStr(d.tip) ? d.tip : 'Your own drill.',
  };
}

export function sanitize(raw) {
  const s = defaultState();
  if (!isObj(raw)) return s;
  s.onboarded = raw.onboarded === true;
  s.settings = sanitizeSettings(raw.settings);
  s.profile = sanitizeProfile(raw.profile);
  const h = isObj(raw.history) ? raw.history : {};
  for (const kind of ['range', 'pitch', 'drills', 'sustain']) s.history[kind] = sanitizeList(h[kind], kind);
  s.history.practice = sanitizePractice(h.practice);
  s.customDrills = Array.isArray(raw.customDrills) ? raw.customDrills.map(sanitizeDrill).filter(Boolean) : [];
  if (isObj(raw.achievements)) {
    for (const [k, v] of Object.entries(raw.achievements)) if (isStr(v)) s.achievements[k] = v;
  }
  if (isObj(raw.levels)) {
    for (const [k, v] of Object.entries(raw.levels)) if (['easy', 'medium', 'hard'].includes(v)) s.levels[k] = v;
  }
  return s;
}

const pad = (n) => String(n).padStart(2, '0');

export function dayKey(date = new Date()) {
  const d = new Date(date);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function streak(practice, now = new Date()) {
  const d = new Date(now);
  if ((practice[dayKey(d)] ?? 0) < 60) d.setDate(d.getDate() - 1);
  let count = 0;
  while ((practice[dayKey(d)] ?? 0) >= 60) {
    count++;
    d.setDate(d.getDate() - 1);
  }
  return count;
}

export function addPractice(state, seconds, date = new Date()) {
  if (!(seconds > 0)) return;
  const key = dayKey(date);
  state.history.practice[key] = Math.round(((state.history.practice[key] ?? 0) + seconds) * 10) / 10;
}

function pushCapped(state, kind, entry) {
  const list = state.history[kind];
  list.push(entry);
  if (list.length > CAPS[kind]) list.splice(0, list.length - CAPS[kind]);
}

const round = (v, places) => (typeof v === 'number' ? Math.round(v * 10 ** places) / 10 ** places : v);
const NOTE_DETAIL_DAYS = 30;

// Per-note detail feeds the coach's insights, which only look back a few
// weeks. Rounding it and dropping it from older runs keeps the saved state
// far below the ~5 MB browsers allow, even after thousands of runs.
export function recordDrill(state, entry) {
  pushCapped(state, 'drills', {
    ...entry,
    notes: (entry.notes ?? []).slice(0, 64).map((n) => ({
      midi: n.midi, meanCents: round(n.meanCents, 1), inTune: round(n.inTune, 2), onsetError: round(n.onsetError, 3),
    })),
  });
  const cutoff = new Date(entry.date).getTime() - NOTE_DETAIL_DAYS * 86400000;
  for (const e of state.history.drills) {
    if (e.notes.length && new Date(e.date).getTime() < cutoff) e.notes = [];
  }
}

export function recordRange(state, entry) {
  pushCapped(state, 'range', entry);
  state.profile = { low: entry.low, high: entry.high, source: 'test', updated: entry.date };
}

export function recordPitch(state, entry) {
  pushCapped(state, 'pitch', entry);
}

export function recordSustain(state, entry) {
  pushCapped(state, 'sustain', entry);
}

export function addCustomDrill(state, drill) {
  const i = state.customDrills.findIndex((d) => d.id === drill.id);
  if (i >= 0) state.customDrills[i] = drill;
  else state.customDrills.push(drill);
}

export function removeCustomDrill(state, id) {
  state.customDrills = state.customDrills.filter((d) => d.id !== id);
}

export function bestScore(state, drillId, level) {
  let best = null;
  for (const e of state.history.drills) {
    if (e.drillId === drillId && e.level === level && !e.practice && (best === null || e.score > best)) best = e.score;
  }
  return best;
}

export function checkAchievements(state, now = new Date()) {
  const h = state.history;
  const runs = h.drills.filter((e) => !e.practice);
  const totalSeconds = Object.values(h.practice).reduce((a, b) => a + b, 0);
  const days = streak(h.practice, now);
  const span = (e) => e.high - e.low;
  const earned = {
    'first-drill': h.drills.length > 0,
    'three-stars': runs.some((e) => e.stars === 3 || e.score >= 85),
    'streak-7': days >= 7,
    'streak-30': days >= 30,
    'minutes-100': totalSeconds >= 6000,
    'range-wider': h.range.length >= 2 && span(h.range.at(-1)) > span(h.range[0]),
    'pitch-90': h.pitch.some((e) => e.accuracy >= 90),
    'hard-level': runs.some((e) => e.level === 'hard' && e.score >= 70),
    'sustain-15': h.sustain.some((e) => e.longestHold >= 15),
    'custom-drill': state.customDrills.length > 0,
  };
  const fresh = [];
  for (const a of ACHIEVEMENTS) {
    if (earned[a.id] && !state.achievements[a.id]) {
      state.achievements[a.id] = now.toISOString();
      fresh.push(a.id);
    }
  }
  return fresh;
}

const LEVEL_ORDER = ['easy', 'medium', 'hard'];
const entryKey = (e) => [e.date, e.drillId, e.level, e.midi, e.low, e.high].join('|');

function mergeStates(a, b) {
  const out = sanitize(JSON.parse(JSON.stringify(a)));
  for (const kind of ['range', 'pitch', 'drills', 'sustain']) {
    const seen = new Set(out.history[kind].map(entryKey));
    for (const e of b.history[kind]) if (!seen.has(entryKey(e))) out.history[kind].push(e);
    out.history[kind].sort((x, y) => (x.date < y.date ? -1 : x.date > y.date ? 1 : 0));
    out.history[kind] = out.history[kind].slice(-CAPS[kind]);
  }
  for (const [k, v] of Object.entries(b.history.practice)) {
    out.history.practice[k] = Math.max(out.history.practice[k] ?? 0, v);
  }
  for (const d of b.customDrills) addCustomDrill(out, d);
  for (const [k, v] of Object.entries(b.achievements)) {
    if (!out.achievements[k] || v < out.achievements[k]) out.achievements[k] = v;
  }
  for (const [k, v] of Object.entries(b.levels)) {
    if (LEVEL_ORDER.indexOf(v) > LEVEL_ORDER.indexOf(out.levels[k])) out.levels[k] = v;
  }
  if (b.profile && (!out.profile || (b.profile.updated || '') > (out.profile.updated || ''))) out.profile = b.profile;
  out.onboarded = a.onboarded || b.onboarded;
  return out;
}

export function createStore(storage = globalThis.localStorage) {
  const listeners = new Set();
  let lastError = null;
  let state;
  try {
    const raw = storage?.getItem(STORAGE_KEY);
    state = raw ? sanitize(JSON.parse(raw)) : defaultState();
  } catch (e) {
    state = defaultState();
    lastError = e;
  }

  const save = () => {
    try {
      storage?.setItem(STORAGE_KEY, JSON.stringify(state));
      lastError = null;
    } catch (e) {
      lastError = e;
    }
  };
  const notify = () => {
    for (const fn of listeners) fn(state);
  };

  return {
    get state() { return state; },
    get lastError() { return lastError; },
    update(fn) {
      fn(state);
      save();
      notify();
    },
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    exportData() {
      return JSON.stringify({ app: 'open-vocal-trainer', exported: new Date().toISOString(), ...state }, null, 2);
    },
    importData(json, mode = 'replace') {
      let parsed;
      try {
        parsed = JSON.parse(json);
      } catch {
        return { ok: false, error: "That file isn't a backup from this app (it isn't valid JSON)." };
      }
      if (!isObj(parsed) || (parsed.app !== 'open-vocal-trainer' && !isObj(parsed.history) && !isObj(parsed.settings))) {
        return { ok: false, error: "That file doesn't look like an Open Vocal Trainer backup." };
      }
      const incoming = sanitize(parsed);
      state = mode === 'merge' ? mergeStates(state, incoming) : incoming;
      save();
      notify();
      return { ok: true };
    },
    reset() {
      state = defaultState();
      save();
      notify();
    },
  };
}
