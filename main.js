// App entry: state, theme, audio settings, routing, wake lock and the
// rules for stopping the microphone when the app goes into the background.

import { createStore } from './store.js';
import { engine } from './audio.js';
import { createRouter } from './router.js';
import { h, icon, toast } from './ui.js';

export const APP_VERSION = '1.0.1';

const store = createStore();
const ROOT_TABS = ['today', 'train', 'tools', 'progress'];

const routes = [
  { path: '/welcome', load: () => import('./screen-onboarding.js'), chrome: { tabs: false, topbar: false } },
  { path: '/settings', load: () => import('./screen-settings.js') },
  { path: '/today', load: () => import('./screen-today.js') },
  { path: '/train', load: () => import('./screen-train.js') },
  { path: '/train/:id', load: () => import('./screen-train.js') },
  { path: '/drill/:id', load: () => import('./screen-drill.js'), chrome: { tabs: false }, bleed: true },
  { path: '/tools', load: () => import('./screen-tools.js') },
  { path: '/tools/monitor', load: () => import('./screen-monitor.js'), bleed: true },
  { path: '/tools/piano', load: () => import('./screen-piano.js') },
  { path: '/tools/recorder', load: () => import('./screen-recorder.js') },
  { path: '/tools/recorder/:id', load: () => import('./screen-recorder.js') },
  { path: '/tools/range-test', load: () => import('./screen-range-test.js'), chrome: { tabs: false } },
  { path: '/tools/pitch-test', load: () => import('./screen-pitch-test.js'), chrome: { tabs: false }, bleed: true },
  { path: '/tools/sustain', load: () => import('./screen-sustain.js'), chrome: { tabs: false } },
  { path: '/tools/my-drills', load: () => import('./screen-my-drills.js') },
  { path: '/tools/my-drills/:id', load: () => import('./screen-my-drills.js') },
  { path: '/progress', load: () => import('./screen-progress.js') },
];

// ---------- Theme and audio settings ----------

const lightQuery = matchMedia('(prefers-color-scheme: light)');

function applyTheme() {
  const pref = store.state.settings.theme;
  const theme = pref === 'system' ? (lightQuery.matches ? 'light' : 'dark') : pref;
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'light' ? '#eef1f6' : '#152238');
}

function applyAudioSettings() {
  const s = store.state.settings;
  engine.configure({ a4: s.a4, volume: s.volume, clickVolume: s.clickVolume, instrument: s.instrument, latencyMs: s.latencyMs });
}

lightQuery.addEventListener?.('change', applyTheme);
let saveErrorShown = false;
store.subscribe(() => {
  applyTheme();
  applyAudioSettings();
  if (store.lastError && !saveErrorShown) {
    saveErrorShown = true;
    toast("Your progress couldn't be saved: this browser's storage is full or turned off. Back up from Settings to keep a copy.", { duration: 9000 });
  } else if (!store.lastError) {
    saveErrorShown = false;
  }
});
applyTheme();
applyAudioSettings();

// ---------- Screen wake lock ----------

let wakeLock = null;
let wantAwake = false;

async function keepAwake(on) {
  wantAwake = on && store.state.settings.keepAwake;
  if (wantAwake && !wakeLock && 'wakeLock' in navigator && document.visibilityState === 'visible') {
    try {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => { wakeLock = null; });
    } catch {
      wakeLock = null;
    }
  } else if (!wantAwake && wakeLock) {
    wakeLock.release().catch(() => {});
    wakeLock = null;
  }
}

// ---------- Background handling ----------

const hideHandlers = new Set();

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') {
    for (const fn of [...hideHandlers]) {
      try { fn(); } catch (e) { console.error(e); }
    }
    engine.stopMic();
    engine.stopAll();
  } else if (wantAwake) {
    keepAwake(true);
  }
});

// Sound paused by the system (a call, Siri): offer a one-tap resume.
const bannerRoot = document.getElementById('banner-root');
let audioWasRunning = false;
engine.addEventListener('statechange', () => {
  if (engine.state === 'running') {
    audioWasRunning = true;
    bannerRoot.replaceChildren();
  } else if (audioWasRunning && engine.state !== 'closed' && document.visibilityState === 'visible' && !bannerRoot.firstChild) {
    bannerRoot.append(h('div', { class: 'banner', role: 'status' },
      h('span', null, 'Sound is paused.'),
      h('button', { type: 'button', class: 'btn btn-primary', onClick: () => engine.start().catch(() => {}) }, 'Resume')));
  }
});

