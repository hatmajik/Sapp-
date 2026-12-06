// The drill library and the run builder that turns a drill into timed
// segments (keys, phrases or notes) for the session engine to play and score.
// Pure module: no DOM access.

import { SAFE_MIN, SAFE_MAX, parseDegrees, noteName } from './music.js';

export const GROUPS = [
  { id: 'warmup', name: 'Warm-ups' },
  { id: 'scales', name: 'Scales' },
  { id: 'arpeggios', name: 'Arpeggios' },
  { id: 'leaps', name: 'Leaps & agility' },
  { id: 'ear', name: 'Ear training' },
  { id: 'custom', name: 'My drills' },
];

export const LEVELS = ['practice', 'easy', 'medium', 'hard'];

export const INTERVAL_NAMES = [
  'unison', 'minor 2nd', 'major 2nd', 'minor 3rd', 'major 3rd', 'perfect 4th', 'tritone',
  'perfect 5th', 'minor 6th', 'major 6th', 'minor 7th', 'major 7th', 'octave',
];

// Semitone list -> steps: every note `b` beats, the last one `last` beats.
const seq = (semis, b = 1, last = 2) => semis.map((s, i) => ({ s, b: i === semis.length - 1 ? last : b }));

const staccato = () => {
  const steps = [];
  for (const s of [0, 4, 7, 12, 7, 4]) steps.push({ s, b: 0.5 }, { s: 0, b: 0.5, rest: true });
  steps.push({ s: 0, b: 2 });
  return steps;
};

const pattern = (id, name, group, bpm, steps, tip, extra = {}) => ({ id, name, group, kind: 'pattern', bpm, steps, tip, ...extra });
const ear = (id, name, kind, bpm, tip) => ({ id, name, group: 'ear', kind, bpm, tip });

export const DRILLS = [
  pattern('glide-fifth', 'Glide 1–5–1', 'warmup', 72,
    [{ s: 0, b: 2, glide: true }, { s: 7, b: 2, glide: true }, { s: 0, b: 1 }],
    'Slide smoothly on a lip trill or "ng", with no bumps between notes.'),
  pattern('siren-octave', 'Octave siren 1–8–1', 'warmup', 72,
    [{ s: 0, b: 3, glide: true }, { s: 12, b: 3, glide: true }, { s: 0, b: 1 }],
    'Like a siren on "woo": stay light and let the voice flip without pushing.'),
  pattern('cooldown-glide', 'Cool-down glide 5–1', 'warmup', 66,
    [{ s: 7, b: 3, glide: true }, { s: 0, b: 2 }],
    'Easy and quiet on a hum. Let the voice relax on the way down.'),
  pattern('five-tone', 'Five-tone scale', 'warmup', 100, seq([0, 2, 4, 5, 7, 5, 4, 2, 0]),
    'Lip trill or "ma". Keep it light as it rises.'),
  pattern('descending-five', 'Descending five', 'warmup', 90, seq([7, 5, 4, 2, 0]),
    'Start the top note gently and carry that lightness down.'),

  pattern('major-scale', 'Major scale', 'scales', 120, seq([0, 2, 4, 5, 7, 9, 11, 12, 11, 9, 7, 5, 4, 2, 0]),
    'One breath per scale. Keep every step the same size.'),
  pattern('nine-tone', 'Nine-tone scale', 'scales', 80, seq([0, 2, 4, 5, 7, 9, 11, 12, 14, 12, 11, 9, 7, 5, 4, 2, 0], 0.5, 1),
    'Light and quick on "ah". Think of the top as a lift, not a reach.'),
  pattern('minor-five', 'Minor five-tone', 'scales', 100, seq([0, 2, 3, 5, 7, 5, 3, 2, 0]),
    'Listen for the minor third: it sits lower than you expect.', { minor: true }),
  pattern('chromatic', 'Chromatic steps', 'scales', 90, seq([0, 1, 2, 3, 4, 3, 2, 1, 0]),
    'Tiny steps: aim for the center of each note.'),

  pattern('triad', 'Triad', 'arpeggios', 96, seq([0, 4, 7, 4, 0]),
    'Hear the chord first, then land straight on each note.'),
  pattern('octave-arpeggio', 'Octave arpeggio', 'arpeggios', 96, seq([0, 4, 7, 12, 7, 4, 0]),
    'Lip trill or "ma"; keep it light at the top.'),
  pattern('minor-arpeggio', 'Minor arpeggio', 'arpeggios', 96, seq([0, 3, 7, 12, 7, 3, 0]),
    'Darker color, same lightness. Watch the minor third.', { minor: true }),
  pattern('arpeggio-tenth', 'Arpeggio to the 10th', 'arpeggios', 104, seq([0, 4, 7, 12, 16, 12, 7, 4, 0]),
    'Breathe low before you start and let the top float.'),
  pattern('staccato-arpeggio', 'Staccato arpeggio', 'arpeggios', 100, staccato(),
    'Short, bouncy "ha"s from the belly, with no clicks in the throat.'),

  pattern('fifth-leap', 'Fifth leap', 'leaps', 90, [{ s: 0, b: 1 }, { s: 7, b: 1 }, { s: 0, b: 2 }],
    'Hear the top note before you sing it, and land it without sliding.'),
  pattern('octave-leap', 'Octave leap', 'leaps', 80, [{ s: 0, b: 1 }, { s: 12, b: 1 }, { s: 0, b: 2 }],
    'Think of the top note as a light flip, not a reach.'),
  pattern('thirds', 'Scale in thirds', 'leaps', 100, seq([0, 4, 2, 5, 4, 7, 5, 2, 0]),
    'Thirds can trip the ear: go slowly first if it feels slippery.'),
  pattern('fast-five', 'Fast five-tone run', 'leaps', 112, seq([0, 2, 4, 5, 7, 5, 4, 2, 0], 0.5, 1),
    'Fast and light on "ah". Accuracy beats volume.'),

  ear('pitch-match', 'Pitch matching', 'pitch-match', 80, 'Listen, picture the note, then sing it straight away.'),
  ear('melodic-memory', 'Melodic memory', 'melodic-memory', 90, 'Hum the phrase in your head before you sing it back.'),
  ear('intervals', 'Interval singing', 'interval', 80, 'Hold the bottom note in your head, then jump to the top.'),
];

