// Vocal range test: hold your lowest note, then your highest, and see your
// range and closest voice type.

import { h, append, button } from './ui.js';
import { Keyboard } from './keyboard.js';
import { micGate } from './mic-panel.js';
import { createListener } from './listen.js';
import { HeldNoteDetector } from './scoring.js';
import { classifyVoice, VOICE_TYPES, noteName } from './music.js';
import { recordRange, addPractice, checkAchievements, ACHIEVEMENTS } from './store.js';

function voiceChart(low, high, best, nameOf) {
  const W = 340;
  const rowH = 30;
  const left = 104;
  const right = W - 10;
  const lo = 36;
  const hi = 88;
  const X = (m) => left + ((m - lo) / (hi - lo)) * (right - left);
  const H = VOICE_TYPES.length * rowH + 28;
  const rows = VOICE_TYPES.map((v, i) => {
    const y = 8 + i * rowH;
    const isBest = v.id === best.id;
    return `<text x="0" y="${y + 17}" style="fill: var(--${isBest ? 'fg' : 'muted'}); font: ${isBest ? 800 : 600} 13px var(--font-ui)">${v.name}</text>
      <rect x="${X(v.low)}" y="${y + 6}" width="${X(v.high) - X(v.low)}" height="14" rx="7" style="fill: var(--fg); opacity: ${isBest ? 0.9 : 0.28}"/>`;
  }).join('');
  const band = `<rect x="${X(low)}" y="2" width="${Math.max(2, X(high) - X(low))}" height="${VOICE_TYPES.length * rowH + 8}" rx="6" style="fill: var(--fg); opacity: 0.1"/>
    <line x1="${X(low)}" x2="${X(low)}" y1="2" y2="${H - 20}" style="stroke: var(--fg)" stroke-dasharray="3 4"/>
    <line x1="${X(high)}" x2="${X(high)}" y1="2" y2="${H - 20}" style="stroke: var(--fg)" stroke-dasharray="3 4"/>`;
  const ticks = [36, 48, 60, 72, 84].map((m) => `<text x="${X(m)}" y="${H - 4}" text-anchor="middle" style="fill: var(--muted); font: 600 11px var(--font-ui)">${nameOf(m)}</text>`).join('');
  const wrap = document.createElement('div');
  wrap.className = 'voice-chart';
  wrap.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Your range compared with the six voice types">${band}${rows}${ticks}</svg>`;
  return wrap;
}

