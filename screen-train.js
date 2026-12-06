// Train tab: the drill library, and the set-up view for one drill.

import { h, listOf, segmented, slider, toggle, control, button, starsLabel } from './ui.js';
import { DRILLS, GROUPS, LEVELS, getDrill, estimateSeconds } from './drills.js';
import { unlockedLevel } from './coach.js';
import { bestScore } from './store.js';
import { stars } from './scoring.js';
import { noteName, SAFE_MIN, SAFE_MAX } from './music.js';

const DEGREE = ['1', '♯1', '2', '♭3', '3', '4', '♯4', '5', '♯5', '6', '♭7', '7', '8', '♯8', '9', '♭10', '10'];
const LEVEL_INFO = {
  practice: { name: 'Practice', text: 'Set everything yourself. Scores are shown but not counted.' },
  easy: { name: 'Easy', text: 'A chord, then the melody plays along with you.' },
  medium: { name: 'Medium', text: 'Hear the melody first, then sing it back.' },
  hard: { name: 'Hard', text: 'One starting note, then nothing plays. Keep the pitch in your head.' },
};
const EAR_TEXT = { 'pitch-match': 'Single notes', 'melodic-memory': 'Short phrases', interval: 'Two-note intervals' };

export function patternText(drill) {
  if (drill.kind !== 'pattern') return EAR_TEXT[drill.kind] ?? '';
  if (drill.source && drill.source.type === 'degrees') return drill.source.text;
  const notes = drill.steps.filter((s) => !s.rest);
  if (drill.group === 'custom') return `${notes.length} notes`;
  return notes.map((s, i) => (DEGREE[s.s] ?? String(s.s)) + (i < notes.length - 1 ? (s.glide ? '–' : ' ') : '')).join('');
}

// A tiny drawing of the melody's shape, like a neume.
export function contour(drill, { width = 56, height = 28 } = {}) {
  let pts;
  if (drill.kind === 'pattern') {
    pts = [];
    let pos = 0;
    for (const st of drill.steps) {
      if (!st.rest) pts.push([pos + st.b / 2, st.s]);
      pos += st.b;
    }
  } else if (drill.kind === 'pitch-match') {
    pts = [[0.5, 3], [2, 8], [3.5, 1]];
  } else if (drill.kind === 'interval') {
    pts = [[0.5, 0], [2.5, 7]];
  } else {
    pts = [[0.5, 2], [1.5, 4], [2.5, 3], [3.5, 6], [4.5, 5]];
  }
  const pad = 4;
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const X = (x) => pad + (x1 === x0 ? (width - 2 * pad) / 2 : ((x - x0) / (x1 - x0)) * (width - 2 * pad));
  const Y = (y) => height - pad - (y1 === y0 ? (height - 2 * pad) / 2 : ((y - y0) / (y1 - y0)) * (height - 2 * pad));
  const joined = drill.kind === 'pattern' || drill.kind === 'melodic-memory';
  const line = joined ? `<polyline points="${pts.map((p) => `${X(p[0]).toFixed(1)},${Y(p[1]).toFixed(1)}`).join(' ')}" fill="none" stroke="currentColor" stroke-opacity="0.45" stroke-width="1.6" stroke-linejoin="round"/>` : '';
  const dots = pts.length <= 18 ? pts.map((p) => `<circle cx="${X(p[0]).toFixed(1)}" cy="${Y(p[1]).toFixed(1)}" r="2.3" fill="currentColor"/>`).join('') : '';
  const wrap = document.createElement('span');
  wrap.className = 'contour';
  wrap.innerHTML = `<svg viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" aria-hidden="true">${line}${dots}</svg>`;
  return wrap;
}

function drillRow(drill, state) {
  const level = unlockedLevel(state, drill.id);
  const best = bestScore(state, drill.id, level);
  return h('a', { class: 'row drill-row', href: `#/train/${encodeURIComponent(drill.id)}`, testid: `drill-card-${drill.id}` },
    contour(drill),
    h('span', { class: 'row-main' },
      h('span', { class: 'row-title' }, drill.name),
      h('span', { class: 'row-sub', style: { display: 'block' } }, patternText(drill))),
    h('span', { class: 'row-end' }, best === null ? LEVEL_INFO[level].name : starsLabel(stars(best))));
}

function library(el, ctx) {
  const state = ctx.store.state;
  el.append(
    h('h1', { class: 'large-title' }, 'Train'),
    h('p', { class: 'lede' }, 'Each drill moves through your range one key at a time. Stars show your best score at the level you have reached.'),
  );
  for (const group of GROUPS) {
    const drills = group.id === 'custom' ? state.customDrills : DRILLS.filter((d) => d.group === group.id);
    el.append(h('h2', { class: 'section-title' }, group.name));
    if (group.id === 'custom') {
      el.append(listOf(
        ...drills.map((d) => drillRow(d, state)),
        h('a', { class: 'row', href: '#/tools/my-drills/new', testid: 'make-drill' },
          h('span', { class: 'row-main' }, h('span', { class: 'row-title' }, 'Make a drill'),
            h('span', { class: 'row-sub', style: { display: 'block' } }, 'Type the notes or import a MIDI file'))),
      ));
    } else {
      el.append(listOf(drills.map((d) => drillRow(d, state))));
    }
  }
}

