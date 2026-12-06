// Touchable piano keyboard built from real buttons (so VoiceOver can read
// every key). Scrolls sideways; highlights the note you are singing.

import { h } from './ui.js';
import { noteName, isBlackKey } from './music.js';

export class Keyboard {
  constructor(container, {
    low = 36, high = 84, onPress = () => {}, onRelease = () => {}, onActivate = () => {}, showNames = true, nameOf = (m) => noteName(m), range = null,
  } = {}) {
    this.container = container;
    this.keys = new Map();
    this.lit = null;
    container.classList.add('keyboard');
    this.inner = h('div', { class: 'kb-inner' });
    container.replaceChildren(this.inner);
    let whites = 0;
    for (let m = low; m <= high; m++) {
      const black = isBlackKey(m);
      const key = h('button', {
        type: 'button',
        class: `kb-key ${black ? 'kb-black' : 'kb-white'}`,
        'aria-label': nameOf(m),
        dataset: { midi: String(m) },
      }, !black && (showNames || m % 12 === 0) ? h('span', { class: 'kb-name', 'aria-hidden': 'true' }, nameOf(m)) : null);
      key.style.left = black ? `calc(${whites} * var(--kb-white) - var(--kb-black) / 2)` : `calc(${whites} * var(--kb-white))`;
      if (!black) whites++;
      let down = false;
      const release = () => {
        if (!down) return;
        down = false;
        key.classList.remove('down');
        onRelease(m);
      };
      key.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        down = true;
        key.classList.add('down');
        onPress(m);
      });
      // On iPhone a finger press doesn't count as a user gesture for audio;
      // lifting it does, so screens unlock sound here.
      key.addEventListener('pointerup', () => {
        onActivate(m);
        release();
      });
      key.addEventListener('pointercancel', release);
      key.addEventListener('pointerleave', release);
      key.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onPress(m);
          setTimeout(() => onRelease(m), 300);
        }
      });
      this.keys.set(m, key);
      this.inner.append(key);
    }
    this.inner.style.width = `calc(${whites} * var(--kb-white))`;
    this.setRange(range);
  }

  highlight(midi, cls = 'good') {
    if (this.lit) this.lit.removeAttribute('data-cls');
    this.lit = null;
    if (midi === null || midi === undefined) return;
    const key = this.keys.get(Math.round(midi));
    if (!key) return;
    key.dataset.cls = cls;
    this.lit = key;
  }

  setRange(range) {
    for (const [m, key] of this.keys) key.classList.toggle('in-range', !!range && m >= range.low && m <= range.high);
  }

  scrollTo(midi) {
    const key = this.keys.get(Math.round(midi));
    if (key) this.container.scrollLeft = key.offsetLeft - this.container.clientWidth / 2 + key.offsetWidth / 2;
  }
}
