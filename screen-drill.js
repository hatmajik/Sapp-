// The drill player: live piano roll while you sing, then your result.

import { h, append, button, starsLabel, toast } from './ui.js';
import { PianoRoll } from './pianoroll.js';
import { micGate } from './mic-panel.js';
import { createListener } from './listen.js';
import { DrillSession } from './session.js';
import { getDrill, createRun, LEVELS, patternSpan } from './drills.js';
import { TOLERANCE, centsOff, liveClass } from './scoring.js';
import { recordDrill, addPractice, bestScore, checkAchievements, ACHIEVEMENTS } from './store.js';
import { unlockedLevel } from './coach.js';
import { noteName } from './music.js';
import { centsLabel } from './screen-monitor.js';

const LEVEL_NAMES = { practice: 'Practice', easy: 'Easy', medium: 'Medium', hard: 'Hard' };

export function mount(el, params, ctx) {
  const { store, engine } = ctx;
  const state = store.state;
  const settings = state.settings;
  const drill = getDrill(params.id, state.customDrills);
  if (!drill) {
    el.classList.remove('bleed');
    el.append(h('h1', { class: 'large-title' }, 'Drill not found'), button('Back to drills', () => ctx.navigate('/train')));
    return undefined;
  }
  ctx.setTitle(drill.name);
  const nameOf = (m) => noteName(m, { naming: settings.naming, accidentals: settings.accidentals });
  const profile = state.profile ?? { low: 45, high: 62 };
  const level = LEVELS.includes(params.level) ? params.level : unlockedLevel(state, drill.id);
  const tol = TOLERANCE[settings.tolerance];
  const runOpts = {
    level,
    low: profile.low,
    high: profile.high,
    bpm: params.bpm ? Number(params.bpm) : drill.bpm,
    guide: params.guide ?? 'melody',
    metronome: params.metronome !== 'false',
    loop: params.loop === 'true',
    direction: params.direction ?? 'updown',
    maxKeys: params.keys ? Number(params.keys) : 12,
    start: params.start ? Number(params.start) : null,
    extend: params.extend ? Number(params.extend) : 0,
    nameOf,
  };
  const run = createRun(drill, runOpts);
  const firstSeg = createRun(drill, { ...runOpts, rng: () => 0.5 }).next();

  // ---------- Layout ----------
  const keyLabel = h('span', { class: 'drill-key', testid: 'key-label' }, firstSeg ? firstSeg.label : '');
  const noteEl = h('div', { class: 'live-note', testid: 'note-name' }, '–');
  const centsEl = h('div', { class: 'live-cents', testid: 'cents' });
  const needle = h('div', { class: 'needle-dot', hidden: true });
  const chips = h('div', { class: 'chips', 'aria-label': 'Scores so far' });
  const canvas = h('canvas', { class: 'roll-canvas', role: 'img', 'aria-label': 'Target notes and your pitch' });
  const stage = h('div', { class: 'stage' }, canvas);
  const stopBtn = button('Stop', () => session && session.stop('stopped'), { variant: 'secondary', testid: 'drill-stop', icon: 'stop' });
  stopBtn.hidden = true;

  append(el,
    h('div', { class: 'drill-head' }, keyLabel, h('span', { class: 'drill-level' }, LEVEL_NAMES[level])),
    run.narrow ? h('p', { class: 'drill-note', testid: 'narrow-note' }, 'Your range is narrower than this drill, so it runs once in the middle of your range.') : null,
    h('div', { class: 'live-readout compact' },
      noteEl,
      h('div', { class: 'live-side' }, centsEl, h('div', { class: 'needle', 'aria-hidden': 'true' }, h('span', { class: 'needle-mid' }), needle))),
    stage,
    h('div', { class: 'live-controls' }, chips, stopBtn),
  );

  const roll = new PianoRoll(canvas, { pxPerSecond: 110, nowFraction: 0.3, nameOf });
  if (drill.kind === 'pattern' && firstSeg) {
    const span = patternSpan(drill.steps);
    roll.setView({ center: firstSeg.root + (span.min + span.max) / 2, span: Math.max(14, span.max - span.min + 6) });
  } else {
    roll.setView({ center: Math.round((profile.low + profile.high) / 2), span: Math.max(14, profile.high - profile.low + 4) });
  }

  let session = null;
  let raf = 0;
  const listener = createListener(ctx, { keep: 120 });

  // ---------- Live drawing ----------
  function loop() {
    raf = requestAnimationFrame(loop);
    if (!session) return;
    const snap = session.snapshot();
    keyLabel.textContent = snap.label;
    const lastFrame = snap.frames.at(-1);
    const sung = lastFrame && lastFrame.midi !== null && snap.now - lastFrame.t < 0.2 ? lastFrame.midi : null;
    const target = snap.activeTarget;
    if (sung === null) {
      noteEl.textContent = '–';
      centsEl.textContent = target ? `Sing ${nameOf(target.midi)}` : '';
      needle.hidden = true;
    } else {
      noteEl.textContent = nameOf(sung);
      const ref = target ? target.midi : Math.round(sung);
      const c = Math.round(centsOff(sung, ref, settings.octaveFold));
      const shown = Math.max(-99, Math.min(99, c));
      centsEl.textContent = target ? `${centsLabel(shown)} from ${nameOf(target.midi)}` : centsLabel(shown);
      needle.hidden = false;
      needle.style.left = `${50 + Math.max(-50, Math.min(50, c / 2))}%`;
      needle.dataset.cls = liveClass(c, tol);
    }
    const visible = snap.targets.filter((t) => t.t + t.dur > snap.now - 1 && t.t < snap.now + 4);
    if (visible.length) {
      const ms = visible.flatMap((t) => (t.toMidi === undefined ? [t.midi] : [t.midi, t.toMidi]));
      roll.targetCenter = (Math.min(...ms) + Math.max(...ms)) / 2;
    }
    roll.draw({
      now: snap.now, frames: snap.frames, targets: snap.targets, listen: snap.listen, range: profile,
      current: sung === null ? null : { midi: sung, cls: target ? liveClass(centsOff(sung, target.midi, settings.octaveFold), tol) : 'none' },
    });
  }

  // ---------- Results ----------
  const showPanel = (content) => {
    cancelAnimationFrame(raf);
    stopBtn.hidden = true;
    el.append(h('div', { class: 'result-panel', role: 'dialog', 'aria-label': 'Result' }, h('div', { class: 'result-inner' }, content)));
  };
  const doneTarget = params.from === 'today' ? '/today' : `/train/${encodeURIComponent(drill.id)}`;
  const again = () => ctx.navigate(location.hash.slice(1), { replace: true });

  function finished(result) {
    listener.stop();
    ctx.keepAwake(false);
    const practice = level === 'practice';
    const prevBest = bestScore(store.state, drill.id, level);
    const before = unlockedLevel(store.state, drill.id);
    let earned = [];
    let after = before;
    store.update((s) => {
      recordDrill(s, {
        date: new Date().toISOString(), drillId: drill.id, level, score: result.score, timing: result.timing,
        stars: result.stars, seconds: Math.round(result.seconds), practice,
        notes: result.notes.map((n) => ({ midi: n.midi, meanCents: n.meanCents, inTune: n.inTune, onsetError: n.onsetError })),
      });
      addPractice(s, result.seconds);
      after = unlockedLevel(s, drill.id);
      if (after !== before) s.levels[drill.id] = after;
      earned = checkAchievements(s);
    });
    for (const id of earned) toast(`Achievement: ${ACHIEVEMENTS.find((a) => a.id === id).name}`);

    const watch = result.flatSharp.filter((n) => n.count >= 2 && Math.abs(n.meanCents) >= 12)
      .sort((a, b) => Math.abs(b.meanCents) - Math.abs(a.meanCents)).slice(0, 3);
    const best = !practice && (prevBest === null || result.score > prevBest);
    const unlockedNext = !practice && after !== before;
    showPanel([
      h('div', { class: 'result-score big-number', testid: 'result-score' }, `${result.score}%`),
      h('div', { class: 'result-stars', testid: 'result-stars', 'aria-label': `${result.stars} of 3 stars` }, starsLabel(result.stars)),
      h('div', { testid: 'drill-result', class: 'result-lines' },
        h('p', null, `Pitch ${result.score}%, timing ${result.timing}%`),
        practice ? h('p', { class: 'muted' }, 'Practice run: not counted toward your best.')
          : h('p', { class: 'muted' }, best ? 'New best for this level.' : `Your best on ${LEVEL_NAMES[level]}: ${prevBest}%.`),
        unlockedNext ? h('p', null, `${LEVEL_NAMES[after]} level unlocked.`) : null,
        watch.length ? h('div', null,
          h('h2', { class: 'section-title', style: { margin: '18px 0 6px' } }, 'Notes to watch'),
          h('ul', { class: 'plain-list' }, watch.map((n) => h('li', null,
            `${nameOf(n.midi)}: ${Math.round(Math.abs(n.meanCents))} cents ${n.meanCents < 0 ? 'flat' : 'sharp'} on average`)))) : null),
      h('div', { class: 'stack', style: { marginTop: '22px' } },
        unlockedNext && after !== 'practice' ? button(`Try ${LEVEL_NAMES[after]}`, () => {
          const q = new URLSearchParams(location.hash.split('?')[1] ?? '');
          q.set('level', after);
          ctx.navigate(`/drill/${encodeURIComponent(drill.id)}?${q}`, { replace: true });
        }, { block: true, testid: 'result-next-level' }) : null,
        button('Again', again, { block: true, variant: unlockedNext ? 'secondary' : 'primary', testid: 'result-again' }),
        button('Done', () => ctx.navigate(doneTarget), { block: true, variant: 'secondary', testid: 'result-done' })),
    ]);
  }

  function stopped(detail) {
    listener.stop();
    ctx.keepAwake(false);
    if (detail.seconds > 5) store.update((s) => addPractice(s, detail.seconds));
    const why = detail.reason === 'hidden' ? 'The drill stopped because the app went into the background.'
      : detail.reason === 'interrupted' ? 'The drill stopped because sound was interrupted.'
        : 'Stopped.';
    showPanel([
      h('h2', { class: 'result-title' }, why),
      h('p', { class: 'muted', testid: 'drill-stopped' }, 'Nothing from this run was saved.'),
      h('div', { class: 'stack', style: { marginTop: '22px' } },
        button('Start again', again, { block: true, testid: 'result-again' }),
        button('Done', () => ctx.navigate(doneTarget), { block: true, variant: 'secondary' })),
    ]);
  }

  micGate(stage, ctx, {
    title: firstSeg ? firstSeg.label : drill.name,
    text: level === 'medium' || drill.kind !== 'pattern'
      ? 'Listen first, then sing it back. Headphones give the best results.'
      : level === 'hard' ? 'You hear one note, then you are on your own.' : 'A chord plays, then sing along with the melody.',
    label: 'Start',
    onStart: async () => {
      await listener.start();
      session = new DrillSession({ engine, run, listener, tol, octaveFold: settings.octaveFold });
      session.addEventListener('segment', (e) => {
        const s = e.detail.score;
        chips.append(h('span', { class: 'chip', dataset: { cls: s >= 0.8 ? 'good' : s >= 0.5 ? 'close' : 'off' }, title: `${Math.round(s * 100)}%` }));
      });
      session.addEventListener('finished', (e) => finished(e.detail));
      session.addEventListener('stopped', (e) => stopped(e.detail));
      session.start();
      stopBtn.hidden = false;
      ctx.keepAwake(true);
      loop();
    },
  });
  requestAnimationFrame(() => roll.draw({
    now: 0, range: profile, targets: firstSeg ? firstSeg.targets.map((t) => ({ ...t, t: t.t + 0.6, state: 'upcoming' })) : [],
  }));

  ctx.onHide(() => { if (session) session.stop('hidden'); });
  return () => {
    cancelAnimationFrame(raf);
    if (session) session.stop('left');
    listener.stop();
  };
}