export function getDrill(id, customDrills = []) {
  return DRILLS.find((d) => d.id === id) ?? customDrills.find((d) => d.id === id);
}

export function patternSpan(steps) {
  let min = Infinity;
  let max = -Infinity;
  for (const st of steps) {
    if (st.rest) continue;
    if (st.s < min) min = st.s;
    if (st.s > max) max = st.s;
  }
  return { min, max };
}

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

export function planKeys({ span, low, high, margin = 1, extend = 0, direction = 'updown', maxKeys = 12, start = null }) {
  const minRoot = SAFE_MIN - span.min;
  const maxRoot = SAFE_MAX - span.max;
  const lo = Math.max(low + margin - extend - span.min, minRoot);
  const hi = Math.min(high - margin + extend - span.max, maxRoot);
  if (hi < lo) {
    const centred = Math.round((low + high) / 2 - (span.min + span.max) / 2);
    return { roots: [clamp(centred, minRoot, Math.max(minRoot, maxRoot))], narrow: true };
  }
  const first = start === null || start === undefined ? (direction === 'down' ? hi : lo) : clamp(start, lo, hi);
  const roots = [];
  if (direction === 'down') {
    for (let r = first; r >= lo && roots.length < maxKeys; r--) roots.push(r);
    return { roots, narrow: false };
  }
  for (let r = first; r <= hi && roots.length < maxKeys; r++) roots.push(r);
  if (direction === 'updown') roots.push(...roots.slice(0, -1).reverse());
  return { roots, narrow: false };
}

// Keep chord tones inside the playable range by moving them by octaves.
const foldIn = (m) => {
  let x = m;
  while (x > SAFE_MAX) x -= 12;
  while (x < SAFE_MIN) x += 12;
  return x;
};

const soundFor = (target) => (target.toMidi !== undefined
  ? { t: target.t, kind: 'glide', midi: target.midi, toMidi: target.toMidi, dur: target.dur }
  : { t: target.t, kind: 'note', midi: target.midi, dur: target.dur });

