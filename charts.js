// Small canvas charts for the Progress screen: a line chart with an
// optional band (used for range over time) and a bar chart.

import { themeColors } from './pianoroll.js';

function setup(canvas) {
  const dpr = Math.min(3, globalThis.devicePixelRatio || 1);
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  canvas.width = Math.max(1, Math.round(w * dpr));
  canvas.height = Math.max(1, Math.round(h * dpr));
  const c = canvas.getContext('2d');
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  c.clearRect(0, 0, w, h);
  return { c, w, h, C: themeColors() };
}

const font = (C, size, weight = 600) => `${weight} ${size}px ${C['font-ui'] || 'system-ui'}`;

function emptyNote(c, C, w, h, text) {
  c.fillStyle = C.muted;
  c.font = font(C, 14);
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(text, w / 2, h / 2);
}

export function lineChart(canvas, { series = [], band = [], yMin, yMax, formatY = String, formatX = String, empty = 'No data yet' } = {}) {
  const { c, w, h, C } = setup(canvas);
  const ys = [...series.flatMap((s) => s.points.map((p) => p.y)), ...band.flatMap((b) => [b.low, b.high])];
  const xs = [...series.flatMap((s) => s.points.map((p) => +p.x)), ...band.map((b) => +b.x)];
  if (!ys.length) {
    emptyNote(c, C, w, h, empty);
    return;
  }
  let x0 = Math.min(...xs);
  let x1 = Math.max(...xs);
  if (x0 === x1) { x0 -= 1; x1 += 1; }
  let y0 = yMin ?? Math.min(...ys);
  let y1 = yMax ?? Math.max(...ys);
  if (y0 === y1) { y0 -= 1; y1 += 1; }
  const L = 44;
  const R = 14;
  const T = 12;
  const B = 24;
  const X = (x) => L + ((+x - x0) / (x1 - x0)) * (w - L - R);
  const Y = (y) => T + (1 - (y - y0) / (y1 - y0)) * (h - T - B);

  c.font = font(C, 11);
  c.textBaseline = 'middle';
  for (let i = 0; i <= 3; i++) {
    const v = y0 + ((y1 - y0) * i) / 3;
    const y = Math.round(Y(v)) + 0.5;
    c.fillStyle = C.grid;
    c.fillRect(L, y, w - L - R, 1);
    c.fillStyle = C.muted;
    c.textAlign = 'right';
    c.fillText(formatY(Math.round(v)), L - 8, y);
  }

  if (band.length) {
    c.beginPath();
    band.forEach((b, i) => (i ? c.lineTo(X(b.x), Y(b.high)) : c.moveTo(X(b.x), Y(b.high))));
    [...band].reverse().forEach((b) => c.lineTo(X(b.x), Y(b.low)));
    c.closePath();
    c.fillStyle = C.fg;
    c.globalAlpha = 0.16;
    c.fill();
    c.globalAlpha = 0.7;
    c.strokeStyle = C.fg;
    c.lineWidth = 2;
    for (const key of ['high', 'low']) {
      c.beginPath();
      band.forEach((b, i) => (i ? c.lineTo(X(b.x), Y(b[key])) : c.moveTo(X(b.x), Y(b[key]))));
      c.stroke();
    }
    c.globalAlpha = 1;
  }

  for (const s of series) {
    c.strokeStyle = s.color ?? C.fg;
    c.fillStyle = s.color ?? C.fg;
    c.lineWidth = 2.5;
    c.lineJoin = 'round';
    c.beginPath();
    s.points.forEach((p, i) => (i ? c.lineTo(X(p.x), Y(p.y)) : c.moveTo(X(p.x), Y(p.y))));
    c.stroke();
    for (const p of s.points) {
      c.beginPath();
      c.arc(X(p.x), Y(p.y), 3.5, 0, Math.PI * 2);
      c.fill();
    }
  }

  c.fillStyle = C.muted;
  c.textBaseline = 'alphabetic';
  c.textAlign = 'left';
  c.fillText(formatX(x0), L, h - 6);
  c.textAlign = 'right';
  c.fillText(formatX(x1), w - R, h - 6);
}

export function barChart(canvas, { bars = [], goal = null, formatY = String, empty = 'No practice yet' } = {}) {
  const { c, w, h, C } = setup(canvas);
  if (!bars.length || bars.every((b) => !b.value) && !goal) {
    emptyNote(c, C, w, h, empty);
    if (!bars.length) return;
  }
  const L = 44;
  const R = 14;
  const T = 12;
  const B = 24;
  const max = Math.max(goal ?? 0, ...bars.map((b) => b.value), 1);
  const Y = (v) => T + (1 - v / max) * (h - T - B);
  const slot = (w - L - R) / bars.length;
  c.font = font(C, 11);
  c.textBaseline = 'middle';
  c.textAlign = 'right';
  c.fillStyle = C.muted;
  c.fillText(formatY(Math.round(max)), L - 8, Y(max));
  c.fillText(formatY(0), L - 8, Y(0));
  c.fillStyle = C.grid;
  c.fillRect(L, Math.round(Y(0)) + 0.5, w - L - R, 1);
  bars.forEach((b, i) => {
    if (!b.value) return;
    const x = L + i * slot + slot * 0.15;
    const top = Y(b.value);
    c.fillStyle = C.fg;
    c.globalAlpha = goal && b.value >= goal ? 0.95 : 0.55;
    c.fillRect(x, top, slot * 0.7, Y(0) - top);
  });
  c.globalAlpha = 1;
  if (goal) {
    const y = Math.round(Y(goal)) + 0.5;
    c.strokeStyle = C.muted;
    c.setLineDash([4, 5]);
    c.beginPath();
    c.moveTo(L, y);
    c.lineTo(w - R, y);
    c.stroke();
    c.setLineDash([]);
  }
  c.fillStyle = C.muted;
  c.textBaseline = 'alphabetic';
  c.textAlign = 'left';
  c.fillText(bars[0].label, L, h - 6);
  c.textAlign = 'right';
  c.fillText(bars.at(-1).label, w - R, h - 6);
}
