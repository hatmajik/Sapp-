// Service worker: caches every app file on install so the app opens and
// works offline. When you change any file, bump VERSION here and
// APP_VERSION in main.js (the tests check they match); the app then offers
// "Reload" to switch to the new version.

const VERSION = '1.0.1';
const CACHE = `ovt-${VERSION}`;
const ASSETS = [
  './',
  'index.html',
  'styles.css',
  'manifest.webmanifest',
  'icon.svg',
  'icon-180.png',
  'icon-192.png',
  'icon-512.png',
  'icon-maskable-512.png',
  'main.js',
  'router.js',
  'ui.js',
  'store.js',
  'music.js',
  'pitch.js',
  'drills.js',
  'scoring.js',
  'coach.js',
  'midi.js',
  'wav.js',
  'analysis.js',
  'audio.js',
  'input-tap.worklet.js',
  'listen.js',
  'mic-panel.js',
  'session.js',
  'pianoroll.js',
  'keyboard.js',
  'charts.js',
  'recordings-db.js',
  'screen-onboarding.js',
  'screen-settings.js',
  'screen-today.js',
  'screen-train.js',
  'screen-drill.js',
  'screen-tools.js',
  'screen-monitor.js',
  'screen-piano.js',
  'screen-range-test.js',
  'screen-pitch-test.js',
  'screen-sustain.js',
  'screen-recorder.js',
  'screen-my-drills.js',
  'screen-progress.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(ASSETS)));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('ovt-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then((hit) => hit || fetch(req).then((res) => {
      if (res.ok && res.type === 'basic') {
        const copy = res.clone();
        caches.open(CACHE).then((cache) => cache.put(req, copy));
      }
      return res;
    }).catch(() => (req.mode === 'navigate' ? caches.match('index.html') : Response.error()))),
  );
});

self.addEventListener('message', (event) => {
  if (event.data === 'skip-waiting') self.skipWaiting();
});
