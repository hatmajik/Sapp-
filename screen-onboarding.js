// First run: three short cards, then pick how to start.

import { h, button, icon } from './ui.js';
import { RANGE_PRESETS, noteName } from './music.js';

const svg = (markup, label) => {
  const wrap = document.createElement('div');
  wrap.innerHTML = `<svg viewBox="0 0 320 170" role="img" aria-label="${label}">${markup}</svg>`;
  return wrap.firstChild;
};

// A miniature piano roll: target notes and a voice line landing on them.
function artVoice() {
  const lines = [28, 52, 76, 100, 124, 148].map((y) => `<line x1="0" x2="320" y1="${y}" y2="${y}" style="stroke: var(--grid)" stroke-width="2"/>`).join('');
  const bars = [[16, 114, 64], [92, 90, 52], [152, 66, 52], [212, 42, 64], [284, 66, 36]]
    .map(([x, y, w]) => `<rect x="${x}" y="${y}" width="${w}" height="12" rx="6" style="fill: var(--target)"/>`).join('');
  const voice = '<path d="M14 121 C30 118 52 123 72 120 S86 99 96 97 S126 95 140 96 S150 75 158 73 S190 70 200 72 S212 52 220 49 S256 46 268 49 S280 70 290 72 S306 71 316 73" fill="none" style="stroke: var(--good)" stroke-width="5" stroke-linecap="round"/>';
  const slip = '<circle cx="144" cy="94" r="5" style="fill: var(--close)"/>';
  return svg(lines + bars + voice + slip, 'A singing line landing on target notes');
}

function artIcon(name, label) {
  const el = icon(name, { label });
  el.style.cssText = 'display:block;width:112px;height:112px;margin:24px 0 8px;color:var(--fg)';
  el.querySelector('svg').setAttribute('width', '112');
  el.querySelector('svg').setAttribute('height', '112');
  el.querySelector('svg').setAttribute('stroke-width', '1.2');
  return el;
}

const CARDS = [
  {
    title: 'A practice room in your pocket',
    text: 'Sing and watch every note you hit as you hit it. Find your range, test your tuning, and work through warm-ups and drills with a plan made for your voice.',
    art: artVoice,
  },
  {
    title: 'Put headphones on',
    text: 'With headphones, the guide piano stays out of the microphone, so the app hears only you. Wired headphones keep the timing tightest.',
    art: () => artIcon('headphones', 'Headphones'),
  },
  {
    title: 'Your voice stays on this phone',
    text: 'Nothing you sing is uploaded. There is no account and no subscription, and the code is open for anyone to read and change.',
    art: () => artIcon('lock', 'Padlock'),
  },
];

export function mount(el, params, ctx) {
  let step = 0;
  const opts = { naming: ctx.store.state.settings.naming, accidentals: ctx.store.state.settings.accidentals };

  const finish = (preset, next) => {
    ctx.store.update((s) => {
      s.onboarded = true;
      if (preset) s.profile = { ...RANGE_PRESETS[preset], source: 'preset', updated: new Date().toISOString() };
    });
    ctx.navigate(next, { replace: true });
  };

  const dots = () => h('div', { class: 'dots', 'aria-hidden': 'true' },
    CARDS.map((_, i) => h('span', { 'aria-current': i === step ? 'step' : undefined })));

  const presetButton = (preset, label, testid) => {
    const { low, high } = RANGE_PRESETS[preset];
    return h('button', { type: 'button', class: 'btn btn-secondary btn-block preset', testid, onClick: () => finish(preset, '/today') },
      h('span', null, label), h('small', null, `${noteName(low, opts)} to ${noteName(high, opts)}`));
  };

  const render = () => {
    el.replaceChildren();
    const wrap = h('section', { class: 'welcome' });
    if (step < CARDS.length) {
      const card = CARDS[step];
      wrap.append(
        h('div', { class: 'welcome-art' }, card.art()),
        h('h1', null, card.title),
        h('p', null, card.text),
        h('div', { class: 'welcome-foot' }, dots(), button('Next', () => { step++; render(); }, { block: true, testid: 'onboard-next' })),
      );
    } else {
      wrap.append(
        h('h1', { style: { marginTop: '24px' } }, 'How do you want to start?'),
        h('p', null, 'The range test takes about two minutes and sets every exercise to fit your voice. You can also start from a typical range and test later from Tools.'),
        h('div', { class: 'welcome-foot choice' },
          button('Find my range', () => finish(null, '/tools/range-test'), { block: true, testid: 'onboard-range-test', icon: 'range' }),
          presetButton('lower', 'Lower voice', 'onboard-lower'),
          presetButton('higher', 'Higher voice', 'onboard-higher')),
      );
    }
    el.append(wrap);
  };
  render();
}