// ---------- Shell chrome ----------

const appEl = document.getElementById('app');
const titleEl = document.getElementById('title');
const backBtn = document.getElementById('back-btn');
const settingsBtn = document.getElementById('settings-btn');
const tabLinks = [...document.querySelectorAll('#tabs a')];

for (const span of document.querySelectorAll('.tab-icon[data-icon]')) span.append(icon(span.dataset.icon));
backBtn.append(icon('back'));
settingsBtn.append(icon('gear'));

function setChrome({ tabs = true, topbar = true } = {}) {
  document.body.dataset.tabs = tabs ? 'on' : 'off';
  document.body.dataset.topbar = topbar ? 'on' : 'off';
}

const stack = [];
backBtn.addEventListener('click', () => {
  if (stack.length > 1) history.back();
  else router.navigate(`/${stack.at(-1)?.split('/')[1] || 'today'}`, { replace: true });
});

const guard = (path) => {
  const { onboarded } = store.state;
  if (path === '/' || path === '') return onboarded ? '/today' : '/welcome';
  if (!onboarded && path !== '/welcome' && path !== '/tools/range-test') return '/welcome';
  if (onboarded && path === '/welcome') return '/today';
  return null;
};

async function onRoute(route, params, mod, path) {
  if (stack.length > 1 && stack.at(-2) === path) stack.pop();
  else if (stack.at(-1) !== path) stack.push(path);

  appEl.replaceChildren();
  appEl.className = route.bleed ? 'bleed' : '';
  appEl.scrollTop = 0;
  setChrome(route.chrome);
  const [, tab = '', sub] = path.split('/');
  for (const a of tabLinks) {
    if (a.dataset.tab === tab) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
  backBtn.hidden = !sub && ROOT_TABS.includes(tab);
  settingsBtn.hidden = path === '/settings' || path === '/welcome';
  titleEl.textContent = route.title ?? '';

  const mine = new Set();
  const ctx = {
    store,
    engine,
    path,
    version: APP_VERSION,
    navigate: (p, opts) => router.navigate(p, opts),
    setTitle: (text) => { titleEl.textContent = text; },
    setChrome,
    keepAwake,
    toast,
    onHide(fn) {
      mine.add(fn);
      hideHandlers.add(fn);
      return () => {
        mine.delete(fn);
        hideHandlers.delete(fn);
      };
    },
  };
  let cleanup = null;
  try {
    cleanup = await mod.mount(appEl, params, ctx);
  } catch (e) {
    console.error(e);
    appEl.append(h('p', { class: 'lede' }, `This screen didn't load: ${e.message}`));
  }
  return () => {
    for (const fn of mine) hideHandlers.delete(fn);
    keepAwake(false);
    if (typeof cleanup === 'function') cleanup();
  };
}

// ---------- Offline support and updates ----------

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  let userAskedToReload = false;
  const offer = (worker) => toast('A new version is ready.', {
    duration: 20000,
    action: { label: 'Reload', onClick: () => { userAskedToReload = true; worker.postMessage('skip-waiting'); } },
  });
  navigator.serviceWorker.register('sw.js').then((reg) => {
    if (reg.waiting && navigator.serviceWorker.controller) offer(reg.waiting);
    reg.addEventListener('updatefound', () => {
      const worker = reg.installing;
      if (!worker) return;
      worker.addEventListener('statechange', () => {
        if (worker.state === 'installed' && navigator.serviceWorker.controller) offer(worker);
      });
    });
  }).catch((e) => console.warn('Offline support is not available here:', e.message));
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (userAskedToReload) location.reload();
  });
  // Ask the browser not to clear saved progress when space runs low.
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
}

const router = createRouter(routes, { guard, onRoute, fallback: '/today' });
window.ovt = { store, engine, router, session: null, version: APP_VERSION };
router.start();
