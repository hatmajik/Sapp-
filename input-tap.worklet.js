// Runs on the audio thread. Forwards raw microphone samples to the page in
// batches of 1024, stamped with the audio-clock frame of the first sample.
// Pitch detection happens on the main thread, so this stays tiny.

const BATCH = 1024;

class InputTap extends AudioWorkletProcessor {
  constructor() {
    super();
    this.buf = new Float32Array(BATCH);
    this.n = 0;
    this.start = 0;
  }

  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (!ch) return true;
    if (this.n === 0) this.start = currentFrame;
    let i = 0;
    while (i < ch.length) {
      const k = Math.min(ch.length - i, BATCH - this.n);
      this.buf.set(ch.subarray(i, i + k), this.n);
      this.n += k;
      i += k;
      if (this.n === BATCH) {
        this.port.postMessage({ samples: this.buf, frame: this.start }, [this.buf.buffer]);
        this.buf = new Float32Array(BATCH);
        this.n = 0;
        this.start = currentFrame + i;
      }
    }
    return true;
  }
}

registerProcessor('input-tap', InputTap);
