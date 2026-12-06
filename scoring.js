// Scoring sung pitch against target notes, timing, stars and held-note
// detection for the range test.
// Pure module: no DOM access.

export const TOLERANCE = { relaxed: 50, standard: 35, strict: 20 };

export function centsOff(sungMidi, targetMidi, octaveFold = false) {
  const c = (sungMidi - targetMidi) * 100;
  if (!octaveFold) return c;
  return ((((c + 600) % 1200) + 1200) % 1200) - 600;
}

export function frameScore(cents, tol) {
  if (cents === null || cents === undefined) return 0;
  const a = Math.abs(cents);
  if (a <= tol) return 1;
  if (a <= 2 * tol) return 1 - (a - tol) / tol;
  return 0;
}

export function targetMidiAt(target, tRel) {
  if (target.toMidi === undefined) return target.midi;
  const k = Math.min(1, Math.max(0, tRel / target.dur));
  return target.midi + (target.toMidi - target.midi) * k;
}

// First index whose (t - latency) >= time, in frames sorted by t.
function lowerBound(frames, time, latency) {
  let lo = 0;
  let hi = frames.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (frames[mid].t - latency < time) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

export function scoreTarget(target, frames, { tol, octaveFold = false, latency = 0, strict = false }) {
  const { t, dur } = target;
  const grace = Math.min(0.12, 0.25 * dur);
  const end = t + dur;
  const centsAt = (f) => (f.voiced && f.midi !== null
    ? centsOff(f.midi, targetMidiAt(target, f.t - latency - t), octaveFold)
    : null);

  let total = 0;
  let score = 0;
  let inTune = 0;
  let voiced = 0;
  let centsSum = 0;
  for (let i = lowerBound(frames, t + grace, latency); i < frames.length && frames[i].t - latency < end; i++) {
    const c = centsAt(frames[i]);
    total++;
    if (c === null) continue;
    voiced++;
    centsSum += c;
    const ok = Math.abs(c) <= tol;
    if (ok) inTune++;
    score += strict ? (ok ? 1 : 0) : frameScore(c, tol);
  }

  // Onset: first of two consecutive frames within the "close" band.
  let onsetError = null;
  let prevClose = false;
  for (let i = lowerBound(frames, t - 0.15, latency); i < frames.length && frames[i].t - latency < end; i++) {
    const c = centsAt(frames[i]);
    const isClose = c !== null && Math.abs(c) <= 2 * tol;
    if (isClose && prevClose) {
      onsetError = frames[i - 1].t - latency - t;
      break;
    }
    prevClose = isClose;
  }

  return {
    midi: target.midi,
    score: total ? score / total : 0,
    inTune: total ? inTune / total : 0,
    meanCents: voiced ? centsSum / voiced : null,
    onsetError,
    voiced: total ? voiced / total : 0,
  };
}

export function timingScore(onsetError) {
  if (onsetError === null || onsetError === undefined) return 0;
  const e = Math.abs(onsetError);
  if (e <= 0.08) return 1;
  return Math.max(0, 1 - (e - 0.08) / 0.32);
}

export function summarizeSegment(results, targets) {
  let w = 0;
  let score = 0;
  let timing = 0;
  results.forEach((r, i) => {
    const d = targets[i].dur;
    w += d;
    score += d * r.score;
    timing += d * timingScore(r.onsetError);
  });
  return { score: w ? score / w : 0, timing: w ? timing / w : 0 };
}

export function stars(score100) {
  if (score100 >= 85) return 3;
  if (score100 >= 70) return 2;
  if (score100 >= 50) return 1;
  return 0;
}

export function summarizeRun(segments) {
  const n = segments.length;
  const score = n ? Math.round((100 * segments.reduce((a, s) => a + s.score, 0)) / n) : 0;
  const timing = n ? Math.round((100 * segments.reduce((a, s) => a + s.timing, 0)) / n) : 0;
  const notes = segments.flatMap((s) => s.notes ?? []);
  const byMidi = new Map();
  for (const note of notes) {
    if (note.meanCents === null || note.meanCents === undefined) continue;
    const m = Math.round(note.midi);
    const e = byMidi.get(m) ?? { midi: m, sum: 0, count: 0 };
    e.sum += note.meanCents;
    e.count++;
    byMidi.set(m, e);
  }
  const flatSharp = [...byMidi.values()]
    .map((e) => ({ midi: e.midi, meanCents: e.sum / e.count, count: e.count }))
    .sort((a, b) => a.midi - b.midi);
  return { score, timing, stars: stars(score), notes, flatSharp };
}

export function liveClass(cents, tol) {
  if (cents === null || cents === undefined) return 'none';
  const a = Math.abs(cents);
  if (a <= tol) return 'good';
  if (a <= 2 * tol) return 'close';
  return 'off';
}

// Reports a note once it has been held steadily for minHold seconds.
// Brief blips and dropouts (up to maxGap) don't break a held note.
export class HeldNoteDetector {
  constructor({ minHold = 0.5, maxGap = 0.1, minClarity = 0.8, maxCents = 50 } = {}) {
    Object.assign(this, { minHold, maxGap, minClarity, maxCents });
    this.cur = null;
  }

  reset() {
    this.cur = null;
  }

  _start(f) {
    this.cur = { start: f.t, lastT: f.t, sum: f.midi, n: 1 };
  }

  push(f) {
    const ok = f.voiced && f.midi !== null && f.clarity >= this.minClarity;
    if (this.cur) {
      const ref = this.cur.sum / this.cur.n;
      if (ok && Math.abs(f.midi - ref) * 100 <= this.maxCents) {
        this.cur.lastT = f.t;
        this.cur.sum += f.midi;
        this.cur.n++;
      } else if (f.t - this.cur.lastT > this.maxGap) {
        if (ok) this._start(f);
        else this.cur = null;
      }
    } else if (ok) {
      this._start(f);
    }
    if (!this.cur) return null;
    const duration = this.cur.lastT - this.cur.start;
    return duration >= this.minHold ? { midi: Math.round(this.cur.sum / this.cur.n), duration } : null;
  }
}
