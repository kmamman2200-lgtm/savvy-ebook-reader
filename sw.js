// Service worker: caches the app shell (HTML/CSS/JS), NOT book files.
// Books are stored separately in the browser (IndexedDB) by the reader itself.
//
// OFFLINE FIX (2026-12-02, agent A): the reader libraries are SELF-HOSTED
// under vendor/ (pdf.js 3.11.174, JSZip 3.10.1, ePub.js 0.3.93 — the exact
// versions the pages used from CDNs) and are part of the precached shell,
// so a fresh profile can load once online, go offline, and still open a
// saved PDF and a saved EPUB. No CDN dependency remains at runtime.
// The fetch handler NEVER serves index.html for a failed .js request:
// a failed script gets an empty 504 JavaScript response instead, and
// only a failed navigation falls back to index.html.
const CACHE = 'savvy-reader-v26'; // v26: stronger screenshot protection — instant focus blank, tightened capture shortcuts (modifier required, PrintScreen keyup), 3s clipboard clearing, getDisplayMedia blur+guard, per-device forensic tile (canvas-baked / overlay / Smart background), honest guard copy; v25 content otherwise unchanged
const SHELL = ['./', 'index.html', 'reader.html', 'epub.html', 'styles.css', 'amazing.css', 'app.js', 'reader.js', 'epub.js', 'reader-shared.js', 'library-3d.js', 'anti-screenshot.js', 'share.js', 'amazing.js',
  'vendor/pdf.min.js', 'vendor/pdf.worker.min.js', 'vendor/jszip.min.js', 'vendor/epub.min.js',
  'fonts/kalpurush.ttf',
  'test-books/vocab-savvy-sample.pdf', 'test-books/vocab-savvy-sample.epub',
  'images/nature-v2/snow-peak-hiker-hero.jpg', 'images/nature-v2/mountain-lake-dawn.jpg', 'images/nature-v2/glacier-ice-detail.jpg', 'images/nature-v2/warm-reading-nature.jpg',
  'images/leaf-pattern.svg', 'images/og/og-home.jpg', 'images/og/og-reader.jpg'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).catch(() => {})); self.skipWaiting(); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  var url = new URL(e.request.url);
  var isSameOrigin = url.origin === self.location.origin;
  var isJS = url.pathname.endsWith('.js');
  var isNav = e.request.mode === 'navigate';
  e.respondWith(caches.match(e.request).then(function (cached) {
    if (cached) return cached;
    return fetch(e.request).then(function (res) {
      // Runtime-cache successful same-origin responses (e.g. a sample
      // book or image fetched after install) for the next offline visit.
      if (isSameOrigin && res && res.ok) {
        var copy = res.clone();
        caches.open(CACHE).then(function (c) { c.put(e.request, copy); }).catch(function () {});
      }
      return res;
    }).catch(function () {
      // Offline and not cached. A script must never receive index.html
      // (HTML parsed as JS breaks the whole reader); answer with an
      // empty, valid JavaScript response instead. Only a page navigation
      // falls back to the home page; anything else gets an empty 504.
      if (isJS) return new Response('/* SAVVY reader: this script is unavailable offline. */\n', { status: 504, headers: { 'Content-Type': 'application/javascript' } });
      if (isNav) return caches.match('index.html');
      return new Response('', { status: 504 });
    });
  }));
});
