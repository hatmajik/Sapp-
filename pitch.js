// Pitch detection for the singing voice.
// PitchDetector: McLeod Pitch Method (normalised square difference function)
// with FFT-based autocorrelation. PitchTracker: feeds the detector from a
// stream of audio chunks, stamps every reading with audio-clock time and
// cleans up blips and octave jumps.
// Pure module: no DOM access.

import { freqToMidi, midiToFreq } from './music.js';

const twiddleCache = new Map();

function twiddles(n) {
  let t = twiddleCache.get(n);
  if (!t) {
    const cos = new Float64Array(n / 2);
    const sin = new Float64Array(n / 2);
    for (let i = 0; i < n / 2; i++) {
      cos[i] = Math.cos((2 * Math.PI * i) / n);
      sin[i] = -Math.sin((2 * Math.PI * i) / n);
    }
    t = { cos, sin };
    twiddleCache.set(n, t);
  }
  return t;
}

// In-place iterative radix-2 forward FFT (e^{-i...} convention).
export function fft(re, im) {
  const n = re.length;
  if (n < 2 || (n & (n - 1)) !== 0) throw new Error('FFT size must be a power of two');
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      let tmp = re[i]; re[i] = re[j]; re[j] = tmp;
      tmp = im[i]; im[i] = im[j]; im[j] = tmp;
    }
  }
  const { cos, sin } = twiddles(n);
  for (let size = 2; size <= n; size <<= 1) {
    const half = size >> 1;
    const step = n / size;
    for (let start = 0; start < n; start += size) {
      for (let k = 0; k < half; k++) {
        const wr = cos[k * step];
        const wi = sin[k * step];
        const a = start + k;
        const b = a + half;
        const tr = re[b] * wr - im[b] * wi;
        const ti = re[b] * wi + im[b] * wr;
        re[b] = re[a] - tr;
        im[b] = im[a] - ti;
        re[a] += tr;
        im[a] += ti;
      }
    }
  }
}

export class PitchDetector {
  constructor(sampleRate, { windowSize = 2048, minFreq = 55, maxFreq = 1400, k = 0.9 } = {}) {
    this.sampleRate = sampleRate;
    this.windowSize = windowSize;
    this.minFreq = minFreq;
    this.maxFreq = maxFreq;
    this.k = k;
    this.fftSize = windowSize * 2;
    this.x = new Float64Array(windowSize);
    this.re = new Float64Array(this.fftSize);
    this.im = new Float64Array(this.fftSize);
    this.nsdf = new Float64Array(windowSize);
    this.maxima = new Int32Array(windowSize);
    this.tauMin = Math.max(2, Math.floor(sampleRate / maxFreq));
    this.tauMax = Math.min(windowSize - 2, Math.ceil(sampleRate / minFreq));
  }

  detect(input) {
    const W = this.windowSize;
    const N = this.fftSize;
    const { x, re, im, nsdf } = this;
    let mean = 0;
    for (let i = 0; i < W; i++) mean += input[i];
    mean /= W;
    let energy = 0;
    for (let i = 0; i < W; i++) {
      const v = input[i] - mean;
      x[i] = v;
      energy += v * v;
    }
    const rms = Math.sqrt(energy / W);
    if (energy < 1e-10) return { freq: 0, clarity: 0, rms };

    // Autocorrelation r(tau) via the power spectrum of the zero-padded window.
    re.fill(0);
    im.fill(0);
    for (let i = 0; i < W; i++) re[i] = x[i];
    fft(re, im);
    for (let i = 0; i < N; i++) {
      re[i] = re[i] * re[i] + im[i] * im[i];
      im[i] = 0;
    }
    fft(re, im); // power spectrum is real and even, so a forward FFT acts as the inverse (times N)

    const tauMax = this.tauMax;
    let m = 2 * energy;
    nsdf[0] = 1;
    for (let tau = 1; tau <= tauMax + 1; tau++) {
      m -= x[tau - 1] * x[tau - 1] + x[W - tau] * x[W - tau];
      nsdf[tau] = m > 1e-12 ? (2 * re[tau]) / N / m : 0;
    }

    // Key maxima: the highest point of each positive lobe after the first zero crossing.
    let tau = 1;
    while (tau < tauMax && nsdf[tau] > 0) tau++;
    let count = 0;
    let best = 0;
    while (tau < tauMax) {
      while (tau < tauMax && nsdf[tau] <= 0) tau++;
      let peakIdx = -1;
      let peakVal = -Infinity;
      while (tau < tauMax && nsdf[tau] > 0) {
        if (tau >= this.tauMin && nsdf[tau] > peakVal) {
          peakVal = nsdf[tau];
          peakIdx = tau;
        }
        tau++;
      }
      if (peakIdx > 0) {
        this.maxima[count++] = peakIdx;
        if (peakVal > best) best = peakVal;
      }
    }
    if (!count) return { freq: 0, clarity: 0, rms };

    const threshold = this.k * best;
    let chosen = this.maxima[0];
    for (let i = 0; i < count; i++) {
      if (nsdf[this.maxima[i]] >= threshold) {
        chosen = this.maxima[i];
        break;
      }
    }
    const a = nsdf[chosen - 1];
    const b = nsdf[chosen];
    const c = nsdf[chosen + 1];
    const denom = a - 2 * b + c;
    let shift = 0;
    let peak = b;
    if (denom < 0) {
      shift = (0.5 * (a - c)) / denom;
      peak = b - 0.25 * (a - c) * shift;
    }
    const freq = this.sampleRate / (chosen + shift);
    if (freq < this.minFreq || freq > this.maxFreq) return { freq: 0, clarity: Math.min(1, peak), rms };
    return { freq, clarity: Math.min(1, peak), rms };
  }
}

