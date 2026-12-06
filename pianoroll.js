// Canvas piano roll: target notes as bars, the singer's pitch as a coloured
// line, a keyboard strip on the left and a fixed "now" line. Time runs right
// to left past the now line. Used by drills, the monitor, sustain and
// recordings.

import { noteName, isBlackKey } from './music.js';

const VARS = ['bg-sunk', 'bg-raised', 'fg', 'muted', 'grid', 'black-row', 'target', 'listen', 'good', 'close', 'off', 'line-strong', 'font-ui'];
const KEY_WHITE = '#f4eedc';
const KEY_BLACK = '#1b2740';
const KEY_TEXT = '#56637b';

export function themeColors() {
  const cs = getComputedStyle(document.documentElement);
  const out = {};
  for (const v of VARS) out[v] = cs.getPropertyValue(`--${v}`).trim();
  return out;
}

export function roundRect(c, x, y, w, h, r) {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  c.beginPath();
  c.moveTo(x + rr, y);
  c.arcTo(x + w, y, x + w, y + h, rr);
  c.arcTo(x + w, y + h, x, y + h, rr);
  c.arcTo(x, y + h, x, y, rr);
  c.arcTo(x, y, x + w, y, rr);
  c.closePath();
}

export class PianoRoll {
  constructor(canvas, { pxPerSecond = 120, nowFraction = 0.35, keyWidth = 44, nameOf = (m) => noteName(m) } = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.pxPerSecond = pxPerSecond;
    this.nowFraction = nowFraction;
    this.keyWidth = keyWidth;
    this.nameOf = nameOf;
    this.center = 57;
    this.targetCenter = 57;
    this.span = 14;
    this.w = 0;
    this.h = 0;
    this.dpr = 1;
    this.theme = null;
    this.colors = null;
  }

  setView({ center, span } = {}) {
    if (center !== undefined) this.center = this.targetCenter = center;
    if (span !== undefined) this.span = span;
  }

  // Keep a sung note in view, moving the view gently when it nears the edge.
  follow(midi) {
    if (midi === null || midi === undefined) return;
    if (Math.abs(midi - this.targetCenter) > this.span / 2 - 2) this.targetCenter = midi;
  }

  resize() {
    const dpr = Math.min(3, globalThis.devicePixelRatio || 1);
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    if (w === this.w && h === this.h && dpr === this.dpr) return;
    this.w = w;
    this.h = h;
    this.dpr = dpr;
    this.canvas.width = Math.max(1, Math.round(w * dpr));
    this.canvas.height = Math.max(1, Math.round(h * dpr));
  }

  y(m) {
    return this.h / 2 - (m - this.center) * (this.h / this.span);
  }

  x(t, now) {
    return this.keyWidth + (this.w - this.keyWidth) * this.nowFraction + (t - now) * this.pxPerSecond;
  }

  colorFor(cls) {
    const C = this.colors;
    return cls === 'good' ? C.good : cls === 'close' ? C.close : cls === 'off' ? C.off : C.fg;
  }

