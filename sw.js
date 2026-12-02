// Service worker: caches the app shell only (HTML/CSS/JS), NOT book files.
// Books are stored separately in the browser (IndexedDB) by the reader itself.
const CACHE='savvy-reader-v18'; // AMAZING FEATURES (2026-12-02): amazing.js + amazing.css join the shell so the finish celebration, focus mode, goal ring, quote card and offline badge work offline too; prior v17: EPUB reimagination finish (2026-12-02)
const SHELL=['./','index.html','reader.html','epub.html','styles.css','amazing.css','app.js','reader.js','epub.js','reader-shared.js','library-3d.js','anti-screenshot.js','amazing.js','test-books/vocab-savvy-sample.pdf','test-books/vocab-savvy-sample.epub','images/nature-v2/snow-peak-hiker-hero.jpg','images/nature-v2/mountain-lake-dawn.jpg','images/nature-v2/glacier-ice-detail.jpg','images/nature-v2/warm-reading-nature.jpg'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(CACHE).then(c=>c.addAll(SHELL)).catch(()=>{}));self.skipWaiting();});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==CACHE).map(k=>caches.delete(k)))));});
self.addEventListener('fetch',e=>{if(e.request.method!=='GET')return;e.respondWith(caches.match(e.request).then(r=>r||fetch(e.request).catch(()=>caches.match('index.html'))));});
