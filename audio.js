// The audio engine: one AudioContext for the whole app, the microphone
// input (forwarded to pitch tracking), a small synth for guide notes, chords,
// glides, drones and metronome clicks, and a look-ahead scheduler.

import { midiToFreq } from './music.js';

export class MicError extends Error {
  constructor(code, message, detail = '') {
    super(message);
    this.name = 'MicError';
    this.code = code; // 'denied' | 'unavailable' | 'insecure' | 'unsupported'
    this.detail = detail; // the browser's own error, e.g. "NotReadableError: …"
  }
}

// Harmonic amplitudes per instrument (index 0 = fundamental).
const INSTRUMENTS = {
  piano: { harmonics: [1, 2, 3, 4, 5, 6, 7, 8].map((h) => 1 / h ** 1.3), decay: 1.2 },
  soft: { harmonics: [1, 0.25] },
  organ: { harmonics: [1, 0.7, 0.5, 0.35, 0, 0.25, 0, 0.15] },
};

class AudioEngine extends EventTarget {
  constructor() {
    super();
    this._ctx = null;
    this._mic = null;
    this._drone = null;
    this._workletLoaded = false;
    this._waves = {};
    this.voices = new Set();
    this.inputListeners = new Set();
    this.settings = { a4: 440, volume: 0.8, clickVolume: 0.6, instrument: 'piano', latencyMs: 0 };
  }

  get ctx() { return this._ctx; }
  get state() { return this._ctx ? this._ctx.state : 'closed'; }
  get sampleRate() { return this._ctx ? this._ctx.sampleRate : 48000; }
  get micOn() { return !!this._mic; }
  now() { return this._ctx ? this._ctx.currentTime : 0; }

  // Must be called from a tap/click handler the first time (iPhone rule).
  start() {
    if (!this._ctx) {
      const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
      if (!AC) return Promise.reject(new Error('This browser has no Web Audio support.'));
      const ctx = new AC({ latencyHint: 'interactive' });
      this._ctx = ctx;
      this.comp = ctx.createDynamicsCompressor();
      this.comp.threshold.value = -10;
      this.comp.knee.value = 10;
      this.comp.ratio.value = 8;
      this.comp.attack.value = 0.003;
      this.comp.release.value = 0.15;
      this.comp.connect(ctx.destination);
      this.master = ctx.createGain();
      this.master.gain.value = this.settings.volume;
      this.master.connect(this.comp);
      this.clickBus = ctx.createGain();
      this.clickBus.gain.value = this.settings.clickVolume;
      this.clickBus.connect(this.comp);
      ctx.onstatechange = () => this.dispatchEvent(new Event('statechange'));
      this._setSession('playback');
    }
    const ctx = this._ctx;
    if (ctx.state === 'running') return Promise.resolve();
    // Unlock output on iOS with a one-sample silent buffer inside the gesture.
    const src = ctx.createBufferSource();
    src.buffer = ctx.createBuffer(1, 1, ctx.sampleRate);
    src.connect(ctx.destination);
    src.start();
    const resumed = ctx.resume().catch(() => {});
    return Promise.race([resumed, new Promise((r) => setTimeout(r, 1500))]).then(() => {
      if (ctx.state !== 'running') throw new Error('Audio is blocked until you tap the screen.');
    });
  }

  _setSession(type) {
    try {
      if (navigator.audioSession) navigator.audioSession.type = type;
    } catch {
      // Not supported here; fine.
    }
  }

  latency() {
    const c = this._ctx;
    return (c ? (c.outputLatency || 0) + (c.baseLatency || 0) : 0) + 0.01 + this.settings.latencyMs / 1000;
  }

  configure(opts = {}) {
    Object.assign(this.settings, Object.fromEntries(Object.entries(opts).filter(([, v]) => v !== undefined)));
    if (this._ctx) {
      this.master.gain.setTargetAtTime(this.settings.volume, this._ctx.currentTime, 0.02);
      this.clickBus.gain.setTargetAtTime(this.settings.clickVolume, this._ctx.currentTime, 0.02);
    }
  }

  onInput(cb) {
    this.inputListeners.add(cb);
    return () => this.inputListeners.delete(cb);
  }

  _emit(samples, frame) {
    for (const cb of this.inputListeners) cb(samples, frame);
  }