function setup(el, params, ctx) {
  const { store } = ctx;
  const state = store.state;
  const drill = getDrill(params.id, state.customDrills);
  if (!drill) {
    el.append(h('h1', { class: 'large-title' }, 'Drill not found'), h('p', { class: 'lede' }, 'It may have been deleted.'),
      button('Back to drills', () => ctx.navigate('/train')));
    return;
  }
  const nameOf = (m) => noteName(m, { naming: state.settings.naming, accidentals: state.settings.accidentals });
  const profile = state.profile ?? { low: 45, high: 62 };
  const unlocked = unlockedLevel(state, drill.id);
  const unlockedIdx = LEVELS.indexOf(unlocked);
  const choice = {
    level: unlocked, bpm: drill.bpm, guide: 'melody', metronome: true, loop: false, direction: 'updown', start: '', keys: 12,
  };

  const estimate = h('p', { class: 'muted small', style: { margin: '10px 4px 0' } });
  const bestLine = h('p', { class: 'muted small', style: { margin: '4px 4px 0' } });
  const levelText = h('div', { class: 'control-hint' });
  const lockText = h('div', { class: 'control-hint' });
  const refresh = () => {
    const run = { level: choice.level, low: profile.low, high: profile.high, bpm: choice.bpm, direction: choice.direction, maxKeys: choice.keys, loop: false, start: choice.start === '' ? null : Number(choice.start) };
    const secs = estimateSeconds(drill, run);
    const minutes = Math.max(1, Math.round(secs / 60));
    estimate.textContent = `About ${minutes} minute${minutes === 1 ? '' : 's'}.`;
    const best = bestScore(state, drill.id, choice.level);
    bestLine.textContent = choice.level === 'practice' ? 'Practice runs are not scored toward your bests.' : best === null ? `No score on ${LEVEL_INFO[choice.level].name} yet.` : `Your best on ${LEVEL_INFO[choice.level].name}: ${best}%.`;
    levelText.textContent = LEVEL_INFO[choice.level].text;
    practiceBox.hidden = choice.level !== 'practice' || drill.kind !== 'pattern';
  };

  const nextLocked = LEVELS[unlockedIdx + 1];
  lockText.textContent = nextLocked ? `Score 80% or more twice on ${LEVEL_INFO[unlocked].name} to unlock ${LEVEL_INFO[nextLocked].name}.` : '';

  const levelSeg = segmented(LEVELS.map((l, i) => ({
    value: l, label: LEVEL_INFO[l].name, testid: `level-${l}`, disabled: l !== 'practice' && i > unlockedIdx,
  })), choice.level, (v) => { choice.level = v; refresh(); }, { label: 'Level' });

  const startSel = h('select', { class: 'picker', 'aria-label': 'Starting key' },
    h('option', { value: '' }, 'Lowest that fits'),
    Array.from({ length: SAFE_MAX - SAFE_MIN + 1 }, (_, i) => SAFE_MIN + i)
      .filter((m) => m >= profile.low - 12 && m <= profile.high)
      .map((m) => h('option', { value: String(m) }, nameOf(m))));
  startSel.addEventListener('change', () => { choice.start = startSel.value; refresh(); });

  const practiceBox = h('div', { testid: 'practice-options' },
    h('h2', { class: 'section-title' }, 'Practice options'),
    listOf(
      control('What plays', segmented([
        { value: 'melody', label: 'Melody' }, { value: 'chord-first', label: 'Chord' }, { value: 'first', label: 'First note' }, { value: 'none', label: 'Nothing' },
      ], choice.guide, (v) => { choice.guide = v; }, { label: 'What plays' })),
      toggle('Metronome', choice.metronome, (v) => { choice.metronome = v; }),
      toggle('Repeat one key', choice.loop, (v) => { choice.loop = v; }, { hint: 'Stays in the starting key until you stop.' }),
      control('Direction', segmented([
        { value: 'up', label: 'Up' }, { value: 'down', label: 'Down' }, { value: 'updown', label: 'Up and down' },
      ], choice.direction, (v) => { choice.direction = v; refresh(); }, { label: 'Direction' })),
      control('Starting key', startSel),
      slider({ label: 'Keys', min: 1, max: 24, value: choice.keys, onChange: (v) => { choice.keys = v; refresh(); }, onInput: (v) => { choice.keys = v; } }),
    ));

  const start = () => {
    const q = new URLSearchParams({ level: choice.level, bpm: String(choice.bpm), direction: choice.direction, keys: String(choice.keys) });
    if (choice.level === 'practice') {
      q.set('guide', choice.guide);
      q.set('metronome', String(choice.metronome));
      q.set('loop', String(choice.loop));
      if (choice.start !== '') q.set('start', choice.start);
    }
    ctx.navigate(`/drill/${encodeURIComponent(drill.id)}?${q}`);
  };

  el.append(
    h('div', { class: 'drill-hero' }, contour(drill, { width: 120, height: 48 })),
    h('h1', { class: 'large-title' }, drill.name),
    h('p', { class: 'lede' }, drill.tip),
    h('h2', { class: 'section-title' }, 'Level'),
    listOf(h('div', { class: 'control' }, levelSeg, levelText, lockText)),
    h('h2', { class: 'section-title' }, 'Tempo'),
    listOf(slider({ label: 'Beats per minute', min: 40, max: 200, step: 2, value: choice.bpm, onChange: (v) => { choice.bpm = v; refresh(); }, onInput: (v) => { choice.bpm = v; }, testid: 'tempo' })),
    practiceBox,
    estimate,
    bestLine,
    h('div', { style: { marginTop: '20px' } }, button('Start', start, { block: true, testid: 'drill-start', icon: 'play' })),
  );
  refresh();
}

export function mount(el, params, ctx) {
  if (params.id) setup(el, params, ctx);
  else library(el, ctx);
}