function patternSegment(drill, root, index, total, { level, guide, metronome, beat, nameOf }) {
  const steps = drill.steps;
  const patternBeats = steps.reduce((sum, st) => sum + st.b, 0);
  const firstNote = root + steps.find((st) => !st.rest).s;
  const sounds = [];
  const targets = [];
  const listen = [];
  const chord = [root, root + (drill.minor ? 3 : 4), root + 7].map(foldIn);
  const playsAlong = level === 'easy' || (level === 'practice' && guide === 'melody');

  if (playsAlong || level === 'medium') {
    sounds.push({ t: 0, kind: 'chord', midis: chord, dur: 1.5 * beat });
  } else if (level === 'practice' && guide === 'chord-first') {
    sounds.push({ t: 0, kind: 'chord', midis: chord, dur: beat }, { t: beat, kind: 'note', midi: firstNote, dur: beat });
  } else if ((level === 'practice' && guide === 'first') || (level === 'hard' && index === 0)) {
    sounds.push({ t: 0, kind: 'note', midi: firstNote, dur: 1.5 * beat });
  }

  const callStart = 2;
  const singStart = level === 'medium' ? 2 + patternBeats + 1 : 2;
  let pos = 0;
  steps.forEach((st, i) => {
    if (st.rest) {
      pos += st.b;
      return;
    }
    const target = { t: (singStart + pos) * beat, dur: st.b * beat, midi: root + st.s, step: i };
    const next = st.glide ? steps.slice(i + 1).find((x) => !x.rest) : null;
    if (next) target.toMidi = root + next.s;
    targets.push(target);
    if (playsAlong) sounds.push(soundFor(target));
    if (level === 'medium') {
      const call = { ...target, t: (callStart + pos) * beat };
      listen.push(call);
      sounds.push(soundFor(call));
    }
    pos += st.b;
  });

  const singEnd = singStart + patternBeats;
  const clicks = level === 'practice' ? metronome : level === 'easy' || level === 'medium';
  if (clicks) {
    const from = level === 'medium' ? singStart : 0;
    for (let b = from; b < singEnd - 1e-9; b += 1) {
      sounds.push({ t: b * beat, kind: 'click', dur: 0.05, accent: b === from });
    }
  }
  sounds.sort((a, b) => a.t - b.t);
  const label = total ? `Key ${index + 1} of ${total} · ${nameOf(root)}` : `Key ${index + 1} · ${nameOf(root)}`;
  return { index, root, label, duration: (singEnd + 1) * beat, sounds, targets, listen };
}

function patternRun(drill, opts) {
  const { level, low, high, bpm, loop, direction, maxKeys, start, extend, nameOf } = opts;
  const { roots, narrow } = planKeys({ span: patternSpan(drill.steps), low, high, extend, direction, maxKeys, start });
  const beat = 60 / bpm;
  const total = loop ? null : roots.length;
  let i = 0;
  return {
    drill, level, bpm, narrow, totalSegments: total,
    next() {
      if (!loop && i >= roots.length) return null;
      const seg = patternSegment(drill, loop ? roots[0] : roots[i], i, total, { ...opts, beat, nameOf });
      i++;
      return seg;
    },
  };
}

// Range for ear training: one semitone inside the singer's range, within the safe range.
function earRange(low, high, inset) {
  let lo = Math.max(low + inset, SAFE_MIN);
  let hi = Math.min(high - inset, SAFE_MAX);
  if (hi < lo) lo = hi = clamp(Math.round((low + high) / 2), SAFE_MIN, SAFE_MAX);
  return [lo, hi];
}

const pick = (rng, lo, hi) => lo + Math.floor(rng() * (hi - lo + 1));

