// Offline voice analysis: pitch track, held notes, vibrato, spectrogram and
// sustain metrics, for recordings and the sustain exercise.
// Pure module: no DOM access.

import { PitchTracker, fft } from './pitch.js';

// Keep the analysis window near 43 ms whatever the sample rate, so stored
// takes (often 22-24 kHz) are analysed like live input.
export function windowFor(sampleRate) {
  return sampleRate < 32000 ? 1024 : 2048;
}

export function trackPitch(samples, sampleRate, { a4 = 440, gateDb = -50 } = {}) {
  const frames = [];
  const windowSize = windowFor(sampleRate);
  const tracker = new PitchTracker({ sampleRate, a4, gateDb, windowSize, hopSize: windowSize / 2, onFrame: (f) => frames.push(f) });
  for (let i = 0; i < samples.length; i += 1024) {
    tracker.push(samples.subarray(i, Math.min(samples.length, i + 1024)), i);
  }
  return frames;
}

// Centred moving average over a time window, for irregularly spaced points.
function movingAverage(points, key, windowSec) {
  const out = new Float64Array(points.length);
  const half = windowSec / 2;
  let lo = 0;
  let hi = 0;
  let sum = 0;
  for (let i = 0; i < points.length; i++) {
    const t = points[i].t;
    while (hi < points.length && points[hi].t <= t + half) sum += points[hi++][key];
    while (points[lo].t < t - half) sum -= points[lo++][key];
    out[i] = sum / (hi - lo);
  }
  return out;
}

export function steadyNotes(frames, { minDur = 0.3, maxCents = 50 } = {}) {
  const out = [];
  let cur = null;
  const flush = () => {
    if (cur && cur.end - cur.start >= minDur) {
      const mean = cur.sum / cur.n;
      const midi = Math.round(mean);
      out.push({ midi, start: cur.start, end: cur.end, meanCents: (mean - midi) * 100 });
    }
    cur = null;
  };
  for (const f of frames) {
    if (f.voiced && f.midi !== null) {
      if (cur && f.t - cur.end <= 0.065 && Math.abs(f.midi - cur.sum / cur.n) * 100 <= maxCents) {
        cur.end = f.t;
        cur.sum += f.midi;
        cur.n++;
      } else {
        flush();
        cur = { start: f.t, end: f.t, sum: f.midi, n: 1 };
      }
    } else if (cur && f.t - cur.end > 0.065) {
      flush();
    }
  }
  flush();
  return out;
}

const VIBRATO_TREND_SEC = 0.5;

export function detectVibrato(points) {
  if (points.length < 20 || points.at(-1).t - points[0].t < 0.8) return null;
  const trend = movingAverage(points, 'midi', VIBRATO_TREND_SEC);
  const t0 = points[0].t + VIBRATO_TREND_SEC / 2;
  const t1 = points.at(-1).t - VIBRATO_TREND_SEC / 2;
  const resid = [];
  for (let i = 0; i < points.length; i++) {
    if (points[i].t >= t0 && points[i].t <= t1) resid.push({ t: points[i].t, r: points[i].midi - trend[i] });
  }
  if (resid.length < 10) return null;
  let sq = 0;
  for (const x of resid) sq += x.r * x.r;
  const extent = Math.sqrt(sq / resid.length) * Math.SQRT2 * 100;
  let crossings = 0;
  let prevSign = 0;
  for (let i = 1; i < resid.length - 1; i++) {
    const smooth = (resid[i - 1].r + resid[i].r + resid[i + 1].r) / 3;
    const sign = Math.sign(smooth);
    if (sign && prevSign && sign !== prevSign) crossings++;
    if (sign) prevSign = sign;
  }
  const span = resid.at(-1).t - resid[0].t;
  const rate = span > 0 ? crossings / 2 / span : 0;
  if (!(rate >= 3.5 && rate <= 9 && extent >= 10)) return null;
  // Undo the known shrinkage of the vibrato: the detector averages over a
  // ~43 ms window and the trend line leaks part of the wobble.
  const sinc = (x) => Math.sin(x) / x;
  const kept = Math.abs(sinc(Math.PI * rate * 0.0427)) * (1 - sinc(Math.PI * rate * VIBRATO_TREND_SEC));
  return { rate, extent: extent / kept };
}

