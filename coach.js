// The offline coach: builds today's practice plan from your history,
// decides which levels are unlocked and turns your data into short insights.
// Pure module: no DOM access.

import { DRILLS, getDrill, estimateSeconds, createPitchTestRun, patternSpan } from './drills.js';
import { dayKey, streak } from './store.js';
import { noteName, RANGE_PRESETS } from './music.js';

export { streak };

const DAY_MS = 86400000;
const LEVEL_ORDER = ['easy', 'medium', 'hard'];
const SUSTAIN_GOALS = [5, 10, 15, 20];

const daysSince = (iso, now) => (now.getTime() - new Date(iso).getTime()) / DAY_MS;
const roundUpHalf = (minutes) => Math.max(0.5, Math.ceil(minutes * 2) / 2);

export function todaySeconds(state, now = new Date()) {
  return state.history.practice[dayKey(now)] ?? 0;
}

export function startingLevel(state) {
  const last = state.history.pitch.at(-1);
  return last && last.accuracy >= 70 ? 'medium' : 'easy';
}

export function unlockedLevel(state, drillId) {
  const start = startingLevel(state);
  const saved = state.levels[drillId];
  let level = saved && LEVEL_ORDER.indexOf(saved) > LEVEL_ORDER.indexOf(start) ? saved : start;
  while (level !== 'hard') {
    const good = state.history.drills.filter(
      (e) => e.drillId === drillId && e.level === level && !e.practice && e.score >= 80,
    ).length;
    if (good < 2) break;
    level = LEVEL_ORDER[LEVEL_ORDER.indexOf(level) + 1];
  }
  return level;
}

const rangeOf = (state) => state.profile ?? RANGE_PRESETS.lower;

function corePriority(state, drillId, now) {
  const runs = state.history.drills.filter((e) => e.drillId === drillId && !e.practice);
  if (!runs.length) return 0.6 * 0.5 + 0.4;
  const recent = runs.slice(-3);
  const avg = recent.reduce((a, e) => a + e.score, 0) / recent.length;
  const days = Math.min(14, Math.max(0, daysSince(runs.at(-1).date, now)));
  return 0.6 * (1 - avg / 100) + (0.4 * days) / 14;
}

// A drill fits when it can run in at least one key inside the range
// (one semitone clear at each end).
const fits = (drill, { low, high }) => {
  if (drill.kind !== 'pattern') return true;
  const span = patternSpan(drill.steps);
  return span.max - span.min <= high - low - 2;
};

export function rankCoreDrills(state, now = new Date()) {
  const range = rangeOf(state);
  return DRILLS.filter((d) => d.group !== 'warmup' && fits(d, range))
    .map((d) => ({ id: d.id, p: corePriority(state, d.id, now) }))
    .sort((a, b) => b.p - a.p || (a.id < b.id ? -1 : 1))
    .map((x) => x.id);
}

function drillItem(state, drillId, level, { title, reason, extend = 0, maxKeys = 6, direction = 'updown', role = 'core' }) {
  const { low, high } = rangeOf(state);
  const drill = getDrill(drillId);
  const seconds = estimateSeconds(drill, { level, low, high, extend, maxKeys, direction });
  return {
    kind: 'drill', drillId, level, extend, maxKeys, direction, role,
    minutes: roundUpHalf(seconds / 60), title: title ?? drill.name, reason,
  };
}

function edgeNotesGood(state) {
  const { low, high } = rangeOf(state);
  const near = [];
  for (let i = state.history.drills.length - 1; i >= 0 && near.length < 30; i--) {
    const e = state.history.drills[i];
    if (e.practice) continue;
    for (const n of e.notes) {
      if (Math.abs(n.midi - low) <= 2 || Math.abs(n.midi - high) <= 2) near.push(n.inTune);
    }
  }
  if (near.length < 10) return false;
  return near.reduce((a, b) => a + b, 0) / near.length >= 0.7;
}

function sustainItem(state) {
  const { low, high } = rangeOf(state);
  const last = state.history.sustain.at(-1);
  let goal = SUSTAIN_GOALS[0];
  let midi = Math.round((low + high) / 2);
  if (last) {
    const i = Math.max(0, SUSTAIN_GOALS.indexOf(last.goal));
    const steady = last.longestHold >= last.goal && last.driftCents <= 20;
    goal = SUSTAIN_GOALS[Math.min(SUSTAIN_GOALS.length - 1, i + (steady ? 1 : 0))];
    if (last.midi >= low && last.midi <= high) midi = last.midi;
  }
  return {
    kind: 'sustain', midi, goal, minutes: roundUpHalf((goal + 6) / 60), title: 'Sustain a note',
    reason: `Hold ${noteName(midi, nameOpts(state))} steadily for ${goal} seconds.`,
  };
}

const nameOpts = (state) => ({ naming: state.settings.naming, accidentals: state.settings.accidentals });