function pitchMatchRun(drill, { level, low, high, bpm, count = 8, rng }) {
  const beat = 60 / bpm;
  const [lo, hi] = earRange(low, high, level === 'easy' ? 3 : 1);
  const listenBeats = level === 'hard' ? 0.75 : 1.5;
  let prev = null;
  let i = 0;
  return {
    drill, level, bpm, narrow: false, totalSegments: count,
    next() {
      if (i >= count) return null;
      let midi = pick(rng, lo, hi);
      for (let tries = 0; level === 'easy' && prev !== null && Math.abs(midi - prev) > 5 && tries < 100; tries++) {
        midi = pick(rng, lo, hi);
      }
      if (level === 'easy' && prev !== null && Math.abs(midi - prev) > 5) midi = clamp(midi, prev - 5, prev + 5);
      prev = midi;
      const cue = { t: 0, dur: listenBeats * beat, midi, step: 0 };
      const seg = {
        index: i, root: midi, label: `Note ${i + 1} of ${count}`, duration: 6 * beat,
        sounds: [soundFor(cue)], listen: [cue], targets: [{ t: 2 * beat, dur: 3 * beat, midi, step: 0 }],
      };
      i++;
      return seg;
    },
  };
}

const MAJOR = [0, 2, 4, 5, 7, 9, 11];
const degreeToSemis = (idx) => MAJOR[((idx % 7) + 7) % 7] + 12 * Math.floor(idx / 7);

function melodicMemoryRun(drill, { level, low, high, bpm, count = 6, rng }) {
  const beat = 60 / bpm;
  const [lo, hi] = earRange(low, high, 1);
  let length = { medium: 4, hard: 5 }[level] ?? 3;
  let i = 0;
  return {
    drill, level, bpm, narrow: false, totalSegments: count,
    next(prev) {
      if (i > 0 && prev && prev.score >= 0.7) length = Math.min(7, length + 1);
      if (i >= count) return null;
      // A walk over scale degrees: mostly steps, sometimes a third.
      const degrees = [Math.floor(rng() * 5)];
      while (degrees.length < length) {
        const size = rng() < 0.75 ? 1 : 2;
        let d = degrees.at(-1) + (rng() < 0.5 ? -size : size);
        if (d < -2 || d > 9) d = degrees.at(-1) - (d - degrees.at(-1));
        degrees.push(d);
      }
      let semis = degrees.map(degreeToSemis);
      const min = Math.min(...semis);
      const max = Math.max(...semis);
      let root;
      if (hi - max >= lo - min) root = pick(rng, lo - min, hi - max);
      else {
        // Phrase too wide for the range: squeeze it into steps around the middle.
        semis = semis.map((s, k) => (k % 2 ? 2 : 0));
        root = clamp(Math.round((lo + hi) / 2) - 1, lo, Math.max(lo, hi - 2));
        semis = semis.map((s) => clamp(root + s, lo, hi) - root);
      }
      const listen = semis.map((s, k) => ({ t: k * beat, dur: beat, midi: root + s, step: k }));
      const targets = semis.map((s, k) => ({ t: (length + 1 + k) * beat, dur: beat, midi: root + s, step: k }));
      const sounds = listen.map(soundFor);
      if (level !== 'hard') {
        for (let b = length + 1; b < 2 * length + 1; b++) {
          sounds.push({ t: b * beat, kind: 'click', dur: 0.05, accent: b === length + 1 });
        }
      }
      sounds.sort((a, b) => a.t - b.t);
      const seg = {
        index: i, root, label: `Phrase ${i + 1} · ${length} notes`, duration: (2 * length + 2) * beat,
        sounds, listen, targets,
      };
      i++;
      return seg;
    },
  };
}

const INTERVAL_SETS = { easy: [2, 4, 5, 7, 12], medium: [1, 2, 3, 4, 5, 7, 9, 12], hard: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] };

function intervalRun(drill, { level, low, high, bpm, count = 8, rng }) {
  const beat = 60 / bpm;
  const [lo, hi] = earRange(low, high, 1);
  const set = (INTERVAL_SETS[level] ?? INTERVAL_SETS.easy).filter((n) => n <= Math.max(1, hi - lo));
  const usable = set.length ? set : [Math.max(1, hi - lo)];
  let prev = null;
  let i = 0;
  return {
    drill, level, bpm, narrow: false, totalSegments: count,
    next() {
      if (i >= count) return null;
      let interval = usable[Math.floor(rng() * usable.length)];
      if (usable.length > 1 && interval === prev) interval = usable[(usable.indexOf(interval) + 1) % usable.length];
      prev = interval;
      const root = hi - interval >= lo ? pick(rng, lo, hi - interval) : lo;
      const top = Math.min(root + interval, SAFE_MAX);
      const cue = { t: 0, dur: 1.5 * beat, midi: root, step: 0 };
      const seg = {
        index: i, root, duration: 5 * beat,
        label: `Interval ${i + 1} of ${count} · Sing a ${INTERVAL_NAMES[top - root]} up`,
        sounds: [soundFor(cue)], listen: [cue], targets: [{ t: 2 * beat, dur: 2 * beat, midi: top, step: 0 }],
      };
      i++;
      return seg;
    },
  };
}

