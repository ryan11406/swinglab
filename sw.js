// Keeps the app itself on the phone so it opens with no signal.
// Change this number whenever any app file changes.
const VERSION = 'swinglab-app-58';
const FILES = ['./', 'index.html', 'style.css', 'app.js', 'overlay.js', 'model.js', 'engine.js', 'checks.js', 'coach.js', 'body.js', 'pose.js', 'media.js', 'mp4.js', 'store.js', 'trends.js', 'charts.js', 'ghost.js', 'drawings.js', 'stickfind.js', 'clubfind.js', 'story.js', 'manifest.webmanifest', 'icon-180.png', 'icon-512.png'];
self.addEventListener('install', (e) => e.waitUntil(caches.open(VERSION).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('swinglab-app-') && k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(VERSION).then((c) => c.match(e.request, { ignoreSearch: true })).then((hit) => hit || fetch(e.request)));
});
