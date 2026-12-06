// Today: the coach's plan for this session, your daily goal and streak,
// and a few plain-language notes from your recent singing.

import { h, append, icon, listOf, row } from './ui.js';
import { buildPlan, insights, streak, todaySeconds } from './coach.js';
import { dayKey } from './store.js';

// The plan is built from history before today, so it stays the same all day
// and finished items can be ticked off instead of disappearing.
export function stateBeforeToday(state, now) {
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  const before = (e) => new Date(e.date) < start;
  const practice = { ...state.history.practice };
  delete practice[dayKey(now)];
  return {
    ...state,
    history: {
      range: state.history.range.filter(before),
      pitch: state.history.pitch.filter(before),
      drills: state.history.drills.filter(before),
      sustain: state.history.sustain.filter(before),
      practice,
    },
  };
}

export function itemHref(item) {
  if (item.kind === 'range-test') return '#/tools/range-test';
  if (item.kind === 'pitch-test') return '#/tools/pitch-test';
  if (item.kind === 'sustain') return `#/tools/sustain?midi=${item.midi}&goal=${item.goal}`;
  const q = new URLSearchParams({ level: item.level, keys: String(item.maxKeys ?? 12), direction: item.direction ?? 'updown', from: 'today' });
  if (item.extend) q.set('extend', String(item.extend));
  return `#/drill/${encodeURIComponent(item.drillId)}?${q}`;
}

function isDone(item, state, now) {
  const today = dayKey(now);
  const onToday = (e) => dayKey(new Date(e.date)) === today;
  const h2 = state.history;
  if (item.kind === 'range-test') return h2.range.some(onToday);
  if (item.kind === 'pitch-test') return h2.pitch.some(onToday);
  if (item.kind === 'sustain') return h2.sustain.some(onToday);
  return h2.drills.some((e) => e.drillId === item.drillId && onToday(e));
}

function goalRing(minutes, goal) {
  const k = Math.min(1, minutes / goal);
  const r = 30;
  const c = 2 * Math.PI * r;
  const wrap = h('div', { class: 'goal-ring', testid: 'goal-ring', role: 'img', 'aria-label': `${Math.round(minutes)} of ${goal} minutes practiced today` });
  wrap.innerHTML = `<svg viewBox="0 0 76 76" width="76" height="76" aria-hidden="true">
    <circle cx="38" cy="38" r="${r}" fill="none" style="stroke: var(--bg-sunk)" stroke-width="8"/>
    <circle cx="38" cy="38" r="${r}" fill="none" style="stroke: var(--fg)" stroke-width="8" stroke-linecap="round"
      stroke-dasharray="${(c * k).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 38 38)"/>
  </svg><span class="goal-num">${Math.round(minutes)}</span>`;
  return wrap;
}

export function mount(el, params, ctx) {
  const now = new Date();
  const state = ctx.store.state;
  const plan = buildPlan(stateBeforeToday(state, now), now);
  const minutes = todaySeconds(state, now) / 60;
  const goal = state.settings.dailyGoalMin;
  const days = streak(state.history.practice, now);
  const notes = insights(state, now);
  const items = plan.map((item) => ({ item, done: isDone(item, state, now) }));
  const next = items.find((x) => !x.done);

  append(el,
    h('p', { class: 'today-date muted' }, now.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })),
    h('h1', { class: 'large-title' }, 'Today'),
    h('div', { class: 'today-head' },
      goalRing(minutes, goal),
      h('div', null,
        h('p', { class: 'today-goal' }, minutes >= goal ? 'Daily goal reached.' : `${Math.round(minutes)} of ${goal} minutes`),
        h('p', { class: 'muted', testid: 'streak' }, days > 0 ? `${days}-day streak` : 'Practice today to start a streak.'))),
    h('h2', { class: 'section-title' }, 'Your session'),
    h('ol', { class: 'list plan' }, items.map(({ item, done }, i) => h('li', null,
      h('a', { class: `row plan-row${done ? ' done' : ''}`, href: itemHref(item), testid: 'plan-item' },
        h('span', { class: 'plan-num', 'aria-hidden': 'true' }, done ? icon('check') : String(i + 1)),
        h('span', { class: 'row-main' },
          h('span', { class: 'row-title' }, item.title),
          h('span', { class: 'row-sub', style: { display: 'block' } }, done ? 'Done today' : item.reason)),
        h('span', { class: 'row-end' }, `${item.minutes} min`))))),
    next ? h('a', { class: 'btn btn-primary btn-block', href: itemHref(next.item), style: { marginTop: '14px' }, testid: 'plan-start' },
      icon('play'), items.some((x) => x.done) ? 'Continue your session' : 'Start your session')
      : h('p', { class: 'muted', style: { margin: '14px 4px 0' } }, 'Session complete. Nice work.'),
    notes.length ? h('h2', { class: 'section-title' }, 'From your singing') : null,
    notes.length ? h('ul', { class: 'insights' }, notes.map((n) => h('li', { testid: 'insight' }, icon('lightbulb'), h('span', null, n)))) : null,
    h('h2', { class: 'section-title' }, 'Quick tools'),
    listOf(
      row({ title: 'Pitch monitor', href: '#/tools/monitor', iconName: 'wave' }),
      row({ title: 'Piano', href: '#/tools/piano', iconName: 'piano' }),
      row({ title: 'Recorder', href: '#/tools/recorder', iconName: 'record' }),
    ),
  );
}
