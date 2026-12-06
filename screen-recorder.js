// Recorder: record takes, keep them on the phone, and analyse each one
// (pitch over time, spectrogram, range, most-sung notes, intonation, vibrato).

import { h, append, button, listOf, row, toggle, slider, control, sheet, confirmDialog, fmtClock, fmtDate, toast } from './ui.js';
import { PianoRoll, themeColors } from './pianoroll.js';
import { micGate } from './mic-panel.js';
import { createListener } from './listen.js';
import { Scheduler } from './audio.js';
import { encodeWav, decodeWav } from './wav.js';
import { analyseTake, spectrogram } from './analysis.js';
import { saveRecording, listRecordings, getRecording, deleteRecording, renameRecording } from './recordings-db.js';
import { addPractice } from './store.js';
import { liveClass, TOLERANCE } from './scoring.js';
import { noteName, SAFE_MIN, SAFE_MAX } from './music.js';

const MAX_SECONDS = 600;

// Halve the sample rate for storage (voice needs nothing above ~10 kHz).
export function downsample(samples, rate) {
  if (rate < 32000) return { samples, rate };
  const out = new Float32Array(Math.floor(samples.length / 2));
  for (let i = 0; i < out.length; i++) {
    const j = 2 * i;
    const prev = j > 0 ? samples[j - 1] : samples[j];
    const next = j + 1 < samples.length ? samples[j + 1] : samples[j];
    out[i] = 0.25 * prev + 0.5 * samples[j] + 0.25 * next;
  }
  return { samples: out, rate: rate / 2 };
}

function join(chunks) {
  const out = new Float32Array(chunks.reduce((n, c) => n + c.length, 0));
  let o = 0;
  for (const c of chunks) {
    out.set(c, o);
    o += c.length;
  }
  return out;
}