  draw({ now = 0, frames = [], targets = [], listen = [], range = null, label = '', current = null } = {}) {
    this.resize();
    const theme = document.documentElement.dataset.theme;
    if (theme !== this.theme || !this.colors) {
      this.colors = themeColors();
      this.theme = theme;
    }
    this.center += (this.targetCenter - this.center) * 0.12;
    const c = this.ctx;
    const C = this.colors;
    const W = this.w;
    const H = this.h;
    const K = this.keyWidth;
    const rowH = H / this.span;
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    c.fillStyle = C['bg-sunk'];
    c.fillRect(0, 0, W, H);

    const lo = Math.floor(this.center - this.span / 2) - 1;
    const hi = Math.ceil(this.center + this.span / 2) + 1;

    // Rows: black-key lanes shaded, octave lines stronger.
    for (let m = lo; m <= hi; m++) {
      const top = this.y(m) - rowH / 2;
      if (isBlackKey(m)) {
        c.fillStyle = C['black-row'];
        c.fillRect(K, top, W - K, rowH);
      }
      c.fillStyle = C.grid;
      c.fillRect(K, top + rowH - (m % 12 === 0 ? 2 : 1), W - K, m % 12 === 0 ? 2 : 1);
    }

    if (range) {
      c.save();
      c.strokeStyle = C.muted;
      c.globalAlpha = 0.6;
      c.setLineDash([4, 6]);
      c.lineWidth = 1;
      for (const edge of [range.low - 0.5, range.high + 0.5]) {
        const y = Math.round(this.y(edge)) + 0.5;
        c.beginPath();
        c.moveTo(K, y);
        c.lineTo(W, y);
        c.stroke();
      }
      c.restore();
    }

    c.save();
    c.beginPath();
    c.rect(K, 0, W - K, H);
    c.clip();

    const barH = Math.max(6, rowH * 0.62);
    const bar = (tg, kind) => {
      let x0 = this.x(tg.t, now);
      const x1 = this.x(tg.t + tg.dur, now);
      if (x1 < K || x0 > W) return;
      const y0 = this.y(tg.midi);
      if (tg.toMidi !== undefined) {
        const y1 = this.y(tg.toMidi);
        c.lineCap = 'round';
        c.lineWidth = barH;
        c.globalAlpha = kind === 'listen' ? 1 : 0.9;
        c.strokeStyle = kind === 'listen' ? C.listen : tg.state === 'done' && tg.cls ? this.colorFor(tg.cls) : C.target;
        c.beginPath();
        c.moveTo(x0 + barH / 2, y0);
        c.lineTo(x1 - barH / 2, y1);
        c.stroke();
        if (tg.state === 'active' && tg.fill > 0) {
          const k = Math.min(1, tg.fill);
          c.strokeStyle = this.colorFor(tg.cls);
          c.beginPath();
          c.moveTo(x0 + barH / 2, y0);
          c.lineTo(x0 + barH / 2 + (x1 - x0 - barH) * k, y0 + (y1 - y0) * k);
          c.stroke();
        }
        c.globalAlpha = 1;
        return;
      }
      x0 = Math.max(x0, K - barH);
      const w = x1 - x0 - 2;
      roundRect(c, x0, y0 - barH / 2, w, barH, barH / 2);
      if (kind === 'listen') {
        c.strokeStyle = C.listen;
        c.lineWidth = 2;
        c.stroke();
        return;
      }
      if (tg.state === 'done' && tg.cls) {
        c.fillStyle = this.colorFor(tg.cls);
        c.globalAlpha = 0.85;
        c.fill();
        c.globalAlpha = 1;
        return;
      }
      c.fillStyle = C.target;
      c.globalAlpha = tg.state === 'active' ? 0.45 : 1;
      c.fill();
      c.globalAlpha = 1;
      if (tg.state === 'active' && tg.fill > 0) {
        c.save();
        c.clip();
        c.fillStyle = this.colorFor(tg.cls);
        c.fillRect(x0, y0 - barH / 2, w * Math.min(1, tg.fill), barH);
        c.restore();
      }
    };
    for (const tg of listen) bar(tg, 'listen');
    for (const tg of targets) bar(tg, 'target');

    // The voice line, coloured by how close it is.
    c.lineWidth = 3.5;
    c.lineCap = 'round';
    c.lineJoin = 'round';
    let prev = null;
    let head = null;
    for (const f of frames) {
      if (f.midi === null || f.midi === undefined) {
        prev = null;
        continue;
      }
      const x = this.x(f.t, now);
      const y = this.y(f.midi);
      if (prev && f.t - prev.t < 0.1 && x >= K - 10) {
        c.strokeStyle = this.colorFor(f.cls);
        c.beginPath();
        c.moveTo(prev.x, prev.y);
        c.lineTo(x, y);
        c.stroke();
      }
      prev = { x, y, t: f.t };
      head = { x, y, cls: f.cls, t: f.t };
    }
    if (head && now - head.t < 0.15) {
      c.fillStyle = this.colorFor(head.cls);
      c.beginPath();
      c.arc(head.x, head.y, 5.5, 0, Math.PI * 2);
      c.fill();
    }
    c.restore();

    // Now line.
    const nx = this.x(now, now);
    c.fillStyle = C['line-strong'];
    c.fillRect(nx - 1, 0, 2, H);

    // Keyboard strip.
    for (let m = lo; m <= hi; m++) {
      const top = this.y(m) - rowH / 2;
      const black = isBlackKey(m);
      c.fillStyle = current && Math.round(current.midi) === m ? this.colorFor(current.cls) : black ? KEY_BLACK : KEY_WHITE;
      c.fillRect(0, top, black ? K * 0.62 : K, rowH);
      if (black && !(current && Math.round(current.midi) === m)) {
        c.fillStyle = KEY_WHITE;
        c.fillRect(K * 0.62, top, K * 0.38, rowH);
      }
      c.fillStyle = 'rgba(21, 34, 56, 0.14)';
      c.fillRect(0, top + rowH - 1, K, 1);
      if (m % 12 === 0 && rowH >= 9) {
        c.fillStyle = KEY_TEXT;
        c.font = `700 ${Math.min(11, rowH * 0.8)}px ${C['font-ui'] || 'system-ui'}`;
        c.textAlign = 'right';
        c.textBaseline = 'middle';
        c.fillText(this.nameOf(m), K - 4, top + rowH / 2);
      }
    }
    c.fillStyle = C['line-strong'];
    c.fillRect(K - 1, 0, 1, H);

    if (label) {
      c.fillStyle = C.muted;
      c.font = `700 13px ${C['font-ui'] || 'system-ui'}`;
      c.textAlign = 'left';
      c.textBaseline = 'top';
      c.fillText(label, K + 10, 10);
    }
  }
}
