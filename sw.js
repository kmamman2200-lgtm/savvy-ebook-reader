// Service worker: caches the app shell only (HTML/CSS/JS), NOT book files.
// Books are stored separately in the browser (IndexedDB) by the reader itself.
const CACHE='savvy-reader-v4'; // Phase 06 — three reading modes
const SHELL=['./','index.html','reader.html','epub.html','styles.css','app.js','reader.js','epub.js','reader-shared.js','anti-screenshot.js'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(CACHE).then(c=>c.addAll(SHELL)).catch(()=>{}));self.skipWaiting();});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==CACHE).map(k=>caches.delete(k)))));});
self.addEventListener('fetch',e=>{if(e.request.method!=='GET')return;e.respondWith(caches.match(e.request).then(r=>r||fetch(e.request).catch(()=>caches.match('index.html'))));});