  async startMic({ headphones = true } = {}) {
    if (this._mic) return;
    if (!globalThis.isSecureContext) {
      throw new MicError('insecure', 'The microphone only works when the app is opened from an https:// address.');
    }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new MicError('unsupported', 'This browser does not allow microphone access.');
    }
    await this.start();
    // iPhone Safari keeps whatever audio session type the page set, and a
    // "playback" session has no input, so switch before asking for the mic.
    this._setSession('play-and-record');
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: !headphones, noiseSuppression: !headphones, autoGainControl: false, channelCount: 1 },
      });
    } catch (e) {
      // Back to a playback session so guide notes still sound with the silent
      // switch on (unless a second, overlapping start got the microphone).
      if (!this._mic) this._setSession('playback');
      const denied = e && (e.name === 'NotAllowedError' || e.name === 'SecurityError' || e.name === 'PermissionDeniedError');
      const detail = e ? [e.name, e.message].filter(Boolean).join(': ') : '';
      throw new MicError(denied ? 'denied' : 'unavailable', e && e.message ? e.message : 'No microphone found.', detail);
    }
    if (this._mic) {
      stream.getTracks().forEach((t) => t.stop());
      return;
    }
    const ctx = this._ctx;
    const source = ctx.createMediaStreamSource(stream);
    const sink = ctx.createGain();
    sink.gain.value = 0;
    let tap;
    try {
      if (!this._workletLoaded) {
        await ctx.audioWorklet.addModule(new URL('./input-tap.worklet.js', import.meta.url));
        this._workletLoaded = true;
      }
      tap = new AudioWorkletNode(ctx, 'input-tap', {
        numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1], channelCount: 1, channelCountMode: 'explicit',
      });
      tap.port.onmessage = (e) => this._emit(e.data.samples, e.data.frame);
    } catch {
      // Older browsers: ScriptProcessor with a running frame counter.
      tap = ctx.createScriptProcessor(1024, 1, 1);
      let frame = null;
      tap.onaudioprocess = (e) => {
        if (frame === null) frame = Math.round(ctx.currentTime * ctx.sampleRate);
        const data = new Float32Array(e.inputBuffer.getChannelData(0));
        this._emit(data, frame);
        frame += data.length;
      };
    }
    source.connect(tap);
    tap.connect(sink);
    sink.connect(ctx.destination);
    for (const track of stream.getAudioTracks()) {
      track.addEventListener('ended', () => {
        if (this._mic && this._mic.stream === stream) {
          this.stopMic();
          this.dispatchEvent(new Event('miclost'));
        }
      });
    }
    this._mic = { stream, source, tap, sink };
  }

  stopMic() {
    const mic = this._mic;
    if (!mic) return;
    this._mic = null;
    try {
      mic.source.disconnect();
      mic.tap.disconnect();
      mic.sink.disconnect();
      if (mic.tap.port) mic.tap.port.onmessage = null;
      else mic.tap.onaudioprocess = null;
    } catch {
      // Already disconnected.
    }
    mic.stream.getTracks().forEach((t) => t.stop());
    this._setSession('playback');
  }

  _wave(name) {
    if (!this._waves[name]) {
      const h = (INSTRUMENTS[name] ?? INSTRUMENTS.piano).harmonics;
      const imag = new Float32Array(h.length + 1);
      h.forEach((a, i) => { imag[i + 1] = a; });
      this._waves[name] = this._ctx.createPeriodicWave(new Float32Array(h.length + 1), imag);
    }
    return this._waves[name];
  }

  _voice(osc, gain, extra = []) {
    const voice = {
      stopped: false,
      stop: (at) => {
        if (voice.stopped || !this._ctx) return;
        voice.stopped = true;
        const t = Math.max(at ?? this._ctx.currentTime, this._ctx.currentTime);
        gain.gain.cancelScheduledValues(t);
        gain.gain.setTargetAtTime(0, t, 0.02);
        try { osc.stop(t + 0.15); } catch { /* already stopped */ }
      },
    };
    this.voices.add(voice);
    osc.onended = () => {
      this.voices.delete(voice);
      for (const n of [osc, gain, ...extra]) n.disconnect();
    };
    return voice;
  }

  playNote(midi, { when, dur = 1, velocity = 0.8, instrument = this.settings.instrument } = {}) {
    const ctx = this._ctx;
    if (!ctx) return { stop() {} };
    const inst = INSTRUMENTS[instrument] ?? INSTRUMENTS.piano;
    const t0 = Math.max(when ?? ctx.currentTime, ctx.currentTime);
    const end = t0 + dur;
    const osc = ctx.createOscillator();
    osc.setPeriodicWave(this._wave(instrument));
    osc.frequency.value = midiToFreq(midi, this.settings.a4);
    const gain = ctx.createGain();
    const peak = 0.25 * velocity;
    gain.gain.setValueAtTime(0, t0);
    gain.gain.linearRampToValueAtTime(peak, t0 + 0.005);
    const extra = [];
    let out = osc;
    if (inst.decay) {
      gain.gain.setTargetAtTime(0, t0 + 0.005, inst.decay);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(6000, t0);
      lp.frequency.setTargetAtTime(1500, t0, 0.3);
      osc.connect(lp);
      out = lp;
      extra.push(lp);
    } else {
      gain.gain.setTargetAtTime(peak * 0.8, t0 + 0.005, 0.05);
    }
    gain.gain.setTargetAtTime(0, end, 0.03);
    out.connect(gain).connect(this.master);
    osc.start(t0);
    osc.stop(end + 0.25);
    return this._voice(osc, gain, extra);
  }

  playChord(midis, opts = {}) {
    const voices = midis.map((m) => this.playNote(m, { ...opts, velocity: (opts.velocity ?? 0.8) * 0.6 }));
    return { stop: (at) => voices.forEach((v) => v.stop(at)) };
  }

  playGlide(fromMidi, toMidi, { when, dur = 1, velocity = 0.8 } = {}) {
    const ctx = this._ctx;
    if (!ctx) return { stop() {} };
    const t0 = Math.max(when ?? ctx.currentTime, ctx.currentTime);
    const osc = ctx.createOscillator();
    osc.setPeriodicWave(this._wave('soft'));
    osc.frequency.setValueAtTime(midiToFreq(fromMidi, this.settings.a4), t0);
    osc.frequency.exponentialRampToValueAtTime(midiToFreq(toMidi, this.settings.a4), t0 + dur);
    const gain = ctx.createGain();
    const peak = 0.22 * velocity;
    gain.gain.setValueAtTime(0, t0);
    gain.gain.linearRampToValueAtTime(peak, t0 + 0.01);
    gain.gain.setTargetAtTime(0, t0 + dur, 0.03);
    osc.connect(gain).connect(this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.25);
    return this._voice(osc, gain);
  }

  click({ when, accent = false } = {}) {
    const ctx = this._ctx;
    if (!ctx) return { stop() {} };
    const t0 = Math.max(when ?? ctx.currentTime, ctx.currentTime);
    const osc = ctx.createOscillator();
    osc.frequency.value = accent ? 1600 : 1100;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, t0);
    gain.gain.linearRampToValueAtTime(accent ? 0.5 : 0.35, t0 + 0.001);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.04);
    osc.connect(gain).connect(this.clickBus);
    osc.start(t0);
    osc.stop(t0 + 0.06);
    return this._voice(osc, gain);
  }

  startDrone(midi) {
    this.stopDrone();
    this._drone = this.playNote(midi, { dur: 3600, velocity: 0.45, instrument: 'soft' });
  }

  stopDrone() {
    if (this._drone) this._drone.stop();
    this._drone = null;
  }

  stopAll() {
    for (const v of [...this.voices]) v.stop();
    this._drone = null;
  }
}

