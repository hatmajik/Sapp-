// Progress: range over time, pitch test scores, practice minutes, best
// scores, sustain, achievements and recent history.

import { h, append, icon, listOf, row, fmtDate } from './ui.js';
import { lineChart, barChart } from './charts.js';
import { DRILLS } from './drills.js';
import { ACHIEVEMENTS, dayKey } from './store.js';
import { streak } from './coach.js';
import { noteName } from './music.js';

const LEVELS = ['easy', 'medium', 'hard'];

export function mount(el, params, ctx) {
  const state = ctx.store.state;
  const hist = state.history;
  const nameOf = (m) => noteName(m, { naming: state.settings.naming, accidentals: state.settings.accidentals });
  const now = new Date();
  const totalSeconds = Object.values(hist.practice).reduce((a, b) => a + b, 0);
  const sessions = hist.drills.length + hist.range.length + hist.pitch.length + hist.sustain.length;
  const shortDate = (x) => new Date(x).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });

  const rangeCanvas = h('canvas', { class: 'chart', testid: 'chart-range', role: 'img', 'aria-label': 'Your range over time' });
  const pitchCanvas = h('canvas', { class: 'chart', testid: 'chart-pitch', role: 'img', 'aria-label': 'Pitch test scores over time' });
  const minutesCanvas = h('canvas', { class: 'chart', testid: 'chart-minutes', role: 'img', 'aria-label': 'Minutes practiced each day for the last 30 days' });

  // Best scores per drill and level.
  const allDrills = [...DRILLS, ...state.customDrills];
  const bestRows = allDrills.map((d) => {
    const best = LEVELS.map((l) => {
      const scores = hist.drills.filter((e) => e.drillId === d.id && e.level === l && !e.practice).map((e) => e.score);
      return scores.length ? Math.max(...scores) : null;
    });
    return { d, best };
  }).filter((r) => r.best.some((b) => b !== null));

  const bestSustain = hist.sustain.reduce((m, e) => Math.max(m, e.longestHold), 0);

  const historyItems = [
    ...hist.drills.map((e) => ({ date: e.date, icon: 'train', title: allDrills.find((d) => d.id === e.drillId)?.name ?? 'Drill', detail: `${e.practice ? 'Practice' : e.level[0].toUpperCase() + e.level.slice(1)}, ${e.score}%` })),
    ...hist.range.map((e) => ({ date: e.date, icon: 'range', title: 'Range test', detail: `${nameOf(e.low)} to ${nameOf(e.high)}` })),
    ...hist.pitch.map((e) => ({ date: e.date, icon: 'target', title: 'Pitch test', detail: `${e.accuracy}%` })),
    ...hist.sustain.map((e) => ({ date: e.date, icon: 'hold', title: 'Sustain', detail: `${e.longestHold.toFixed(1)} s on ${nameOf(e.midi)}` })),
  ].sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 50);

  append(el,
    h('h1', { class: 'large-title' }, 'Progress'),
    h('div', { class: 'stats' },
      h('div', null, h('span', { class: 'big-number' }, totalSeconds >= 3600 ? `${(totalSeconds / 3600).toFixed(1)} h` : `${Math.round(totalSeconds / 60)} min`), h('span', { class: 'muted small' }, 'practiced')),
      h('div', null, h('span', { class: 'big-number' }, String(streak(hist.practice, now))), h('span', { class: 'muted small' }, 'day streak')),
      h('div', null, h('span', { class: 'big-number' }, String(sessions)), h('span', { class: 'muted small' }, 'sessions'))),

    h('h2', { class: 'section-title' }, 'Your range'),
    h('div', { class: 'chart-box' }, rangeCanvas),
    h('h2', { class: 'section-title' }, 'Pitch test'),
    h('div', { class: 'chart-box' }, pitchCanvas),
    h('h2', { class: 'section-title' }, 'Minutes each day, last 30 days'),
    h('div', { class: 'chart-box' }, minutesCanvas),

    h('h2', { class: 'section-title' }, 'Best scores'),
    bestRows.length
      ? h('div', { class: 'table-box' }, h('table', { class: 'bests', testid: 'bests' },
        h('thead', null, h('tr', null, h('th', { scope: 'col' }, 'Drill'), LEVELS.map((l) => h('th', { scope: 'col' }, l[0].toUpperCase() + l.slice(1))))),
        h('tbody', null, bestRows.map((r) => h('tr', null, h('th', { scope: 'row' }, r.d.name), r.best.map((b) => h('td', null, b === null ? '–' : `${b}%`)))))))
      : h('p', { class: 'muted', testid: 'bests' }, 'Finish a drill at Easy or above to see your best scores here.'),

    h('h2', { class: 'section-title' }, 'Sustain'),
    h('p', { class: 'muted', style: { margin: '0 4px' } }, bestSustain ? `Longest in-tune hold: ${bestSustain.toFixed(1)} seconds.` : 'Try sustain training from Tools.'),

    h('h2', { class: 'section-title' }, 'Achievements'),
    h('div', { class: 'achievements' }, ACHIEVEMENTS.map((a) => {
      const when = state.achievements[a.id];
      return h('div', { class: `achievement${when ? ' earned' : ''}`, testid: 'achievement' },
        icon(when ? 'starFill' : 'star'),
        h('strong', null, a.name),
        h('span', { class: 'muted small' }, when ? `Earned ${fmtDate(when, now)}` : a.description));
    })),

    h('h2', { class: 'section-title' }, 'Recent sessions'),
    historyItems.length
      ? listOf(historyItems.map((x) => h('div', { class: 'row', testid: 'history-item' },
        icon(x.icon),
        h('span', { class: 'row-main' }, h('span', { class: 'row-title' }, x.title), h('span', { class: 'row-sub', style: { display: 'block' } }, x.detail)),
        h('span', { class: 'row-end' }, fmtDate(x.date, now)))))
      : h('p', { class: 'muted', style: { margin: '0 4px' } }, 'Nothing yet. Your sessions will show up here.'),

    h('h2', { class: 'section-title' }, 'Backup'),
    listOf(row({ title: 'Back up or restore', sub: 'Your progress is stored on this phone only', href: '#/settings', iconName: 'share' })),
  );

  const draw = () => {
    const ranges = hist.range.map((e) => ({ x: Date.parse(e.date), low: e.low, high: e.high }));
    lineChart(rangeCanvas, {
      band: ranges,
      yMin: ranges.length ? Math.min(...ranges.map((r) => r.low)) - 2 : 40,
      yMax: ranges.length ? Math.max(...ranges.map((r) => r.high)) + 2 : 70,
      formatY: (v) => nameOf(v), formatX: shortDate, empty: 'Take the range test to start tracking your range.',
    });
    lineChart(pitchCanvas, {
      series: [{ name: 'Accuracy', points: hist.pitch.map((e) => ({ x: Date.parse(e.date), y: e.accuracy })) }],
      yMin: 0, yMax: 100, formatY: (v) => `${v}%`, formatX: shortDate, empty: 'Take the pitch test to see your score here.',
    });
    const bars = [];
    for (let i = 29; i >= 0; i--) {
      const d = new Date(now.getTime() - i * 86400000);
      bars.push({ label: i === 0 ? 'Today' : shortDate(d), value: Math.round((hist.practice[dayKey(d)] ?? 0) / 60) });
    }
    barChart(minutesCanvas, { bars, goal: state.settings.dailyGoalMin, formatY: (v) => `${v} min` });
  };
  requestAnimationFrame(draw);
  const onResize = () => draw();
  window.addEventListener('resize', onResize);
  return () => window.removeEventListener('resize', onResize);
}
