const CACHE = 'sp-gravity-v16';
const ASSETS = [
  './', './index.html', './styles.css', './manifest.json',
  './presets/scenes.js',
  './engine/scheduler-worker.js', './engine/dsp-worklet.js',
  './engine/auto-mix.js', './engine/drum-engine.js', './engine/bass-synth.js', './engine/smart-dice.js', './engine/space-engine.js', './engine/drone-engine.js',
  './ui/gravity-well.js', './ui/extras.js',
  './assets/icon-192.png', './assets/icon-512.png', './assets/Vazirmatn.woff2'
];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS)));
  self.skipWaiting();
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter((k) => /^sp-gravity-v/.test(k) && k !== CACHE).map(k => caches.delete(k)))));
  self.clients.claim();
});
self.addEventListener('fetch', e => {
  e.respondWith(caches.match(e.request).then(r => r || fetch(e.request)));
});
