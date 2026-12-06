// Shared microphone listener: starts the mic through the engine, runs the
// pitch tracker and keeps the last few seconds of frames.

import { PitchTracker } from './pitch.js';

export function createListener(ctx, { onFrame, keep = 12 } = {}) {
  const { engine, store } = ctx;
  const frames = [];
  let off = null;
  return {
    frames,
    get running() { return off !== null; },
    // Call from a tap handler: the first call unlocks audio on iPhone.
    async start() {
      const s = store.state.settings;
      await engine.startMic({ headphones: s.headphones });
      frames.length = 0;
      const tracker = new PitchTracker({
        sampleRate: engine.sampleRate,
        a4: s.a4,
        gateDb: s.gateDb,
        onFrame: (f) => {
          frames.push(f);
          if (frames.length > 64 && f.t - frames[0].t > keep) frames.splice(0, frames.findIndex((x) => f.t - x.t <= keep));
          if (onFrame) onFrame(f);
        },
      });
      off = engine.onInput((samples, frame) => tracker.push(samples, frame));
    },
    stop() {
      if (off) off();
      off = null;
      engine.stopMic();
    },
  };
}