export function mount(el, params, ctx) {
  const { store } = ctx;
  const settings = store.state.settings;
  const nameOf = (m) => noteName(m, { naming: settings.naming, accidentals: settings.accidentals });
  let step = 'intro';
  let low = null;
  let high = null;
  let live = null;
  let raf = 0;
  const startedAt = performance.now();
  const detector = new HeldNoteDetector({ minHold: 0.5 });
  const listener = createListener(ctx, {
    keep: 3,
    onFrame: (f) => {
      live = f.voiced ? f.midi : null;
      const held = detector.push(f);
      if (!held) return;
      if (step === 'low' && (low === null || held.midi < low)) low = held.midi;
      if (step === 'high' && (high === null || held.midi > high)) high = held.midi;
    },
  });

  const stopListening = () => {
    cancelAnimationFrame(raf);
    listener.stop();
    ctx.keepAwake(false);
  };

  function singStep(which) {
    cancelAnimationFrame(raf);
    step = which;
    detector.reset();
    if (which === 'low') low = null;
    else high = null;
    el.replaceChildren();
    const found = h('p', { class: 'range-found', testid: 'range-found' });
    const liveNote = h('div', { class: 'live-note range-live', 'aria-live': 'off' }, '–');
    const stage = h('div', { class: 'range-stage' }, liveNote, found);
    const kbWrap = h('div', { class: 'range-keys' });
    const kb = new Keyboard(kbWrap, { low: 33, high: 89, showNames: false, nameOf });
    const next = button(which === 'low' ? 'Next: highest note' : 'See my range', () => {
      if (which === 'low') singStep('high');
      else result();
    }, { block: true, testid: 'range-next', disabled: true });
    const redo = button('Start this note again', () => {
      detector.reset();
      if (which === 'low') low = null;
      else high = null;
    }, { block: true, variant: 'secondary', testid: `range-redo-${which}` });
    append(el,
      h('h1', { class: 'large-title' }, which === 'low' ? 'Lowest note' : 'Highest note'),
      h('p', { class: 'lede' }, which === 'low'
        ? 'Slide down slowly to the lowest note you can sing comfortably, and hold it for about a second. Stop if it starts to feel strained.'
        : 'Now slide up to your highest note. Head voice and falsetto count. Hold it for about a second, gently.'),
      stage,
      kbWrap,
      h('div', { class: 'stack', style: { marginTop: '18px' } }, next, redo),
    );

    let lastCentered = null;
    const update = () => {
      raf = requestAnimationFrame(update);
      liveNote.textContent = live === null ? '–' : nameOf(live);
      const best = which === 'low' ? low : high;
      found.textContent = best === null
        ? 'Hold a note for a second to record it.'
        : `${which === 'low' ? 'Lowest' : 'Highest'} note held: ${nameOf(best)}`;
      next.disabled = best === null;
      kb.highlight(live, 'none');
      const a = low ?? high;
      const b = high ?? low;
      kb.setRange(a === null ? null : { low: Math.min(a, b), high: Math.max(a, b) });
      const focus = live !== null ? Math.round(live) : best;
      if (focus !== null && focus !== lastCentered) {
        kb.scrollTo(focus);
        lastCentered = focus;
      }
    };
    if (listener.running) update();
    else {
      micGate(stage, ctx, {
        title: 'Ready when you are',
        text: 'Tap start, then sing. Use headphones if you have them.',
        onStart: async () => {
          await listener.start();
          ctx.keepAwake(true);
          update();
        },
      });
    }
    requestAnimationFrame(() => kb.scrollTo(which === 'low' ? 45 : 64));
  }

  function result() {
    stopListening();
    step = 'result';
    el.replaceChildren();
    const lo = Math.min(low, high);
    const hi = Math.max(low, high);
    const { type } = classifyVoice(lo, hi);
    const span = hi - lo;
    append(el,
      h('h1', { class: 'large-title' }, 'Your range'),
      h('div', { class: 'range-result' },
        h('span', { class: 'big-number', testid: 'range-low-result' }, nameOf(lo)),
        h('span', { class: 'range-to' }, 'to'),
        h('span', { class: 'big-number', testid: 'range-high-result' }, nameOf(hi))),
      h('p', { class: 'muted' }, `${span} semitones, about ${(span / 12).toFixed(1)} octaves.`),
      h('h2', { class: 'section-title' }, 'Voice type'),
      h('p', { testid: 'voice-type', class: 'voice-type' }, `Closest voice type: ${type.name}`),
      h('p', { class: 'muted small' }, 'This is based on range alone. Voice type also depends on the color of your voice and where singing feels comfortable, so treat it as a rough guide.'),
      voiceChart(lo, hi, type, nameOf),
      h('div', { class: 'stack', style: { marginTop: '20px' } },
        button('Save and use this range', () => {
          let earned = [];
          store.update((s) => {
            recordRange(s, { date: new Date().toISOString(), low: lo, high: hi, voiceType: type.id });
            addPractice(s, (performance.now() - startedAt) / 1000);
            s.onboarded = true;
            earned = checkAchievements(s);
          });
          ctx.toast(earned.length ? `Range saved. Achievement: ${ACHIEVEMENTS.find((a) => a.id === earned[0]).name}` : 'Range saved. Exercises now fit this range.');
          ctx.navigate('/today');
        }, { block: true, testid: 'range-save' }),
        button('Redo lowest note', () => singStep('low'), { block: true, variant: 'secondary', testid: 'range-redo-low' }),
        button('Redo highest note', () => singStep('high'), { block: true, variant: 'secondary', testid: 'range-redo-high' })),
    );
  }

  function intro() {
    el.replaceChildren();
    append(el,
      h('h1', { class: 'large-title' }, 'Vocal range test'),
      h('p', { class: 'lede' }, 'You will sing your lowest comfortable note, then your highest, holding each for about a second. It takes a couple of minutes.'),
      h('p', { class: 'muted' }, 'Warm up first if you can. A few gentle glides make your result more accurate and are kinder to your voice.'),
      h('div', { class: 'stack', style: { marginTop: '20px' } },
        button('Start the test', () => singStep('low'), { block: true, testid: 'range-next', icon: 'range' }),
        button('Warm up with glides first', () => ctx.navigate('/drill/glide-fifth?level=easy&keys=6&direction=up'), { block: true, variant: 'secondary' })),
    );
  }

  intro();
  ctx.onHide(() => {
    if (listener.running) {
      stopListening();
      if (step === 'low' || step === 'high') singStep(step);
    }
  });
  return stopListening;
}
