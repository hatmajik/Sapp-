// Piano: reference notes on a scrollable keyboard, with your range marked
// and, optionally, the note you are singing lit up.

import { h, listOf, toggle, toast } from './ui.js';
import { Keyboard } from './keyboard.js';
import { createListener } from './listen.js';
import { micMessage } from './mic-panel.js';
import { noteName } from './music.js';
import { liveClass, TOLERANCE } from './scoring.js';

export function mount(el, params, ctx) {
  const { store, engine } = ctx;
  const st = () => store.state.settings;
  const nameOf = (m) => noteName(m, { naming: st().naming, accidentals: st().accidentals });
  const profile = store.state.profile ?? { low: 45, high: 62 };
  const tol = TOLERANCE[st().tolerance];
  const voices = new Map();
  let hold = false;
  let allNames = true;
  let kb = null;
  const kbWrap = h('div', { class: 'piano-wrap' });

  const build = () => {
    kb = new Keyboard(kbWrap, {
      low: 36,
      high: 84,
      showNames: allNames,
      nameOf,
      range: profile,
      onActivate: () => engine.start().catch(() => {}),
      onPress: (m) => {
        engine.start().catch(() => {});
        if (voices.has(m)) voices.get(m).stop();
        voices.set(m, engine.playNote(m, { dur: hold ? 4 : 1.5 }));
      },
      onRelease: (m) => {
        if (hold) return;
        const v = voices.get(m);
        if (v) v.stop(engine.now() + 0.05);
        voices.delete(m);
      },
    });
    requestAnimationFrame(() => kb.scrollTo(Math.round((profile.low + profile.high) / 2)));
  };

  const listener = createListener(ctx, {
    keep: 2,
    onFrame: (f) => {
      if (!kb) return;
      if (f.voiced) kb.highlight(f.midi, liveClass((f.midi - Math.round(f.midi)) * 100, tol));
      else kb.highlight(null);
    },
  });

  const voiceToggle = toggle('Show my voice on the keys', false, async (on) => {
    if (!on) {
      listener.stop();
      kb.highlight(null);
      return;
    }
    try {
      await listener.start();
    } catch (e) {
      toast(micMessage(e), { duration: 7000 });
      voiceToggle.querySelector('input').checked = false;
    }
  }, { testid: 'piano-voice', hint: 'The key you are singing lights up.' });

  el.append(
    h('h1', { class: 'large-title' }, 'Piano'),
    h('p', { class: 'lede' }, `Tap a key to hear it. Your range, ${nameOf(profile.low)} to ${nameOf(profile.high)}, is marked along the bottom of the keys.`),
    kbWrap,
    h('h2', { class: 'section-title' }, 'Options'),
    listOf(
      toggle('Name every key', allNames, (on) => { allNames = on; build(); }, { testid: 'piano-names' }),
      toggle('Let notes ring', hold, (on) => { hold = on; }, { testid: 'piano-hold', hint: 'Notes keep sounding after you lift your finger.' }),
      voiceToggle,
    ),
  );
  build();

  ctx.onHide(() => {
    listener.stop();
    voiceToggle.querySelector('input').checked = false;
  });
  return () => {
    listener.stop();
    for (const v of voices.values()) v.stop();
  };
}
