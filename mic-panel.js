// The "start listening" panel shown before a screen uses the microphone,
// with a plain explanation when the microphone can't be used.

import { h, button, icon } from './ui.js';

const MESSAGES = {
  denied: 'Microphone access is turned off for this app. On iPhone, open Settings, then Apps, then Safari, then Microphone, and choose Ask or Allow. Then come back here and try again.',
  insecure: 'The microphone only works when the app is opened from an https:// address. The README explains how to host it for free with GitHub Pages.',
  unsupported: "This browser can't use the microphone. On iPhone, open the app in Safari.",
  unavailable: "The microphone couldn't start. Another app may be using it, such as a call or a recording. If nothing else is using it, close this app completely (swipe it away) and open it again.",
};

export function micMessage(error) {
  return MESSAGES[error && error.code] ?? `The microphone didn't start (${error && error.message ? error.message : 'unknown error'}).`;
}

export function micGate(container, ctx, { title = 'Ready when you are', text = 'Tap start, then sing.', label = 'Start listening', testid = 'mic-start', onStart }) {
  const panel = h('div', { class: 'mic-gate' });
  const go = async () => {
    try {
      await onStart();
      panel.remove();
    } catch (e) {
      console.warn(e);
      render(e);
    }
  };
  function render(error) {
    panel.replaceChildren(...[
      icon(error ? 'mic' : 'mic'),
      h('h2', null, error ? 'The microphone is off' : title),
      error ? h('p', { testid: 'mic-error' }, micMessage(error)) : h('p', { class: 'muted' }, text),
      error && error.detail ? h('p', { class: 'muted small', testid: 'mic-error-detail' }, `Details: ${error.detail}`) : null,
      button(error ? 'Try again' : label, go, { testid, icon: 'mic', block: true }),
    ].filter(Boolean));
  }
  render(null);
  container.append(panel);
  return {
    show() {
      if (panel.isConnected) return;
      render(null);
      container.append(panel);
    },
    remove() { panel.remove(); },
  };
}
