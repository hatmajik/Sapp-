// Reads Standard MIDI Files and turns one track into a singable melody.
// Pure module: no DOM access.

import { drillFromNotes } from './drills.js';

const text = (dv, p, len) => {
  let s = '';
  for (let i = 0; i < len && p + i < dv.byteLength; i++) s += String.fromCharCode(dv.getUint8(p + i));
  return s;
};

function parseTrack(dv, start, end) {
  let p = start;
  let tick = 0;
  let status = 0;
  let name = '';
  let tempo = null;
  const open = new Map();
  const notes = [];
  const readVlq = () => {
    let v = 0;
    let b;
    do {
      if (p >= end) throw new RangeError('end of track data');
      b = dv.getUint8(p++);
      v = (v << 7) | (b & 0x7f);
    } while (b & 0x80);
    return v;
  };
  const close = (ch, midi, at) => {
    const stack = open.get(ch * 128 + midi);
    if (!stack || !stack.length) return;
    const on = stack.shift();
    notes.push({ midi, start: on.start, dur: Math.max(0, at - on.start), velocity: on.velocity, channel: ch });
  };

  try {
    while (p < end) {
      tick += readVlq();
      if (p >= end) break;
      let b = dv.getUint8(p);
      if (b & 0x80) {
        p++;
        if (b < 0xf0) status = b;
      } else if (status) {
        b = status;
      } else {
        throw new RangeError('data byte without status');
      }
      if (b === 0xff) {
        const type = dv.getUint8(p++);
        const len = readVlq();
        if (type === 0x03 && !name) name = text(dv, p, len);
        if (type === 0x51 && len === 3 && tempo === null) {
          tempo = (dv.getUint8(p) << 16) | (dv.getUint8(p + 1) << 8) | dv.getUint8(p + 2);
        }
        p += len;
        if (type === 0x2f) break;
        continue;
      }
      if (b === 0xf0 || b === 0xf7) {
        p += readVlq();
        continue;
      }
      const type = b & 0xf0;
      const ch = b & 0x0f;
      if (p >= end) break;
      const d1 = dv.getUint8(p++);
      const d2 = type === 0xc0 || type === 0xd0 ? 0 : dv.getUint8(p++);
      if (type === 0x90 && d2 > 0) {
        const key = ch * 128 + d1;
        if (!open.has(key)) open.set(key, []);
        open.get(key).push({ start: tick, velocity: d2 });
      } else if (type === 0x80 || type === 0x90) {
        close(ch, d1, tick);
      }
    }
  } catch (e) {
    if (!(e instanceof RangeError)) throw e;
  }
  for (const [key, stack] of open) while (stack.length) close(Math.floor(key / 128), key % 128, tick);
  notes.sort((a, b) => a.start - b.start || a.midi - b.midi);
  return { name, notes, tempo };
}

export function parseMidi(buffer) {
  const dv = new DataView(buffer);
  if (dv.byteLength < 14 || text(dv, 0, 4) !== 'MThd') throw new Error('Not a MIDI file');
  const headerLen = dv.getUint32(4);
  const format = dv.getUint16(8);
  const division = dv.getUint16(12);
  if (division & 0x8000) throw new Error('Unsupported timing');
  const tracks = [];
  let tempo = null;
  let p = 8 + headerLen;
  while (p + 8 <= dv.byteLength) {
    const id = text(dv, p, 4);
    const len = dv.getUint32(p + 4);
    const start = p + 8;
    const end = Math.min(start + len, dv.byteLength);
    if (id === 'MTrk') {
      const t = parseTrack(dv, start, end);
      if (tempo === null && t.tempo !== null) tempo = t.tempo;
      tracks.push({ name: t.name, notes: t.notes });
    }
    p = start + len;
  }
  return {
    format,
    ticksPerBeat: division || 480,
    bpm: tempo ? Math.round((60e6 / tempo) * 100) / 100 : 120,
    tracks,
  };
}

const quantise = (beats) => Math.round(beats * 8) / 8;

export function extractMelody(track, ticksPerBeat, { maxNotes = 64 } = {}) {
  const merge = ticksPerBeat / 32;
  const tops = [];
  for (const n of track.notes) {
    const last = tops.at(-1);
    if (last && n.start - last.start <= merge) {
      if (n.midi > last.midi) Object.assign(last, { midi: n.midi, end: n.start + n.dur });
    } else {
      tops.push({ midi: n.midi, start: n.start, end: n.start + n.dur });
    }
  }
  const notes = [];
  let prevEnd = null;
  for (let i = 0; i < tops.length && notes.length < maxNotes; i++) {
    const n = tops[i];
    const nextStart = tops[i + 1]?.start ?? Infinity;
    const end = Math.min(n.end, nextStart);
    const beats = Math.max(0.125, quantise((end - n.start) / ticksPerBeat));
    const rest = prevEnd === null ? 0 : quantise(Math.max(0, n.start - prevEnd) / ticksPerBeat);
    notes.push({ midi: n.midi, beats, restBefore: rest >= 0.125 ? rest : 0 });
    prevEnd = end;
  }
  return { notes, truncated: tops.length > maxNotes };
}

export function melodyToDrill(name, melody, bpm, opts = {}) {
  return drillFromNotes(name, melody.notes, { bpm: Math.round(bpm), source: { type: 'midi' }, ...opts });
}
