// Note maths, note names, scale degrees and voice types.
// Pure module: no DOM access, so it can be unit-tested in Node.

export const SAFE_MIN = 33; // A1 (55 Hz), the lowest pitch the detector searches for
export const SAFE_MAX = 89; // F6 (~1397 Hz), the highest

export function midiToFreq(midi, a4 = 440) {
  return a4 * 2 ** ((midi - 69) / 12);
}

export function freqToMidi(freq, a4 = 440) {
  return 69 + 12 * Math.log2(freq / a4);
}

export function cents(freq, ref) {
  return 1200 * Math.log2(freq / ref);
}

export function clampMidi(m) {
  return Math.min(SAFE_MAX, Math.max(SAFE_MIN, m));
}

const SHARP_NAMES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
const FLAT_NAMES = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'G♭', 'G', 'A♭', 'A', 'B♭', 'B'];
const SOLFEGE = { C: 'Do', D: 'Re', E: 'Mi', F: 'Fa', G: 'Sol', A: 'La', B: 'Si' };

export function noteName(midi, { naming = 'letter', accidentals = 'sharp', octave = true } = {}) {
  const m = Math.round(midi);
  const pc = ((m % 12) + 12) % 12;
  let name = (accidentals === 'flat' ? FLAT_NAMES : SHARP_NAMES)[pc];
  if (naming === 'solfege') name = SOLFEGE[name[0]] + name.slice(1);
  return octave ? name + (Math.floor(m / 12) - 1) : name;
}

const LETTER_PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const ACCIDENTAL = { '': 0, '#': 1, '♯': 1, b: -1, '♭': -1 };

export function parseNote(text) {
  const m = /^\s*([A-Ga-g])([#♯b♭]?)(-?\d)\s*$/.exec(String(text ?? ''));
  if (!m) return null;
  return (Number(m[3]) + 1) * 12 + LETTER_PC[m[1].toUpperCase()] + ACCIDENTAL[m[2]];
}

const MAJOR = [0, 2, 4, 5, 7, 9, 11];

// "b3" -> 3 semitones, "9" -> 14. Degrees 1-15 (two octaves).
export function parseDegree(token) {
  const m = /^\s*([#♯b♭]?)(\d{1,2})\s*$/.exec(String(token ?? ''));
  if (!m) return null;
  const d = Number(m[2]);
  if (d < 1 || d > 15) return null;
  return MAJOR[(d - 1) % 7] + 12 * Math.floor((d - 1) / 7) + ACCIDENTAL[m[1]];
}

export function parseDegrees(text) {
  const tokens = String(text ?? '').split(/[\s,\-–]+/).filter(Boolean);
  if (!tokens.length) return null;
  const out = tokens.map(parseDegree);
  return out.includes(null) ? null : out;
}

export function isBlackKey(midi) {
  return [1, 3, 6, 8, 10].includes(((Math.round(midi) % 12) + 12) % 12);
}

// Standard textbook ranges. Range alone is only a rough guide to voice type.
export const VOICE_TYPES = [
  { id: 'bass', name: 'Bass', low: 40, high: 64 },
  { id: 'baritone', name: 'Baritone', low: 45, high: 69 },
  { id: 'tenor', name: 'Tenor', low: 48, high: 72 },
  { id: 'alto', name: 'Alto', low: 53, high: 77 },
  { id: 'mezzo', name: 'Mezzo-soprano', low: 57, high: 81 },
  { id: 'soprano', name: 'Soprano', low: 60, high: 84 },
];

export function classifyVoice(low, high) {
  const centre = (low + high) / 2;
  const ranked = VOICE_TYPES.map((type) => {
    const overlap = Math.max(0, Math.min(high, type.high) - Math.max(low, type.low));
    const coverage = overlap / (type.high - type.low);
    const score = coverage - 0.03 * Math.abs(centre - (type.low + type.high) / 2);
    return { type, score };
  }).sort((a, b) => b.score - a.score);
  return { type: ranked[0].type, ranked };
}

export const RANGE_PRESETS = {
  lower: { low: 45, high: 62 }, // A2-D4
  higher: { low: 57, high: 74 }, // A3-D5
};