async function shareWav(rec) {
  const name = `${rec.name.replace(/[^\p{L}\p{N} ._-]/gu, '').trim() || 'Recording'}.wav`;
  const blob = new Blob([rec.wav], { type: 'audio/wav' });
  const file = typeof File === 'function' ? new File([blob], name, { type: 'audio/wav' }) : null;
  if (file && navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: rec.name });
      return;
    } catch (e) {
      if (e && e.name === 'AbortError') return;
    }
  }
  const a = h('a', { href: URL.createObjectURL(blob), download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}

function listView(el, ctx) {
  const { store, engine } = ctx;
  const settings = store.state.settings;
  const profile = store.state.profile ?? { low: 45, high: 62 };
  const nameOf = (m) => noteName(m, { naming: settings.naming, accidentals: settings.accidentals });
  const tol = TOLERANCE[settings.tolerance];

  let metronome = false;
  let bpm = 90;
  let drone = false;
  let droneMidi = Math.round((profile.low + profile.high) / 2);
  const droneSel = h('select', { class: 'picker', 'aria-label': 'Drone note' });
  for (let m = SAFE_MIN; m <= SAFE_MAX; m++) droneSel.append(h('option', { value: String(m), selected: m === droneMidi }, nameOf(m)));
  droneSel.addEventListener('change', () => { droneMidi = Number(droneSel.value); });

  const timer = h('span', { class: 'rec-timer big-number' }, '0:00');
  const canvas = h('canvas', { class: 'roll-canvas', role: 'img', 'aria-label': 'Your pitch while recording' });
  const stage = h('div', { class: 'stage rec-stage' }, canvas);
  const stopBtn = button('Stop and save', () => stop(true), { testid: 'rec-stop', icon: 'stop' });
  stopBtn.hidden = true;
  const list = h('div');

  append(el,
    h('h1', { class: 'large-title' }, 'Recorder'),
    h('p', { class: 'lede' }, 'Record yourself singing. Takes stay on this phone, and each one gets an analysis of your pitch.'),
    listOf(
      toggle('Metronome while recording', metronome, (v) => { metronome = v; }),
      slider({ label: 'Metronome tempo', min: 40, max: 200, step: 2, value: bpm, format: (v) => `${v} BPM`, onChange: (v) => { bpm = v; }, onInput: (v) => { bpm = v; } }),
      toggle('Drone while recording', drone, (v) => { drone = v; }),
      control('Drone note', droneSel),
    ),
    h('div', { class: 'rec-head' }, timer, stopBtn),
    stage,
    h('h2', { class: 'section-title' }, 'Your takes'),
    list,
  );

  const roll = new PianoRoll(canvas, { nowFraction: 0.85, pxPerSecond: 40, nameOf });
  roll.setView({ center: droneMidi, span: 16 });
  const listener = createListener(ctx, { keep: 12 });
  const scheduler = new Scheduler(engine);
  let chunks = [];
  let offInput = null;
  let startTime = 0;
  let nextClick = 0;
  let raf = 0;
  let recording = false;

  async function renderList() {
    let recs = [];
    try {
      recs = await listRecordings();
    } catch (e) {
      list.replaceChildren(h('p', { class: 'muted' }, `Recordings can't be stored in this browser (${e.message}).`));
      return;
    }
    list.replaceChildren(recs.length
      ? listOf(recs.map((r) => row({
        title: r.name, sub: `${fmtDate(r.date)}, ${fmtClock(r.duration)}`, href: `#/tools/recorder/${encodeURIComponent(r.id)}`, testid: 'rec-item', iconName: 'record',
      })))
      : h('p', { class: 'muted' }, 'No takes yet. Tap start recording above.'));
  }

  function loop() {
    raf = requestAnimationFrame(loop);
    const now = engine.now() - 0.05;
    const elapsed = engine.now() - startTime;
    timer.textContent = fmtClock(elapsed);
    if (metronome) {
      while (nextClick < engine.now() + 0.5) {
        scheduler.add([{ t: 0, kind: 'click', dur: 0.05, accent: false }], nextClick);
        nextClick += 60 / bpm;
      }
    }
    const frames = listener.frames.map((f) => ({ t: f.t, midi: f.voiced ? f.midi : null, cls: f.voiced ? liveClass((f.midi - Math.round(f.midi)) * 100, tol) : 'none' }));
    const last = frames.at(-1);
    if (last && last.midi !== null) roll.follow(last.midi);
    roll.draw({ now, frames, range: profile });
    if (elapsed >= MAX_SECONDS) {
      stop(true);
      toast('Recording stopped at the 10-minute limit.');
    }
  }

  async function stop(save) {
    if (!recording) return;
    recording = false;
    cancelAnimationFrame(raf);
    if (offInput) offInput();
    offInput = null;
    const voiced = listener.frames.filter((f) => f.voiced).length * (1024 / engine.sampleRate);
    listener.stop();
    scheduler.clear();
    engine.stopDrone();
    stopBtn.hidden = true;
    ctx.keepAwake(false);
    gate.show();
    if (!save || !chunks.length) return;
    const raw = join(chunks);
    chunks = [];
    const { samples, rate } = downsample(raw, engine.sampleRate);
    const count = (await listRecordings().catch(() => [])).length;
    try {
      await saveRecording({
        name: `Take ${count + 1}`, date: new Date().toISOString(), sampleRate: rate, duration: samples.length / rate, wav: encodeWav(samples, rate),
      });
      if (voiced > 1) store.update((s) => addPractice(s, voiced));
      toast('Take saved');
    } catch (e) {
      toast(`The take couldn't be saved: ${e.message}`, { duration: 6000 });
    }
    renderList();
  }

  const gate = micGate(stage, ctx, {
    title: 'Record a take',
    text: `Up to ${MAX_SECONDS / 60} minutes. Your pitch shows here while you sing.`,
    label: 'Start recording',
    testid: 'rec-start',
    onStart: async () => {
      await listener.start();
      chunks = [];
      offInput = engine.onInput((samples) => chunks.push(samples));
      startTime = engine.now();
      nextClick = startTime + 0.1;
      if (drone) engine.startDrone(droneMidi);
      recording = true;
      stopBtn.hidden = false;
      ctx.keepAwake(true);
      loop();
    },
  });
  requestAnimationFrame(() => roll.draw({ now: 0, range: profile }));
  renderList();

  ctx.onHide(() => stop(true));
  return () => stop(true);
}

function drawSpectrogram(canvas, sp) {
  const dpr = Math.min(3, globalThis.devicePixelRatio || 1);
  const w = canvas.clientWidth;
  const hgt = canvas.clientHeight;
  canvas.width = Math.max(1, Math.round(w * dpr));
  canvas.height = Math.max(1, Math.round(hgt * dpr));
  const c = canvas.getContext('2d');
  const C = themeColors();
  const hex = (s) => {
    const v = s.replace('#', '');
    return [0, 2, 4].map((i) => parseInt(v.slice(i, i + 2), 16));
  };
  const lo = hex(C['bg-sunk'] || '#0f1a2d');
  const hi = hex(C.fg || '#f4eedc');
  if (!sp.cols) {
    c.fillStyle = C['bg-sunk'];
    c.fillRect(0, 0, canvas.width, canvas.height);
    return;
  }
  const img = new ImageData(sp.cols, sp.bins);
  for (let x = 0; x < sp.cols; x++) {
    for (let k = 0; k < sp.bins; k++) {
      const v = Math.max(0, Math.min(1, (sp.data[x * sp.bins + k] + 90) / 70)) ** 1.6;
      const o = ((sp.bins - 1 - k) * sp.cols + x) * 4;
      img.data[o] = lo[0] + (hi[0] - lo[0]) * v;
      img.data[o + 1] = lo[1] + (hi[1] - lo[1]) * v;
      img.data[o + 2] = lo[2] + (hi[2] - lo[2]) * v;
      img.data[o + 3] = 255;
    }
  }
  const off = document.createElement('canvas');
  off.width = sp.cols;
  off.height = sp.bins;
  off.getContext('2d').putImageData(img, 0, 0);
  c.imageSmoothingEnabled = true;
  c.drawImage(off, 0, 0, canvas.width, canvas.height);
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  c.font = `600 11px ${C['font-ui'] || 'system-ui'}`;
  c.fillStyle = C.muted;
  const minF = sp.binFreqs[0];
  const maxF = sp.binFreqs[sp.bins - 1];
  for (const f of [100, 250, 500, 1000, 2000]) {
    const y = hgt - (Math.log(f / minF) / Math.log(maxF / minF)) * hgt;
    c.fillText(f >= 1000 ? `${f / 1000} kHz` : `${f} Hz`, 6, y - 3);
  }
}

async function detailView(el, ctx, id) {
  const { store } = ctx;
  const settings = store.state.settings;
  const nameOf = (m) => noteName(m, { naming: settings.naming, accidentals: settings.accidentals });
  const tol = TOLERANCE[settings.tolerance];
  let rec;
  try {
    rec = await getRecording(id);
  } catch {
    rec = null;
  }
  if (!rec) {
    append(el, h('h1', { class: 'large-title' }, 'Take not found'), button('Back to the recorder', () => ctx.navigate('/tools/recorder')));
    return undefined;
  }
  const url = URL.createObjectURL(new Blob([rec.wav], { type: 'audio/wav' }));
  const audio = h('audio', { src: url, preload: 'metadata', testid: 'rec-audio' });
  const title = h('h1', { class: 'large-title' }, rec.name);
  const playBtn = button('Play', () => {
    if (audio.paused) audio.play().catch(() => {});
    else audio.pause();
  }, { testid: 'rec-play', icon: 'play' });
  audio.addEventListener('play', () => { playBtn.lastChild.textContent = 'Pause'; });
  audio.addEventListener('pause', () => { playBtn.lastChild.textContent = 'Play'; });
  const seek = h('input', { type: 'range', min: 0, max: rec.duration, step: 0.01, value: 0, 'aria-label': 'Position' });
  seek.addEventListener('input', () => { audio.currentTime = Number(seek.value); });
  const clock = h('span', { class: 'muted' }, `0:00 / ${fmtClock(rec.duration)}`);
  const stats = h('div', { class: 'stack' }, h('p', { class: 'muted' }, 'Analyzing your take…'));
  const rollCanvas = h('canvas', { class: 'roll-canvas' });
  const playhead = h('div', { class: 'playhead' });
  const rollBox = h('div', { class: 'stage take-roll' }, rollCanvas, playhead);
  const specCanvas = h('canvas', { class: 'spectrogram', testid: 'spectrogram', role: 'img', 'aria-label': 'Spectrogram of the take' });

  append(el,
    title,
    h('p', { class: 'muted' }, `${fmtDate(rec.date)}, ${fmtClock(rec.duration)}`),
    audio,
    h('div', { class: 'player' }, playBtn, seek, clock),
    h('h2', { class: 'section-title' }, 'Pitch over time'),
    rollBox,
    h('h2', { class: 'section-title' }, 'What the app heard'),
    stats,
    h('h2', { class: 'section-title' }, 'Spectrogram'),
    h('p', { class: 'muted small' }, 'Brightness shows how much energy each frequency has. The lowest bright line is your note; the lines above it are its overtones.'),
    specCanvas,
    h('div', { class: 'stack', style: { marginTop: '22px' } },
      button('Share or save as WAV', () => shareWav(rec), { block: true, variant: 'secondary', icon: 'share', testid: 'rec-share' }),
      button('Rename', () => {
        const input = h('input', { class: 'text-input', value: rec.name, 'aria-label': 'Name' });
        sheet({
          title: 'Rename take',
          content: input,
          actions: [
            { label: 'Cancel' },
            {
              label: 'Save', variant: 'primary', onClick: async () => {
                const name = input.value.trim() || rec.name;
                await renameRecording(rec.id, name);
                rec.name = name;
                title.textContent = name;
              },
            },
          ],
        });
      }, { block: true, variant: 'secondary', icon: 'pencil', testid: 'rec-rename' }),
      button('Delete take', async () => {
        if (!(await confirmDialog('This take will be removed from this phone.', { title: 'Delete this take?', confirmLabel: 'Delete', danger: true }))) return;
        await deleteRecording(rec.id);
        ctx.navigate('/tools/recorder', { replace: true });
      }, { block: true, variant: 'danger', icon: 'trash', testid: 'rec-delete' })),
  );

  let raf = 0;
  let analysis = null;
  const roll = new PianoRoll(rollCanvas, { nowFraction: 0, nameOf });
  const drawRoll = () => {
    if (!analysis) return;
    roll.pxPerSecond = (rollCanvas.clientWidth - roll.keyWidth) / Math.max(1, rec.duration);
    roll.draw({ now: 0, frames: analysis.draw });
    const x = roll.keyWidth + audio.currentTime * roll.pxPerSecond;
    playhead.style.transform = `translateX(${x}px)`;
    clock.textContent = `${fmtClock(audio.currentTime)} / ${fmtClock(rec.duration)}`;
    seek.value = String(audio.currentTime);
  };
  const tick = () => {
    drawRoll();
    if (!audio.paused) raf = requestAnimationFrame(tick);
  };
  audio.addEventListener('play', () => { raf = requestAnimationFrame(tick); });
  audio.addEventListener('timeupdate', drawRoll);

  setTimeout(() => {
    const { samples, sampleRate } = decodeWav(rec.wav);
    const a = analyseTake(samples, sampleRate, { a4: settings.a4, gateDb: settings.gateDb });
    const voiced = a.frames.filter((f) => f.voiced);
    const lowM = a.lowest ?? Math.round(Math.min(...voiced.map((f) => f.midi), 60));
    const highM = a.highest ?? Math.round(Math.max(...voiced.map((f) => f.midi), 60));
    roll.setView({ center: (lowM + highM) / 2, span: Math.max(12, highM - lowM + 6) });
    analysis = {
      ...a,
      draw: a.frames.map((f) => ({ t: f.t, midi: f.voiced ? f.midi : null, cls: f.voiced ? liveClass((f.midi - Math.round(f.midi)) * 100, tol) : 'none' })),
    };
    drawRoll();
    const most = a.mostSung.slice(0, 5);
    const maxSec = Math.max(...most.map((m) => m.seconds), 0.001);
    stats.replaceChildren(
      a.lowest === null
        ? h('p', { class: 'muted' }, 'No steady notes in this take, so there is no range to show.')
        : h('div', { class: 'range-result' },
          h('span', { class: 'big-number', testid: 'analysis-lowest' }, nameOf(a.lowest)),
          h('span', { class: 'range-to' }, 'to'),
          h('span', { class: 'big-number', testid: 'analysis-highest' }, nameOf(a.highest))),
      h('ul', { class: 'plain-list' },
        h('li', null, `You sang for ${a.voicedSeconds.toFixed(1)} of ${a.duration.toFixed(1)} seconds.`),
        h('li', { testid: 'analysis-intonation' }, a.intonationCents === null
          ? 'No held notes to check tuning on.'
          : `Held notes sat ${Math.round(a.intonationCents)} cents from the nearest note on average.`),
        h('li', { testid: 'analysis-vibrato' }, a.vibrato
          ? `Vibrato: ${a.vibrato.rate.toFixed(1)} per second, about ±${Math.round(a.vibrato.extent)} cents.`
          : 'No vibrato on held notes.')),
      most.length ? h('div', null,
        h('p', { style: { margin: '14px 0 8px', fontWeight: 700 } }, 'Notes you sang most'),
        h('div', { class: 'bars' }, most.map((m) => h('div', { class: 'bar-row' },
          h('span', null, nameOf(m.midi)),
          h('span', { class: 'bar' }, h('span', { style: { width: `${(m.seconds / maxSec) * 100}%` } })),
          h('span', { class: 'bar-value' }, `${m.seconds.toFixed(1)} s`))))) : null,
    );
    drawSpectrogram(specCanvas, spectrogram(samples, sampleRate));
  }, 30);

  return () => {
    cancelAnimationFrame(raf);
    audio.pause();
    URL.revokeObjectURL(url);
  };
}

export function mount(el, params, ctx) {
  if (params.id) return detailView(el, ctx, params.id);
  return listView(el, ctx);
}