export function analyseTake(samples, sampleRate, opts = {}) {
  const frames = trackPitch(samples, sampleRate, opts);
  const hop = windowFor(sampleRate) / 2 / sampleRate;
  const voiced = frames.filter((f) => f.voiced);
  const notes = steadyNotes(frames);
  const counts = new Map();
  for (const f of voiced) {
    const m = Math.round(f.midi);
    counts.set(m, (counts.get(m) ?? 0) + 1);
  }
  const mostSung = [...counts.entries()]
    .map(([midi, n]) => ({ midi, seconds: n * hop }))
    .sort((a, b) => b.seconds - a.seconds)
    .slice(0, 5);
  let weighted = 0;
  let weight = 0;
  for (const n of notes) {
    const d = n.end - n.start;
    weighted += d * Math.abs(n.meanCents);
    weight += d;
  }
  const vib = [];
  // Wide vibrato swings past the 50-cent steady-note band, so group wider here.
  for (const n of steadyNotes(frames, { minDur: 1, maxCents: 100 })) {
    const pts = voiced.filter((f) => f.t >= n.start && f.t <= n.end).map((f) => ({ t: f.t, midi: f.midi }));
    const v = detectVibrato(pts);
    if (v) vib.push(v);
  }
  return {
    frames,
    duration: samples.length / sampleRate,
    voicedSeconds: voiced.length * hop,
    lowest: notes.length ? Math.min(...notes.map((n) => n.midi)) : null,
    highest: notes.length ? Math.max(...notes.map((n) => n.midi)) : null,
    mostSung,
    intonationCents: weight ? weighted / weight : null,
    vibrato: vib.length
      ? { rate: vib.reduce((a, v) => a + v.rate, 0) / vib.length, extent: vib.reduce((a, v) => a + v.extent, 0) / vib.length }
      : null,
  };
}

export function spectrogram(samples, sampleRate, { fftSize = 2048, hop = 512, minFreq = 50, maxFreq = 4000, bins = 160 } = {}) {
  const cols = samples.length >= fftSize ? Math.floor((samples.length - fftSize) / hop) + 1 : 0;
  const ratio = (maxFreq / minFreq) ** (1 / (bins - 1));
  const binFreqs = new Float32Array(bins).map((_, k) => minFreq * ratio ** k);
  const df = sampleRate / fftSize;
  const sqrtR = Math.sqrt(ratio);
  const ranges = Array.from(binFreqs, (f) => [Math.ceil(f / sqrtR / df), Math.floor((f * sqrtR) / df), f / df]);
  const hann = new Float64Array(fftSize).map((_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (fftSize - 1)));
  const re = new Float64Array(fftSize);
  const im = new Float64Array(fftSize);
  const mag = new Float64Array(fftSize / 2 + 1);
  const data = new Float32Array(cols * bins);
  const scale = 4 / fftSize;
  for (let c = 0; c < cols; c++) {
    const off = c * hop;
    for (let i = 0; i < fftSize; i++) {
      re[i] = samples[off + i] * hann[i];
      im[i] = 0;
    }
    fft(re, im);
    for (let i = 0; i <= fftSize / 2; i++) mag[i] = Math.hypot(re[i], im[i]) * scale;
    for (let k = 0; k < bins; k++) {
      const [lo, hi, pos] = ranges[k];
      let m;
      if (hi >= lo) {
        m = 0;
        for (let i = lo; i <= hi && i < mag.length; i++) if (mag[i] > m) m = mag[i];
      } else {
        const i = Math.min(mag.length - 2, Math.floor(pos));
        const frac = pos - i;
        m = mag[i] * (1 - frac) + mag[i + 1] * frac;
      }
      data[c * bins + k] = Math.max(-120, 20 * Math.log10(m + 1e-9));
    }
  }
  return { cols, bins, data, binFreqs, hopSeconds: hop / sampleRate };
}

export function sustainMetrics(frames, targetMidi, { tol = 35, goal = 10, maxGap = 0.15 } = {}) {
  const hop = frames.length > 1 ? frames[1].t - frames[0].t : 1024 / 48000;
  let longest = 0;
  let runStart = null;
  let lastGood = null;
  let inTuneN = 0;
  const pts = [];
  for (const f of frames) {
    if (!f.voiced || f.midi === null) continue;
    const cents = (f.midi - targetMidi) * 100;
    pts.push({ t: f.t, midi: f.midi, cents });
    if (Math.abs(cents) > tol) continue;
    inTuneN++;
    if (runStart === null || f.t - lastGood > maxGap) runStart = f.t;
    lastGood = f.t;
    longest = Math.max(longest, lastGood - runStart + hop);
  }
  let driftCents = 0;
  if (pts.length > 2) {
    const smooth = movingAverage(pts, 'cents', VIBRATO_TREND_SEC);
    const mean = smooth.reduce((a, b) => a + b, 0) / smooth.length;
    driftCents = Math.sqrt(smooth.reduce((a, b) => a + (b - mean) ** 2, 0) / smooth.length);
  }
  const score = Math.round(100 * (0.7 * Math.min(1, longest / goal) + 0.3 * Math.max(0, 1 - driftCents / 50)));
  return {
    longestHold: longest,
    inTune: pts.length ? inTuneN / pts.length : 0,
    driftCents,
    vibrato: detectVibrato(pts),
    score: pts.length ? score : 0,
  };
}