export function createRun(drill, {
  level = 'easy', low, high, bpm = drill.bpm, guide = 'melody', metronome = true, loop = false,
  direction = 'updown', maxKeys = 12, start = null, extend = 0, count, rng = Math.random, nameOf = noteName,
} = {}) {
  const opts = { level, low, high, bpm, guide, metronome, loop: level === 'practice' && loop, direction, maxKeys, start, extend, rng, nameOf };
  if (count !== undefined) opts.count = count;
  switch (drill.kind) {
    case 'pitch-match': return pitchMatchRun(drill, opts);
    case 'melodic-memory': return melodicMemoryRun(drill, opts);
    case 'interval': return intervalRun(drill, opts);
    default: return patternRun(drill, opts);
  }
}

const PITCH_TEST_MELODIES = [[0, 2, 4, 0], [0, 4, 7, 4, 0], [7, 5, 4, 2, 0], [0, 7, 4, 0], [0, 2, 4, 7, 9, 7, 4, 0]];

export function createPitchTestRun({ low, high, bpm = 90 }) {
  const beat = 60 / bpm;
  const root = clamp(Math.round((low + high) / 2 - 4.5), SAFE_MIN, SAFE_MAX - 9);
  const drill = { id: 'pitch-test', name: 'Pitch accuracy test', group: 'test', kind: 'pitch-test', bpm, tip: '' };
  let i = 0;
  return {
    drill, level: 'test', bpm, narrow: false, totalSegments: PITCH_TEST_MELODIES.length,
    next() {
      if (i >= PITCH_TEST_MELODIES.length) return null;
      const steps = seq(PITCH_TEST_MELODIES[i]);
      const beats = steps.reduce((sum, st) => sum + st.b, 0);
      const listen = [];
      const targets = [];
      let pos = 0;
      steps.forEach((st, k) => {
        listen.push({ t: pos * beat, dur: st.b * beat, midi: root + st.s, step: k });
        targets.push({ t: (beats + 1 + pos) * beat, dur: st.b * beat, midi: root + st.s, step: k });
        pos += st.b;
      });
      const seg = {
        index: i, root, label: `Melody ${i + 1} of ${PITCH_TEST_MELODIES.length}`, duration: (2 * beats + 2) * beat,
        listen, targets, sounds: [...listen, ...targets].map(soundFor),
      };
      i++;
      return seg;
    },
  };
}

const newId = () => `custom-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`;

export function drillFromDegrees(name, text, { bpm = 96, id = newId() } = {}) {
  const semis = parseDegrees(text);
  if (!semis || semis.length < 2) return null;
  return {
    id, name: name || 'My drill', group: 'custom', kind: 'pattern', bpm, tip: 'Your own drill.',
    steps: seq(semis), source: { type: 'degrees', text },
  };
}

export function drillFromNotes(name, notes, { bpm = 96, id = newId(), source = { type: 'notes' } } = {}) {
  const base = notes[0].midi;
  const steps = [];
  for (const n of notes) {
    if (n.restBefore > 0) steps.push({ s: 0, b: n.restBefore, rest: true });
    steps.push({ s: n.midi - base, b: n.beats });
  }
  return { id, name: name || 'My drill', group: 'custom', kind: 'pattern', bpm, tip: 'Your own drill.', steps, baseMidi: base, source };
}

export function makeRng(seed = 1) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function estimateSeconds(drill, opts) {
  const run = createRun(drill, { rng: makeRng(1), ...opts, loop: false });
  let seconds = 0;
  for (let seg = run.next(), n = 0; seg && n < 100; seg = run.next({ score: 0.5 }), n++) seconds += seg.duration;
  return seconds;
}