export const engine = new AudioEngine();

// Plays Sound events ({t, kind, midi, midis, toMidi, dur, accent}) a little
// ahead of time on the audio clock, so timers can't make them late.
export class Scheduler {
  constructor(audio = engine, { lookahead = 0.15, interval = 25 } = {}) {
    this.audio = audio;
    this.lookahead = lookahead;
    this.interval = interval;
    this.queue = [];
    this.handles = [];
    this.timer = null;
  }

  add(sounds, at) {
    for (const s of sounds) this.queue.push({ ...s, time: at + s.t });
    this.queue.sort((a, b) => a.time - b.time);
    if (!this.timer) {
      this.timer = setInterval(() => this._tick(), this.interval);
      this._tick();
    }
  }

  _tick() {
    const now = this.audio.now();
    while (this.queue.length && this.queue[0].time <= now + this.lookahead) {
      const s = this.queue.shift();
      const when = Math.max(s.time, now);
      let h;
      if (s.kind === 'note') h = this.audio.playNote(s.midi, { when, dur: s.dur });
      else if (s.kind === 'chord') h = this.audio.playChord(s.midis, { when, dur: s.dur });
      else if (s.kind === 'glide') h = this.audio.playGlide(s.midi, s.toMidi, { when, dur: s.dur });
      else if (s.kind === 'click') h = this.audio.click({ when, accent: s.accent });
      if (h) this.handles.push(h);
    }
    if (this.handles.length > 200) this.handles.splice(0, this.handles.length - 200);
    if (!this.queue.length) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  clear() {
    this.queue = [];
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    for (const h of this.handles) h.stop();
    this.handles = [];
  }
}
