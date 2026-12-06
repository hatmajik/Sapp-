// Pitch monitor: sing anything and see the note, how sharp or flat it is,
// and a scrolling line of your pitch over the last few seconds.

import { h, button } from './ui.js';
import { PianoRoll } from './pianoroll.js';
import { micGate } from './mic-panel.js';
import { createListener } from './listen.js';
import { noteName, midiToFreq, SAFE_MIN, SAFE_MAX } from './music.js';
import { liveClass, TOLERANCE } from './scoring.js';
import { addPractice } from './store.js';

export function centsLabel(c) {
  if (c === 0) return '±0 ¢';
  return `${c > 0 ? '+' : '−'}${Math.abs(c)} ¢`;
}

export function mount(el, params, ctx) {
  const { store, engine } = ctx;
  ctx.setTitle('Pitch monitor');
  const st = () => store.state.settings;
  const nameOf = (m) => noteName(m, { naming: st().naming, accidentals: st().accidentals });
  const tol = TOLERANCE[st().tolerance];
  const profile = store.state.profile ?? { low: 45, high: 62 };
  const middle = Math.round((profile.low + profile.high) / 2);

  const noteEl = h('div', { class: 'live-note', testid: 'note-name', 'aria-live': 'off' }, '–');
  const centsEl = h('div', { class: 'live-cents', testid: 'cents' });
  const needle = h('div', { class: 'needle-dot', hidden: true });
  const freqEl = h('div', { class: 'live-freq', testid: 'freq' });
  const meterFill = h('div', { class: 'meter-fill' });
  const canvas = h('canvas', { class: 'roll-canvas', role: 'img', 'aria-label': 'Your pitch over the last few seconds' });
  const stage = h('div', { class: 'stage' }, canvas);

  const droneSel = h('select', { class: 'picker', 'aria-label': 'Drone note' });
  for (let m = SAFE_MIN; m <= SAFE_MAX; m++) droneSel.append(h('option', { value: String(m), selected: m === middle }, nameOf(m)));
  let droneOn = false;
  const droneBtn = button('Drone', () => {
    engine.start().catch(() => {});
    droneOn = !droneOn;
    if (droneOn) engine.startDrone(Number(droneSel.value));
    else engine.stopDrone();
    droneBtn.setAttribute('aria-pressed', String(droneOn));
    droneBtn.lastChild.textContent = droneOn ? 'Drone on' : 'Drone';
  }, { variant: 'secondary', testid: 'drone-toggle' });
  droneBtn.setAttribute('aria-pressed', 'false');
  droneSel.addEventListener('change', () => { if (droneOn) engine.startDrone(Number(droneSel.value)); });

  let paused = false;
  const pauseBtn = button('Pause', () => {
    paused = !paused;
    pauseBtn.lastChild.textContent = paused ? 'Resume' : 'Pause';
  }, { variant: 'secondary', testid: 'pause-btn' });

  el.append(
    h('div', { class: 'live-readout' },
      noteEl,
      h('div', { class: 'live-side' },
        centsEl,
        h('div', { class: 'needle', 'aria-hidden': 'true' }, h('span', { class: 'needle-mid' }), needle),
        h('div', { class: 'live-meta' }, freqEl, h('div', { class: 'meter', 'aria-hidden': 'true' }, meterFill)))),
    stage,
    h('div', { class: 'live-controls' }, droneBtn, droneSel, pauseBtn),
  );

  const roll = new PianoRoll(canvas, { nowFraction: 0.86, nameOf });
  roll.setView({ center: middle, span: 16 });

  let voicedSeconds = 0;
  let lastLog = performance.now();
  let raf = 0;
  const listener = createListener(ctx, {
    keep: 10,
    onFrame: (f) => { if (f.voiced) voicedSeconds += 1024 / engine.sampleRate; },
  });

  const logPractice = () => {
    if (voicedSeconds >= 1) {
      const s = voicedSeconds;
      store.update((state) => addPractice(state, s));
    }
    voicedSeconds = 0;
    lastLog = performance.now();
  };

  const showReadout = (mean, db) => {
    meterFill.style.width = `${Math.max(0, Math.min(1, (db + 60) / 60)) * 100}%`;
    if (mean === null) {
      noteEl.textContent = '–';
      centsEl.textContent = '';
      freqEl.textContent = '';
      needle.hidden = true;
      return;
    }
    const nearest = Math.round(mean);
    const c = Math.round((mean - nearest) * 100);
    noteEl.textContent = nameOf(nearest);
    centsEl.textContent = centsLabel(c);
    freqEl.textContent = `${midiToFreq(mean, st().a4).toFixed(1)} Hz`;
    needle.hidden = false;
    needle.style.left = `${50 + Math.max(-50, Math.min(50, c))}%`;
    needle.dataset.cls = liveClass(c, tol);
  };

  function loop() {
    raf = requestAnimationFrame(loop);
    if (paused) return;
    const frames = listener.frames;
    const now = engine.now() - 0.05;
    const last = frames.at(-1);
    let mean = null;
    if (last && last.voiced && now - last.t < 0.25) {
      // Average the last 0.3 s so vibrato doesn't make the reading jump.
      const recent = [];
      for (let i = frames.length - 1; i >= 0 && last.t - frames[i].t < 0.3; i--) {
        if (frames[i].voiced && Math.abs(frames[i].midi - last.midi) < 0.7) recent.push(frames[i].midi);
      }
      mean = recent.reduce((a, b) => a + b, 0) / recent.length;
    }
    showReadout(mean, last ? last.db : -100);
    const draw = frames.map((f) => ({
      t: f.t,
      midi: f.voiced ? f.midi : null,
      cls: f.voiced ? liveClass((f.midi - Math.round(f.midi)) * 100, tol) : 'none',
    }));
    roll.pxPerSecond = ((canvas.clientWidth - roll.keyWidth) * roll.nowFraction) / 7;
    roll.follow(mean);
    roll.draw({
      now, frames: draw, range: profile,
      current: mean === null ? null : { midi: mean, cls: liveClass((mean - Math.round(mean)) * 100, tol) },
    });
    if (performance.now() - lastLog > 30000) logPractice();
  }

  const stop = () => {
    cancelAnimationFrame(raf);
    raf = 0;
    listener.stop();
    engine.stopDrone();
    droneOn = false;
    droneBtn.setAttribute('aria-pressed', 'false');
    droneBtn.lastChild.textContent = 'Drone';
    logPractice();
    ctx.keepAwake(false);
  };

  const gate = micGate(stage, ctx, {
    title: 'Sing anything',
    text: 'Your pitch shows up here as a line, with the note name above it.',
    onStart: async () => {
      await listener.start();
      ctx.keepAwake(true);
      loop();
    },
  });

  // Draw the empty roll behind the start panel.
  requestAnimationFrame(() => roll.draw({ now: 0, range: profile }));

  ctx.onHide(() => {
    if (listener.running) {
      stop();
      gate.show();
    }
  });
  return stop;
}
