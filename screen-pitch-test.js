// Pitch accuracy test: five short melodies in the middle of your range.
// Each plays once, then again while you sing along.

import { h, append, button } from './ui.js';
import { PianoRoll } from './pianoroll.js';
import { micGate } from './mic-panel.js';
import { createListener } from './listen.js';
import { DrillSession } from './session.js';
import { createPitchTestRun } from './drills.js';
import { recordPitch, addPractice, checkAchievements, ACHIEVEMENTS } from './store.js';
import { noteName } from './music.js';

const TEST_TOLERANCE = 50;

export function rating(accuracy) {
  if (accuracy >= 85) return 'Excellent';
  if (accuracy >= 70) return 'Good';
  if (accuracy >= 40) return 'Developing';
  return 'Needs work';
}

export function mount(el, params, ctx) {
  const { store, engine } = ctx;
  const settings = store.state.settings;
  const profile = store.state.profile ?? { low: 45, high: 62 };
  const nameOf = (m) => noteName(m, { naming: settings.naming, accidentals: settings.accidentals });
  ctx.setTitle('Pitch accuracy test');

  const label = h('span', { class: 'drill-key' }, 'Melody 1 of 5');
  const phase = h('span', { class: 'drill-level' }, '');
  const canvas = h('canvas', { class: 'roll-canvas', role: 'img', 'aria-label': 'Melody notes and your pitch' });
  const stage = h('div', { class: 'stage' }, canvas);
  const stopBtn = button('Stop', () => session && session.stop('stopped'), { variant: 'secondary', icon: 'stop' });
  stopBtn.hidden = true;
  append(el,
    h('div', { class: 'drill-head' }, label, phase),
    h('p', { class: 'drill-note' }, 'Each melody plays once. Then it plays again and you sing along.'),
    stage,
    h('div', { class: 'live-controls' }, h('span', { class: 'chips' }), stopBtn),
  );

  const run = createPitchTestRun({ low: profile.low, high: profile.high, bpm: Number(params.bpm) || 90 });
  const roll = new PianoRoll(canvas, { pxPerSecond: 110, nowFraction: 0.3, nameOf });
  const first = createPitchTestRun({ low: profile.low, high: profile.high }).next();
  roll.setView({ center: first.root + 4, span: 16 });
  const listener = createListener(ctx, { keep: 120 });
  let session = null;
  let raf = 0;

  const loop = () => {
    raf = requestAnimationFrame(loop);
    const snap = session.snapshot();
    label.textContent = snap.label;
    const listening = snap.listen.some((t) => snap.now >= t.t && snap.now < t.t + t.dur);
    phase.textContent = snap.activeTarget ? 'Sing along' : listening ? 'Listen' : '';
    roll.draw({ now: snap.now, frames: snap.frames, targets: snap.targets, listen: snap.listen, range: profile });
  };

  const panel = (content) => {
    cancelAnimationFrame(raf);
    stopBtn.hidden = true;
    el.append(h('div', { class: 'result-panel' }, h('div', { class: 'result-inner' }, content)));
  };

  function finished(result) {
    listener.stop();
    ctx.keepAwake(false);
    const withCents = result.notes.filter((n) => typeof n.meanCents === 'number');
    const meanAbs = withCents.length ? withCents.reduce((a, n) => a + Math.abs(n.meanCents), 0) / withCents.length : null;
    const bias = withCents.length ? withCents.reduce((a, n) => a + n.meanCents, 0) / withCents.length : 0;
    const accuracy = result.score;
    const melodies = result.segments.map((s) => Math.round(s * 100));
    let earned = [];
    store.update((s) => {
      recordPitch(s, {
        date: new Date().toISOString(), accuracy, meanAbsCents: meanAbs === null ? null : Math.round(meanAbs),
        biasCents: Math.round(bias), timing: result.timing, melodies,
      });
      addPractice(s, result.seconds);
      earned = checkAchievements(s);
    });
    for (const id of earned) ctx.toast(`Achievement: ${ACHIEVEMENTS.find((a) => a.id === id).name}`);
    const tendency = Math.abs(bias) >= 8
      ? `You tend to sing ${Math.round(Math.abs(bias))} cents ${bias < 0 ? 'flat' : 'sharp'}.`
      : 'No clear tendency to sing flat or sharp.';
    panel([
      h('div', { class: 'result-score big-number', testid: 'pitch-accuracy' }, `${accuracy}%`),
      h('p', { class: 'result-rating' }, rating(accuracy)),
      h('p', null, `Time spent within ${TEST_TOLERANCE} cents of the note.`),
      h('ul', { class: 'plain-list' },
        meanAbs === null ? null : h('li', null, `Average distance from the note: ${Math.round(meanAbs)} cents.`),
        h('li', null, tendency),
        h('li', null, `Timing: ${result.timing}%.`)),
      h('h2', { class: 'section-title', style: { margin: '18px 0 8px' } }, 'Each melody'),
      h('div', { class: 'bars' }, melodies.map((m, i) => h('div', { class: 'bar-row' },
        h('span', null, `Melody ${i + 1}`),
        h('span', { class: 'bar' }, h('span', { style: { width: `${m}%` } })),
        h('span', { class: 'bar-value' }, `${m}%`)))),
      h('div', { class: 'stack', style: { marginTop: '22px' } },
        button('Done', () => ctx.navigate('/today'), { block: true }),
        button('Take the test again', () => ctx.navigate(location.hash.slice(1), { replace: true }), { block: true, variant: 'secondary' })),
    ]);
  }

  function stopped() {
    listener.stop();
    ctx.keepAwake(false);
    panel([
      h('h2', { class: 'result-title' }, 'Test stopped'),
      h('p', { class: 'muted' }, 'Nothing was saved. The test takes about a minute when you are ready.'),
      h('div', { class: 'stack', style: { marginTop: '22px' } },
        button('Start again', () => ctx.navigate(location.hash.slice(1), { replace: true }), { block: true }),
        button('Done', () => ctx.navigate('/tools'), { block: true, variant: 'secondary' })),
    ]);
  }

  micGate(stage, ctx, {
    title: 'Five short melodies',
    text: 'Listen to each one, then sing along when it plays again. Headphones help the app hear only you.',
    label: 'Start the test',
    testid: 'pitch-start',
    onStart: async () => {
      await listener.start();
      session = new DrillSession({ engine, run, listener, tol: TEST_TOLERANCE, strict: true, octaveFold: settings.octaveFold });
      session.addEventListener('finished', (e) => finished(e.detail));
      session.addEventListener('stopped', stopped);
      session.start();
      stopBtn.hidden = false;
      ctx.keepAwake(true);
      loop();
    },
  });
  requestAnimationFrame(() => roll.draw({ now: 0, range: profile }));

  ctx.onHide(() => { if (session) session.stop('hidden'); });
  return () => {
    cancelAnimationFrame(raf);
    if (session) session.stop('left');
    listener.stop();
  };
}
