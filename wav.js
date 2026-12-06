// WAV encoding (16-bit PCM mono) for recordings, and decoding for analysis.
// Pure module: no DOM access.

export function encodeWav(samples, sampleRate) {
  const buf = new ArrayBuffer(44 + samples.length * 2);
  const dv = new DataView(buf);
  const put = (o, s) => {
    for (let i = 0; i < s.length; i++) dv.setUint8(o + i, s.charCodeAt(i));
  };
  put(0, 'RIFF');
  dv.setUint32(4, 36 + samples.length * 2, true);
  put(8, 'WAVE');
  put(12, 'fmt ');
  dv.setUint32(16, 16, true);
  dv.setUint16(20, 1, true); // PCM
  dv.setUint16(22, 1, true); // mono
  dv.setUint32(24, sampleRate, true);
  dv.setUint32(28, sampleRate * 2, true);
  dv.setUint16(32, 2, true);
  dv.setUint16(34, 16, true);
  put(36, 'data');
  dv.setUint32(40, samples.length * 2, true);
  for (let i = 0, o = 44; i < samples.length; i++, o += 2) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    dv.setInt16(o, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return buf;
}

export function decodeWav(buffer) {
  const dv = new DataView(buffer);
  const tag = (o) => String.fromCharCode(dv.getUint8(o), dv.getUint8(o + 1), dv.getUint8(o + 2), dv.getUint8(o + 3));
  if (dv.byteLength < 12 || tag(0) !== 'RIFF' || tag(8) !== 'WAVE') throw new Error('Not a WAV file');
  let fmt = null;
  let p = 12;
  while (p + 8 <= dv.byteLength) {
    const id = tag(p);
    const len = dv.getUint32(p + 4, true);
    const body = p + 8;
    if (id === 'fmt ') {
      fmt = {
        format: dv.getUint16(body, true),
        channels: dv.getUint16(body + 2, true),
        sampleRate: dv.getUint32(body + 4, true),
        bits: dv.getUint16(body + 14, true),
      };
    } else if (id === 'data' && fmt) {
      const bytes = fmt.bits / 8;
      const frameBytes = bytes * fmt.channels;
      const n = Math.floor(Math.min(len, dv.byteLength - body) / frameBytes);
      const out = new Float32Array(n);
      if (fmt.format === 1 && fmt.bits === 16) {
        for (let i = 0; i < n; i++) {
          const v = dv.getInt16(body + i * frameBytes, true);
          out[i] = v < 0 ? v / 0x8000 : v / 0x7fff;
        }
      } else if (fmt.format === 3 && fmt.bits === 32) {
        for (let i = 0; i < n; i++) out[i] = dv.getFloat32(body + i * frameBytes, true);
      } else {
        throw new Error('Unsupported WAV encoding');
      }
      return { sampleRate: fmt.sampleRate, samples: out };
    }
    p = body + len + (len % 2);
  }
  throw new Error('WAV file has no audio data');
}
