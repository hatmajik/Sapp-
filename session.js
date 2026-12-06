// Runs a drill: schedules each segment's sounds on the audio clock, scores
// every target note from the pitch frames as it finishes, asks the run for
// the next segment (so ear-training drills can adapt) and reports results.

import { Scheduler } from './audio.js';
import { scoreTarget, summarizeSegment, summarizeRun, liveClass, centsOff, targetMidiAt } from './scoring.js';

const classOf = (score) => (score >= 0.8 ? 'good' : score >= 0.45 ? 'close' : 'off');

export class DrillSession extends EventTarget {
  constructor({ engine, run, listener, tol = 35, octaveFold = false, strict = false }) {
    super();
    this.engine = engine;
    this.run = run;
    this.listener = listener;
    this.tol = tol;
    this.octaveFold = octaveFold;
    this.strict = strict;
    this.state = 'idle';
    this.result = null;
    this.segments = []; // {seg, start, results: [], scored: 0, requested: false, summary}
    this.scheduler = new Scheduler(engine);
    this.timer = null;
    this.startedAt = 0;
    this.latency = 0;
    this._onState = () => {
      if (this.state === 'running' && engine.state !== 'running') this.stop('interrupted');
    };
  }

  start() {
    if (this.state !== 'idle') return;
    const first = this.run.next();
    if (!first) return;
    this.state = 'running';
    this.latency = this.engine.latency();
    this.startedAt = this.engine.now();
    this._schedule(first, this.engine.now() + 0.4);
    this.engine.addEventListener('statechange', this._onState);
    this.timer = setInterval(() => this._tick(), 30);
    if (globalThis.window && window.ovt) window.ovt.session = this;
  }

  _schedule(seg, at) {
    this.segments.push({ seg, start: at, results: [], scored: 0, requested: false, summary: null });
    this.scheduler.add(seg.sounds, at);
  }

  // Absolute target times for a segment.
  _abs(entry, t) {
    return { ...t, t: entry.start + t.t };
  }

  _tick() {
    if (this.state !== 'running') return;
    const now = this.engine.now();
    const frames = this.listener.frames;
    for (const entry of this.segments) {
      const { seg } = entry;
      while (entry.scored < seg.targets.length) {
        const target = this._abs(entry, seg.targets[entry.scored]);
        if (target.t + target.dur + this.latency + 0.05 > now) break;
        entry.results.push(scoreTarget(target, frames, {
          tol: this.tol, octaveFold: this.octaveFold, latency: this.latency, strict: this.strict,
        }));
        entry.scored++;
      }
      if (entry.scored === seg.targets.length && !entry.requested) {
        entry.requested = true;
        entry.summary = summarizeSegment(entry.results, seg.targets);
        this.dispatchEvent(new CustomEvent('segment', { detail: { index: seg.index, ...entry.summary } }));
        const next = this.run.next({ score: entry.summary.score });
        if (next) this._schedule(next, Math.max(entry.start + seg.duration, now + 0.1));
        else entry.last = true;
      }
    }
    const last = this.segments.at(-1);
    if (last.last && now >= last.start + last.seg.duration) this._finish();
  }

  _finish() {
    this.state = 'finished';
    this._teardown();
    this.result = {
      ...summarizeRun(this.segments.map((e) => ({ ...e.summary, notes: e.results }))),
      seconds: this.engine.now() - this.startedAt,
      segments: this.segments.map((e) => e.summary.score),
    };
    this.dispatchEvent(new CustomEvent('finished', { detail: this.result }));
  }

  stop(reason = 'stopped') {
    if (this.state !== 'running') return;
    this.state = 'stopped';
    this.stopReason = reason;
    this._teardown();
    this.dispatchEvent(new CustomEvent('stopped', { detail: { reason, seconds: this.engine.now() - this.startedAt } }));
  }

  _teardown() {
    clearInterval(this.timer);
    this.timer = null;
    this.scheduler.clear();
    this.engine.stopAll();
    this.engine.removeEventListener('statechange', this._onState);
    if (globalThis.window && window.ovt) {
      if (window.ovt.session === this) window.ovt.session = null;
      window.ovt.lastSession = this;
    }
  }

  // The target the singer should be on at absolute audio time t, or null.
  targetAt(t) {
    for (const entry of this.segments) {
      if (t < entry.start || t > entry.start + entry.seg.duration) continue;
      for (const raw of entry.seg.targets) {
        const target = this._abs(entry, raw);
        if (t >= target.t && t < target.t + target.dur) return targetMidiAt(target, t - target.t);
      }
    }
    return null;
  }

  current() {
    const now = this.engine.now();
    return this.segments.findLast((e) => e.start <= now + 0.05) ?? this.segments[0];
  }

  // Everything the player screen needs to draw one frame.
  snapshot() {
    const now = this.engine.now();
    const L = this.latency;
    const frames = [];
    const targets = [];
    const listen = [];
    const visible = this.segments.filter((e) => e.start + e.seg.duration > now - 6 && e.start < now + 8);
    const all = [];
    for (const entry of visible) {
      entry.seg.targets.forEach((raw, i) => {
        const t = this._abs(entry, raw);
        all.push(t);
        let state = 'upcoming';
        let cls;
        let fill = 0;
        if (i < entry.scored) {
          state = 'done';
          cls = classOf(entry.results[i].score);
        } else if (now - L >= t.t) {
          state = 'active';
        }
        targets.push({ ...t, state, cls, fill, _entry: entry });
      });
      for (const raw of entry.seg.listen) listen.push(this._abs(entry, raw));
    }
    // Frames shifted back by the latency so they line up with what was played.
    for (const f of this.listener.frames) {
      if (f.t - L < now - 7) continue;
      const t = f.t - L;
      let cls = 'none';
      if (f.voiced) {
        const target = all.find((x) => t >= x.t && t < x.t + x.dur);
        if (target) cls = liveClass(centsOff(f.midi, targetMidiAt(target, t - target.t), this.octaveFold), this.tol);
      }
      frames.push({ t, midi: f.voiced ? f.midi : null, cls });
    }
    for (const tg of targets) {
      if (tg.state !== 'active') continue;
      const inside = frames.filter((f) => f.t >= tg.t && f.t < tg.t + tg.dur && f.midi !== null);
      const good = inside.filter((f) => f.cls === 'good').length;
      const hop = 1024 / this.engine.sampleRate;
      tg.fill = Math.min(1, (good * hop) / tg.dur);
      tg.cls = inside.length ? inside.at(-1).cls : 'none';
    }
    const entry = this.current();
    return {
      now: now - L,
      frames,
      targets,
      listen,
      label: entry ? entry.seg.label : '',
      segmentScores: this.segments.filter((e) => e.summary).map((e) => e.summary.score),
      activeTarget: targets.find((tg) => tg.state === 'active' && now - L < tg.t + tg.dur) ?? null,
    };
  }
}
