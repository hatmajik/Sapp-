// Sustain training: hear a note, then hold it steadily for a goal time.

import { h, append, button, segmented, toggle, listOf, control } from './ui.js';
import { PianoRoll, themeColors } from './pianoroll.js';
import { micGate } from './mic-panel.js';
import { createListener } from './listen.js';
import { sustainMetrics } from './analysis.js';
import { TOLERANCE, liveClass } from './scoring.js';
import { recordSustain, addPractice, checkAchievements, ACHIEVEMENTS } from './store.js';
import { noteName, SAFE_MIN, SAFE_MAX } from './music.js';
import { centsLabel } from './screen-monitor.js';

const GOALS = [5, 10, 15, 20];
const REFERENCE = 1.5;

function drawVolume(canvas, frames, now) {
  const dpr = Math.min(3, globalThis.devicePixelRatio || 1);
  const w = canvas.clientWidth;
  const hgt = canvas.clientHeight;
  if (canvas.width !== Math.round(w * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(hgt * dpr);
  }
  const c = canvas.getContext('2d');
  const C = themeColors();
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  c.clearRect(0, 0, w, hgt);
  c.strokeStyle = C.fg;
  c.globalAlpha = 0.8;
  c.lineWidth = 2;
  c.beginPath();
  let started = false;
  for (const f of frames) {
    if (f.t < now - 8) continue;
    const x = w - ((now - f.t) / 8) * w;
    const y = hgt - Math.max(0, Math.min(1, (f.db + 60) / 60)) * (hgt - 4) - 2;
    if (!started) c.moveTo(x, y);
    else c.lineTo(x, y);
    started = true;
  }
  c.stroke();
  c.globalAlpha = 1;
}

export function mount(el, params, ctx) {
  const { store, engine } = ctx;
  const settings = store.state.settings;
  const profile = store.state.profile ?? { low: 45, high: 62 };
  const nameOf = (m) => noteName(m, { naming: settings.naming, accidentals: settings.accidentals });
  const tol = TOLERANCE[settings.tolerance];
  let midi = Number(params.midi) || Math.round((profile.low + profile.high) / 2);
  let goal = GOALS.includes(Number(params.goal)) ? Number(params.goal) : 10;
  let drone = false;

  const noteSel = h('select', { class: 'picker', 'aria-label': 'Note to hold' });
  for (let m = SAFE_MIN; m <= SAFE_MAX; m++) noteSel.append(h('option', { value: String(m), selected: m === midi }, nameOf(m)));
  noteSel.addEventListener('change', () => { midi = Number(noteSel.value); });

  const timer = h('div', { class: 'sustain-timer big-number', 'aria-live': 'off' }, '0.0 s');
  const status = h('p', { class: 'muted sustain-status' }, `Hold ${nameOf(midi)} for ${goal} seconds.`);
  const canvas = h('canvas', { class: 'roll-canvas', role: 'img', 'aria-label': 'The note to hold and your pitch' });
  const volume = h('canvas', { class: 'volume-canvas', 'aria-hidden': 'true' });
  const stage = h('div', { class: 'stage sustain-stage' }, canvas);
  const finishBtn = button('Finish', () => finish(), { variant: 'secondary', testid: 'sustain-finish' });
  finishBtn.hidden = true;

  append(el,
    h('h1', { class: 'large-title' }, 'Sustain training'),
    h('p', { class: 'lede' }, 'Hear the note, then hold it as steadily as you can. Breathe low before you start.'),
    listOf(
      control('Note', noteSel),
      control('Goal', segmented(GOALS.map((g) => ({ value: g, label: `${g} s` })), goal, (v) => { goal = Number(v); status.textContent = `Hold ${nameOf(midi)} for ${goal} seconds.`; }, { label: 'Goal' })),
      toggle('Keep the note sounding', drone, (v) => { drone = v; }, { hint: 'A quiet drone plays while you hold.' }),
    ),
    h('div', { class: 'sustain-live' }, timer, status),
    stage,
    h('div', { class: 'volume-wrap' }, h('span', { class: 'muted small' }, 'Volume'), volume),
    h('div', { class: 'live-controls', style: { padding: '12px 0' } }, finishBtn),
  );

  const roll = new PianoRoll(canvas, { pxPerSecond: 50, nowFraction: 0.6, nameOf });
  roll.setView({ center: midi, span: 8 });
  const listener = createListener(ctx, { keep: 60 });
  let raf = 0;
  let holdStart = 0;
  let holdEnd = 0;
  let latency = 0;
  let running = false;
  let done = false;

  const heldFrames = () => listener.frames
    .map((f) => ({ ...f, t: f.t - latency }))
    .filter((f) => f.t >= holdStart && f.t <= holdEnd);

  // Current in-tune streak, tolerating short dropouts like the final score does.
  const streak = (frames) => {
    let start = null;
    let last = null;
    for (const f of frames) {
      const ok = f.voiced && Math.abs((f.midi - midi) * 100) <= tol;
      if (!ok) continue;
      if (start === null || f.t - last > 0.15) start = f.t;
      last = f.t;
    }
    const now = engine.now() - latency;
    return start !== null && now - last < 0.3 ? last - start : 0;
  };

  function loop() {
    raf = requestAnimationFrame(loop);
    const now = engine.now() - latency;
    const frames = listener.frames.map((f) => ({ t: f.t - latency, midi: f.voiced ? f.midi : null, db: f.db }));
    const draw = frames.map((f) => ({
      t: f.t, midi: f.midi, cls: f.midi === null ? 'none' : f.t >= holdStart ? liveClass((f.midi - midi) * 100, tol) : 'none',
    }));
    if (now < holdStart) {
      status.textContent = 'Listen…';
    } else {
      const s = streak(heldFrames());
      timer.textContent = `${s.toFixed(1)} s`;
      const last = draw.at(-1);
      status.textContent = last && last.midi !== null ? centsLabel(Math.round((last.midi - midi) * 100)) : `Sing ${nameOf(midi)}`;
    }
    roll.draw({
      now, frames: draw, range: profile,
      targets: [{ t: holdStart, dur: holdEnd - holdStart, midi, state: now >= holdStart ? 'active' : 'upcoming', fill: Math.min(1, streak(heldFrames()) / goal), cls: 'good' }],
    });
    drawVolume(volume, frames, now);
    if (now > holdEnd + 0.1) finish();
  }

  function finish() {
    if (!running || done) return;
    done = true;
    running = false;
    cancelAnimationFrame(raf);
    engine.stopDrone();
    const frames = heldFrames();
    listener.stop();
    ctx.keepAwake(false);
    finishBtn.hidden = true;
    const m = sustainMetrics(frames, midi, { tol, goal });
    let earned = [];
    store.update((s) => {
      recordSustain(s, { date: new Date().toISOString(), midi, goal, longestHold: Math.round(m.longestHold * 10) / 10, driftCents: Math.round(m.driftCents), score: m.score });
      addPractice(s, holdEnd - holdStart + REFERENCE);
      earned = checkAchievements(s);
    });
    for (const id of earned) ctx.toast(`Achievement: ${ACHIEVEMENTS.find((a) => a.id === id).name}`);
    el.append(h('div', { class: 'result-panel' }, h('div', { class: 'result-inner' },
      h('div', { class: 'result-score big-number', testid: 'sustain-score' }, `${m.score}%`),
      h('p', null, m.longestHold >= goal ? `Goal reached: ${goal} seconds.` : `Goal: ${goal} seconds.`),
      h('ul', { class: 'plain-list' },
        h('li', null, 'Longest in-tune hold: ', h('strong', { testid: 'sustain-hold' }, `${m.longestHold.toFixed(1)} s`)),
        h('li', null, 'Drift: ', h('strong', { testid: 'sustain-drift' }, `${Math.round(m.driftCents)} cent${Math.round(m.driftCents) === 1 ? '' : 's'}`), m.driftCents <= 10 ? ' (very steady)' : m.driftCents <= 25 ? ' (fairly steady)' : ' (wandering)'),
        h('li', null, m.vibrato ? `Vibrato: ${m.vibrato.rate.toFixed(1)} per second, about ±${Math.round(m.vibrato.extent)} cents.` : 'No vibrato detected.'),
        h('li', null, `In tune ${Math.round(m.inTune * 100)}% of the time you were singing.`)),
      h('div', { class: 'stack', style: { marginTop: '22px' } },
        button('Again', () => ctx.navigate(`/tools/sustain?midi=${midi}&goal=${goal}`, { replace: true }), { block: true }),
        button('Done', () => ctx.navigate('/today'), { block: true, variant: 'secondary' })))));
  }

  micGate(stage, ctx, {
    title: 'Ready to hold',
    text: 'You will hear the note first. Start singing when it stops.',
    label: 'Start',
    testid: 'sustain-start',
    onStart: async () => {
      await listener.start();
      latency = engine.latency();
      const t0 = engine.now() + 0.2;
      engine.playNote(midi, { when: t0, dur: REFERENCE - 0.1, instrument: 'soft' });
      holdStart = t0 + REFERENCE;
      holdEnd = holdStart + goal + 2;
      if (drone) setTimeout(() => { if (running) engine.startDrone(midi); }, (holdStart - engine.now()) * 1000);
      running = true;
      finishBtn.hidden = false;
      ctx.keepAwake(true);
      loop();
    },
  });
  requestAnimationFrame(() => roll.draw({ now: 0, range: profile, targets: [{ t: 0.3, dur: goal, midi, state: 'upcoming' }] }));

  const stop = () => {
    cancelAnimationFrame(raf);
    engine.stopDrone();
    listener.stop();
    running = false;
  };
  ctx.onHide(() => {
    if (running) {
      stop();
      ctx.navigate(location.hash.slice(1), { replace: true });
    }
  });
  return stop;
}