const median3 = (a, b, c) => Math.max(Math.min(a, b), Math.min(Math.max(a, b), c));

export class PitchTracker {
  constructor({
    sampleRate, windowSize = 2048, hopSize = 1024, a4 = 440, gateDb = -50, minClarity = 0.8,
    onFrame = () => {},
  }) {
    this.sampleRate = sampleRate;
    this.W = windowSize;
    this.hop = hopSize;
    this.a4 = a4;
    this.gateDb = gateDb;
    this.minClarity = minClarity;
    this.onFrame = onFrame;
    this.detector = new PitchDetector(sampleRate, { windowSize });
    this.win = new Float32Array(windowSize);
    this.frameSeconds = hopSize / sampleRate;
    this.reset();
  }

  setOptions({ a4, gateDb, minClarity } = {}) {
    if (a4 !== undefined) this.a4 = a4;
    if (gateDb !== undefined) this.gateDb = gateDb;
    if (minClarity !== undefined) this.minClarity = minClarity;
  }

  reset() {
    this.next = null;
    this._restart();
  }

  _restart() {
    this.filled = 0;
    this.sinceHop = 0;
    this.primed = false;
    this.hist = [];
    this.last = null;
    this.pending = null;
    this.gap = 0;
  }

  _append(src, from, n) {
    const W = this.W;
    if (this.filled + n <= W) {
      this.win.set(src.subarray(from, from + n), this.filled);
      this.filled += n;
    } else {
      const keep = W - n;
      this.win.copyWithin(0, this.filled - keep, this.filled);
      this.win.set(src.subarray(from, from + n), keep);
      this.filled = W;
    }
  }

  push(chunk, startFrame) {
    if (this.next !== null && startFrame !== this.next) this._restart();
    this.next = startFrame + chunk.length;
    let i = 0;
    while (i < chunk.length) {
      const want = this.filled < this.W ? this.W - this.filled : this.hop - this.sinceHop;
      const n = Math.min(want, chunk.length - i);
      this._append(chunk, i, n);
      i += n;
      if (this.filled < this.W) continue;
      if (this.primed) this.sinceHop += n;
      if (!this.primed || this.sinceHop >= this.hop) {
        this.primed = true;
        this.sinceHop = 0;
        this._analyse(startFrame + i - this.W);
      }
    }
  }

  _analyse(firstIndex) {
    const res = this.detector.detect(this.win);
    const db = res.rms > 0 ? 20 * Math.log10(res.rms) : -Infinity;
    const raw = db >= this.gateDb && res.clarity >= this.minClarity && res.freq > 0
      ? freqToMidi(res.freq, this.a4)
      : null;
    const midi = this._clean(raw);
    this.onFrame({
      t: (firstIndex + this.W / 2) / this.sampleRate,
      freq: midi === null ? 0 : midiToFreq(midi, this.a4),
      midi,
      clarity: res.clarity,
      db,
      voiced: midi !== null,
    });
  }

  // Removes one-frame blips (median of 3) and holds back octave-sized jumps
  // until the next frame confirms them.
  _clean(r) {
    if (r === null) {
      this.gap++;
      if (this.gap > 2) {
        this.hist = [];
        this.last = null;
        this.pending = null;
      }
      return null;
    }
    this.gap = 0;
    let out = r;
    if (this.last !== null && Math.abs(r - this.last) > 6) {
      if (this.pending !== null && Math.abs(r - this.pending) < 1) {
        this.pending = null;
        this.hist = [];
      } else {
        this.pending = r;
        return null;
      }
    } else {
      this.pending = null;
      if (this.hist.length === 2) {
        const med = median3(this.hist[0], this.hist[1], r);
        if (Math.abs(r - med) > 1) out = med;
      }
    }
    this.hist.push(r);
    if (this.hist.length > 2) this.hist.shift();
    this.last = out;
    return out;
  }
}
