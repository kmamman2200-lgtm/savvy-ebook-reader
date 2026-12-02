// Service worker: caches the app shell only (HTML/CSS/JS), NOT book files.
// Books are stored separately in the browser (IndexedDB) by the reader itself.
const CACHE='savvy-reader-v15'; // Reader reimagination (2026-12-02): slim whisper toolbar, single-page Smart Reading, quiet progress, physical flipbook, designed empty states, Vocab Savvy real sample excerpt — reader.html + reader.js + epub.html + epub.js + styles.css + reader-shared.js + library-3d.js + sample files
const SHELL=['./','index.html','reader.html','epub.html','styles.css','app.js','reader.js','epub.js','reader-shared.js','library-3d.js','anti-screenshot.js','images/nature-v2/green-hill-valley-reader.jpg','images/nature-v2/snow-peak-hiker-hero.jpg','images/nature-v2/mountain-lake-dawn.jpg','images/nature-v2/glacier-ice-detail.jpg','images/nature-v2/warm-reading-nature.jpg'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(CACHE).then(c=>c.addAll(SHELL)).catch(()=>{}));self.skipWaiting();});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==CACHE).map(k=>caches.delete(k)))));});
self.addEventListener('fetch',e=>{if(e.request.method!=='GET')return;e.respondWith(caches.match(e.request).then(r=>r||fetch(e.request).catch(()=>caches.match('index.html'))));});