export function buildPlan(state, now = new Date()) {
  const items = [];
  const { low, high } = rangeOf(state);
  const lastRange = state.history.range.at(-1);
  const rangeAge = lastRange ? daysSince(lastRange.date, now) : null;
  if (rangeAge === null || rangeAge >= 14) {
    items.push({
      kind: 'range-test', minutes: 2, title: 'Vocal range test',
      reason: rangeAge === null
        ? 'Find your range so every exercise fits your voice.'
        : `Your last range test was ${Math.floor(rangeAge)} days ago.`,
    });
  }
  items.push(
    drillItem(state, 'glide-fifth', 'easy', { title: 'Warm up: glides', reason: 'Wakes the voice up gently.', direction: 'up', role: 'warmup' }),
    drillItem(state, 'five-tone', 'easy', { title: 'Warm up: five-tone scale', reason: 'Easy steps before the real work.', direction: 'up', role: 'warmup' }),
  );
  const lastPitch = state.history.pitch.at(-1);
  const pitchAge = lastPitch ? daysSince(lastPitch.date, now) : null;
  if (pitchAge === null || pitchAge >= 7) {
    const run = createPitchTestRun({ low, high });
    let seconds = 0;
    for (let seg = run.next(); seg; seg = run.next()) seconds += seg.duration;
    items.push({
      kind: 'pitch-test', minutes: roundUpHalf(seconds / 60), title: 'Pitch accuracy test',
      reason: pitchAge === null ? 'See how in tune you sing today.' : 'A weekly check on your tuning.',
    });
  }
  const core = rankCoreDrills(state, now).slice(0, 3).map((id) => {
    const runs = state.history.drills.filter((e) => e.drillId === id && !e.practice);
    const reason = runs.length
      ? `Your last scores here averaged ${Math.round(runs.slice(-3).reduce((a, e) => a + e.score, 0) / Math.min(3, runs.length))}%.`
      : 'You haven\'t tried this one yet.';
    return drillItem(state, id, unlockedLevel(state, id), { reason });
  });
  items.push(...core);
  if (edgeNotesGood(state)) {
    items.push(drillItem(state, 'octave-arpeggio', unlockedLevel(state, 'octave-arpeggio'), {
      title: 'Range builder', extend: 1, role: 'range',
      reason: 'Your top and bottom notes are steady, so this goes one semitone past your range.',
    }));
  }
  items.push(sustainItem(state));
  items.push(drillItem(state, 'cooldown-glide', 'easy', {
    title: 'Cool-down', reason: 'Relax the voice before you finish.', maxKeys: 5, direction: 'down', role: 'cooldown',
  }));

  // Fit the session to the daily goal by dropping optional items, least important first.
  const goal = state.settings.dailyGoalMin;
  const total = () => items.reduce((a, p) => a + p.minutes, 0);
  const droppable = () => items.filter((p) => p.role === 'range' || p.role === 'core');
  while (total() > goal && droppable().length) {
    const d = droppable();
    const victim = d.find((p) => p.role === 'range') ?? d.at(-1);
    items.splice(items.indexOf(victim), 1);
  }
  return items;
}

const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

export function insights(state, now = new Date()) {
  const out = [];
  const opts = nameOpts(state);
  const lastRange = state.history.range.at(-1);
  if (!lastRange) out.push('Take the vocal range test so every exercise fits your voice.');
  else {
    const age = Math.floor(daysSince(lastRange.date, now));
    if (age >= 14) out.push(`Your range test is ${age} days old. Retake it to keep exercises in your range.`);
  }

  const { low, high } = rangeOf(state);
  const recent = state.history.drills.filter((e) => !e.practice && daysSince(e.date, now) <= 7);
  const notes = recent.flatMap((e) => e.notes);
  const topStart = Math.ceil(low + ((high - low) * 2) / 3);
  const bottomEnd = Math.floor(low + (high - low) / 3);
  const registers = [
    { label: `High notes (${noteName(topStart, opts)} and up)`, pick: (n) => n.midi >= topStart },
    { label: `Low notes (${noteName(bottomEnd, opts)} and below)`, pick: (n) => n.midi <= bottomEnd },
  ];
  for (const r of registers) {
    const cents = notes.filter((n) => r.pick(n) && typeof n.meanCents === 'number').map((n) => n.meanCents);
    if (cents.length < 20) continue;
    const mean = cents.reduce((a, b) => a + b, 0) / cents.length;
    if (Math.abs(mean) >= 15) {
      out.push(`${r.label} averaged ${Math.round(Math.abs(mean))} cents ${mean < 0 ? 'flat' : 'sharp'} this week.`);
    }
  }

  const onsets = notes.map((n) => n.onsetError).filter((x) => typeof x === 'number');
  if (onsets.length >= 20) {
    const m = median(onsets);
    if (m >= 0.15) out.push(`You start notes about ${m.toFixed(1)} s late. Medium level trains singing from memory.`);
  }

  const days = streak(state.history.practice, now);
  if (days >= 3) out.push(`${days} days in a row. Keep it going!`);
  return out.slice(0, 3);
}
