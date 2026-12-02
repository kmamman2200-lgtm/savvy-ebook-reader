// SAVVY Reader — shared helpers for PDF + EPUB readers (Phase 06).
// Local-browser only: prefs, progress, bookmarks, highlights and notes are
// stored in localStorage / IndexedDB on this device. No server, no sync.
(function (global) {
  'use strict';
  var PREF_KEY = 'savvyReaderPrefs.v1';
  var DEFAULT_PREFS = {
    fontSize: 18, lineHeight: 1.7, margins: 24, paraSpacing: 12,
    font: 'serif', theme: 'light', sound: false, mode: 'smart',
    zoomPct: 100 // EPUB zoom (agent A, 2026-12-02): percent, 50–200, step 10
  };
  // Immersion — comfort presets: one tap sets font size, line height,
  // margins and paragraph spacing together (all inside the slider ranges).
  var READING_PRESETS = {
    comfortable: { fontSize: 18, lineHeight: 1.7, margins: 24, paraSpacing: 12 },
    compact: { fontSize: 16, lineHeight: 1.5, margins: 12, paraSpacing: 8 },
    relaxed: { fontSize: 21, lineHeight: 2.0, margins: 40, paraSpacing: 16 }
  };
  function clampNum(v, min, max, fallback) {
    var n = Number(v);
    return isNaN(n) ? fallback : Math.min(max, Math.max(min, n));
  }
  function loadPrefs() {
    try {
      var p = JSON.parse(localStorage.getItem(PREF_KEY) || '{}');
      var merged = Object.assign({}, DEFAULT_PREFS, p);
      // Validate: a stale or hand-edited stored value must never break
      // the reading view (e.g. a 200px font or an unknown theme).
      merged.fontSize = clampNum(merged.fontSize, 14, 28, DEFAULT_PREFS.fontSize);
      merged.lineHeight = clampNum(merged.lineHeight, 1.3, 2.2, DEFAULT_PREFS.lineHeight);
      merged.margins = clampNum(merged.margins, 8, 64, DEFAULT_PREFS.margins);
      merged.paraSpacing = clampNum(merged.paraSpacing, 4, 24, DEFAULT_PREFS.paraSpacing);
      merged.zoomPct = clampNum(merged.zoomPct, 50, 200, DEFAULT_PREFS.zoomPct);
      if (['light', 'paper', 'sepia', 'dark'].indexOf(merged.theme) < 0) merged.theme = 'light';
      if (['serif', 'sans'].indexOf(merged.font) < 0) merged.font = 'serif';
      if (['smart', 'original', 'flipbook'].indexOf(merged.mode) < 0) merged.mode = 'smart';
      merged.sound = !!merged.sound;
      return merged;
    } catch (e) { return Object.assign({}, DEFAULT_PREFS); }
  }
  function presetFor(p) {
    for (var id in READING_PRESETS) {
      var pr = READING_PRESETS[id];
      if (p.fontSize === pr.fontSize && p.lineHeight === pr.lineHeight &&
          p.margins === pr.margins && p.paraSpacing === pr.paraSpacing) return id;
    }
    return null;
  }
  // Milestone words for a REAL percent (page / total). Nothing invented:
  // the percent is always computed from the book's actual pages.
  function milestoneFor(pct) {
    if (pct >= 100) return 'Finished — you read the whole book.';
    if (pct >= 75) return 'Three quarters through — nearly there.';
    if (pct >= 50) return 'Halfway through — nice, steady reading.';
    if (pct >= 25) return 'A quarter in — you have made a good start.';
    return '';
  }
  // Quiet progress label: "1 of 3". Nothing chatty, no milestones.
  function progressLabel(pct, page, total) {
    return page + ' of ' + total;
  }
  function savePrefs(p) {
    try { localStorage.setItem(PREF_KEY, JSON.stringify(p)); } catch (e) {}
  }
  function keyFor(bookId, kind) { return 'savvyReader:' + kind + ':' + bookId; }
  function loadList(bookId, kind) {
    try { return JSON.parse(localStorage.getItem(keyFor(bookId, kind)) || '[]'); } catch (e) { return []; }
  }
  function saveList(bookId, kind, list) {
    try { localStorage.setItem(keyFor(bookId, kind), JSON.stringify(list)); } catch (e) {}
  }
  function saveProgress(bookId, pos) {
    try { localStorage.setItem(keyFor(bookId, 'progress'), JSON.stringify(pos)); } catch (e) {}
    // A real progress save is a real reading day: record it for the
    // streak (device-local, see below). One day per calendar day, however
    // many pages. Both the PDF reader and the EPUB reader call this
    // shared function, so both count — honestly, from real reading only.
    recordReadingDay();
  }
  function loadProgress(bookId) {
    try { return JSON.parse(localStorage.getItem(keyFor(bookId, 'progress')) || 'null'); } catch (e) { return null; }
  }
  // ---- Engagement loops: reading days / streaks (honest, local only) ----
  // A "reading day" is recorded ONLY here, on a real progress save. No
  // day, streak or count is ever invented: with no recorded days the
  // streak is 0 and the home page says so plainly.
  var DAYS_KEY = 'savvyReader:reading-days.v1';
  function localDay(d) {
    function p(n) { return (n < 10 ? '0' : '') + n; }
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
  }
  function getReadingDays() {
    try {
      var parsed = JSON.parse(localStorage.getItem(DAYS_KEY) || '[]');
      if (!Array.isArray(parsed)) return [];
      var out = [], seen = {};
      for (var i = 0; i < parsed.length; i++) {
        var s = parsed[i];
        if (typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !seen[s]) { seen[s] = true; out.push(s); }
      }
      return out.sort();
    } catch (e) { return []; }
  }
  function recordReadingDay(when) {
    try {
      var days = getReadingDays();
      var today = localDay(when || new Date());
      if (days.indexOf(today) === -1) {
        days.push(today);
        days.sort();
        localStorage.setItem(DAYS_KEY, JSON.stringify(days.slice(-365)));
      }
    } catch (e) {}
  }
  // Consecutive days ending today — or yesterday, if today has no reading
  // yet (a reader who read yesterday is still "on a streak" this morning).
  // Neither today nor yesterday read means the streak is 0.
  function currentStreak(days, now) {
    days = days || getReadingDays();
    var set = {};
    for (var i = 0; i < days.length; i++) set[days[i]] = true;
    var cur = now || new Date();
    cur = new Date(cur.getFullYear(), cur.getMonth(), cur.getDate());
    if (!set[localDay(cur)]) cur.setDate(cur.getDate() - 1);
    var streak = 0;
    while (set[localDay(cur)]) { streak++; cur.setDate(cur.getDate() - 1); }
    return streak;
  }
  // The Monday-to-Sunday week containing today, with real read flags.
  function weekDays(days, now) {
    days = days || getReadingDays();
    var set = {};
    for (var i = 0; i < days.length; i++) set[days[i]] = true;
    var labels = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    var t = now || new Date();
    var today = new Date(t.getFullYear(), t.getMonth(), t.getDate());
    var monday = new Date(today);
    monday.setDate(today.getDate() - ((today.getDay() + 6) % 7));
    var out = [];
    for (var i = 0; i < 7; i++) {
      var d = new Date(monday);
      d.setDate(monday.getDate() + i);
      var date = localDay(d);
      out.push({ date: date, label: labels[i], read: !!set[date] });
    }
    return out;
  }
  // ---- Engagement loops: collections (reader-made shelves, local only) ----
  // A collection is a named shelf of the reader's own saved books, created
  // by the reader on this device. Nothing is pre-filled or suggested.
  var COLLECTIONS_KEY = 'savvyReaderCollections.v1';
  function loadCollections() {
    try {
      var parsed = JSON.parse(localStorage.getItem(COLLECTIONS_KEY) || '[]');
      if (!Array.isArray(parsed)) return [];
      return parsed.filter(function (c) { return c && typeof c.id === 'string' && typeof c.name === 'string' && Array.isArray(c.books); });
    } catch (e) { return []; }
  }
  function saveCollections(list) {
    try { localStorage.setItem(COLLECTIONS_KEY, JSON.stringify(list)); } catch (e) {}
  }
  function createCollection(name) {
    var clean = String(name || '').trim().slice(0, 60);
    if (!clean) return null;
    var list = loadCollections();
    for (var i = 0; i < list.length; i++) if (list[i].name.toLowerCase() === clean.toLowerCase()) return null;
    var col = { id: 'col-' + Date.now(), name: clean, createdAt: new Date().toISOString(), books: [] };
    list.push(col);
    saveCollections(list);
    return col;
  }
  function deleteCollection(id) {
    saveCollections(loadCollections().filter(function (c) { return c.id !== id; }));
  }
  function addBookToCollection(id, book) {
    var list = loadCollections();
    for (var i = 0; i < list.length; i++) {
      if (list[i].id !== id) continue;
      for (var j = 0; j < list[i].books.length; j++) if (list[i].books[j].bookId === book.bookId) return false;
      list[i].books.unshift({ bookId: book.bookId, name: book.name || '', addedAt: new Date().toISOString() });
      saveCollections(list);
      return true;
    }
    return false;
  }
  function removeBookFromCollection(id, bookId) {
    var list = loadCollections();
    for (var i = 0; i < list.length; i++) {
      if (list[i].id !== id) continue;
      list[i].books = list[i].books.filter(function (b) { return b.bookId !== bookId; });
      saveCollections(list);
      return;
    }
  }
  // Legacy PDF key (savvyLastPage:<id>) — still honoured on first load.
  function legacyPage(bookId) {
    var v = parseInt(localStorage.getItem('savvyLastPage:' + bookId) || '1', 10);
    return isNaN(v) ? 1 : v;
  }
  function watermarkText() {
    var n = localStorage.getItem('savvyReaderName') || '';
    var e = localStorage.getItem('savvyReaderEmail') || '';
    return [n, e].filter(Boolean).join(' • ') || 'SAVVY Publications';
  }
  // ---- Per-device forensic id (2026-12-03, screenshot protection) ----
  // The demo has no accounts, so no name/email may ever be stamped on a
  // page as a trace mark. Instead each browser gets one random id, stored
  // only in this browser's localStorage, never sent anywhere. Pages carry
  // only a short non-reversible code derived from it (cyrb53, base36),
  // e.g. "SV-7KQ2XA" — enough to match a leaked screenshot to a device,
  // and the raw id never leaves the device. anti-screenshot.js uses the
  // same key + algorithm (it loads before this file), so the code agrees.
  function getOrCreateDeviceId() {
    try {
      var id = localStorage.getItem('savvyDeviceId.v1');
      if (!id) {
        var buf = new Uint8Array(10);
        if (window.crypto && crypto.getRandomValues) crypto.getRandomValues(buf);
        else for (var i = 0; i < buf.length; i++) buf[i] = Math.floor(Math.random() * 256);
        id = Array.prototype.map.call(buf, function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
        localStorage.setItem('savvyDeviceId.v1', id);
      }
      return id;
    } catch (e) { return 'local'; }
  }
  function deviceCode() {
    var id = getOrCreateDeviceId();
    var h1 = 0xdeadbeef, h2 = 0x41c6ce57;
    for (var i = 0; i < id.length; i++) {
      var ch = id.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761);
      h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    var s = (h2 >>> 0).toString(36).toUpperCase();
    while (s.length < 6) s = '0' + s;
    return 'SV-' + s.slice(0, 6);
  }
  function fillWatermark() {
    var t = watermarkText();
    var el = document.getElementById('watermarkText');
    if (el) el.textContent = t;
    var tiles = document.getElementById('watermarkTiles');
    if (tiles) tiles.innerHTML = Array(12).fill('<span>' + t.replace(/</g, '&lt;') + '</span>').join('');
    var ov = document.getElementById('epubWatermark');
    if (ov) ov.textContent = t;
    // Every other footer mark on the page (PDF Smart Reading's per-page
    // mark, the PDF Flipbook mark) carries the same text, so the
    // "watermarked on every page" promise holds in every mode.
    // textContent (not innerHTML) — a name is never parsed as HTML.
    try {
      document.querySelectorAll('.js-watermark-text').forEach(function (s) { s.textContent = t; });
    } catch (e) {}
  }
  // ---- Upload staleness (audit fix 6): content hash ---------------------
  // Dedup by name+size alone returns the OLD bytes when a file is
  // re-uploaded after being edited. A content hash tells the two apart:
  // same hash = the same file, re-use the id; different hash = new
  // content, replace the stored bytes under the same id. SHA-256 when
  // available; a sampled FNV-1a fallback where crypto.subtle is not
  // (plain http / old browsers) — still far stronger than name+size.
  function contentHash(data) {
    try {
      var bytes = data instanceof ArrayBuffer ? new Uint8Array(data) : data;
      if (typeof crypto !== 'undefined' && crypto.subtle && crypto.subtle.digest) {
        return crypto.subtle.digest('SHA-256', bytes).then(function (d) {
          var h = '', v = new Uint8Array(d);
          for (var i = 0; i < v.length; i++) h += ('0' + v[i].toString(16)).slice(-2);
          return 'sha256-' + h;
        });
      }
    } catch (e) {}
    return Promise.resolve(fallbackHash(data));
  }
  function fallbackHash(data) {
    try {
      var bytes = data instanceof ArrayBuffer ? new Uint8Array(data) : new Uint8Array(data);
      var h = 0x811c9dc5, step = Math.max(1, Math.floor(bytes.length / 4096));
      for (var i = 0; i < bytes.length; i += step) {
        h ^= bytes[i]; h = Math.imul(h, 0x01000193) >>> 0;
      }
      return 'fnv1a-' + bytes.length + '-' + h.toString(16);
    } catch (e) { return null; }
  }
  // ---- Reading-area language (audit fix 8) ------------------------------
  // The reading area's lang must come from the book, never a hardcoded
  // 'bn': an English book read with Bangla pronunciation rules is a
  // screen-reader failure. detectBookLang counts real letters in a
  // text sample — Bengali (U+0980–U+09FF) vs Latin. Mixed books take
  // the majority script; too little text to tell returns null, and the
  // caller then leaves lang unset (inherits the page's lang="en")
  // rather than guessing. normalizeLangCode does the same job for an
  // EPUB's dc:language metadata value ('en', 'eng', 'bn', 'ben', …).
  function detectBookLang(text) {
    try {
      var s = String(text || '');
      if (!s) return null;
      var bn = 0, lat = 0;
      for (var i = 0; i < s.length; i++) {
        var c = s.charCodeAt(i);
        if (c >= 0x0980 && c <= 0x09FF) bn++;
        else if ((c >= 65 && c <= 90) || (c >= 97 && c <= 122)) lat++;
      }
      if (bn + lat < 40) return null; // too little text to tell
      if (bn > lat) return 'bn';
      if (lat > bn) return 'en';
      return null;
    } catch (e) { return null; }
  }
  function normalizeLangCode(code) {
    try {
      var c = String(code || '').trim().toLowerCase().split(/[-_]/)[0];
      if (!c) return null;
      if (c === 'bn' || c === 'ben' || c === 'bangla' || c === 'bengali') return 'bn';
      if (c === 'en' || c === 'eng' || c === 'english') return 'en';
      if (/^[a-z]{2,3}$/.test(c)) return c.slice(0, 2);
      return null;
    } catch (e) { return null; }
  }
  function applyBookLang(el, lang) {
    if (!el) return;
    if (lang) el.setAttribute('lang', lang);
    else el.removeAttribute('lang'); // unknown: inherit the page lang, never guess
  }
  function openDB() {
    return new Promise(function (res, rej) {
      var r = indexedDB.open('savvy-reader', 1);
      r.onupgradeneeded = function () { r.result.createObjectStore('books', { keyPath: 'id' }); };
      r.onsuccess = function () { res(r.result); };
      r.onerror = function () { rej(r.error); };
    });
  }
  // C1: ONE canonical id namespace for every entry point (home upload and
  // in-reader upload). The in-reader picker used to invent a throwaway
  // 'local-<filename>' id and never saved the file at all, so progress and
  // highlights split or vanished depending on where the book was opened.
  // saveBookFile stores the file under 'book-<Date.now()>' and re-uses the
  // saved id when the same file is uploaded again. AUDIT FIX 6: "the same
  // file" means the same CONTENT, not just the same name+size — a
  // re-upload with different bytes (same name+size, edited content)
  // replaces the stored bytes under the same id (version bumped, savedAt
  // refreshed) so the reader opens the NEW file; only a byte-identical
  // re-upload re-uses the stored record untouched. Records saved before
  // hashes existed have no hash, so their first re-upload always replaces
  // (self-healing) and every later one is hash-checked.
  function saveBookFile(name, format, data, size) {
    return contentHash(data).then(function (hash) {
      return openDB().then(function (db) {
        return new Promise(function (res, rej) {
          var getAll = db.transaction('books', 'readonly').objectStore('books').getAll();
          getAll.onsuccess = function () {
            var list = getAll.result || [], found = null;
            for (var i = 0; i < list.length; i++) {
              if (list[i].name === name && list[i].size === size) { found = list[i]; break; }
            }
            if (found && hash && found.hash === hash) { res(found.id); return; }
            var tx = db.transaction('books', 'readwrite');
            if (found) {
              // Same name+size, different content: replace the bytes.
              var updated = Object.assign({}, found, { format: format, data: data, hash: hash, version: (found.version || 1) + 1, savedAt: new Date().toISOString() });
              tx.objectStore('books').put(updated);
              tx.oncomplete = function () { res(found.id); };
            } else {
              var id = 'book-' + Date.now();
              tx.objectStore('books').put({ id: id, name: name, format: format, size: size, data: data, hash: hash, version: 1, savedAt: new Date().toISOString() });
              tx.oncomplete = function () { res(id); };
            }
            tx.onerror = function () { rej(tx.error); };
          };
          getAll.onerror = function () { rej(getAll.error); };
        });
      });
    });
  }
  // C1/M10: adopt state saved under the old 'local-<filename>' id. If
  // progress/bookmarks/highlights/notes exist under the legacy id and none
  // exists yet under the canonical id, carry them over (never overwriting
  // newer canonical state).
  function adoptLegacyState(bookId, name) {
    if (!name) return;
    var legacy = 'local-' + name;
    if (legacy === bookId) return;
    ['progress', 'bookmarks', 'highlights', 'notes'].forEach(function (kind) {
      try {
        var target = localStorage.getItem(keyFor(bookId, kind));
        var old = localStorage.getItem(keyFor(legacy, kind));
        if (old !== null && (target === null || target === '[]' || target === 'null')) {
          localStorage.setItem(keyFor(bookId, kind), old);
        }
      } catch (e) {}
    });
    try {
      var lp = localStorage.getItem('savvyLastPage:' + legacy);
      if (lp !== null && localStorage.getItem('savvyLastPage:' + bookId) === null) {
        localStorage.setItem('savvyLastPage:' + bookId, lp);
      }
    } catch (e) {}
  }
  function loadSavedBook(id) {
    return openDB().then(function (db) {
      return new Promise(function (res, rej) {
        var r = db.transaction('books', 'readonly').objectStore('books').get(id);
        r.onsuccess = function () { res(r.result || null); };
        r.onerror = function () { rej(r.error); };
      });
    });
  }
  function escapeHtml(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function reducedMotion() {
    return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }
  // Subtle page-turn sound, OFF by default. Generated with WebAudio — no file.
  var audioCtx = null;
  function playTurnSound() {
    try {
      audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === 'suspended') audioCtx.resume();
      var dur = 0.12, buf = audioCtx.createBuffer(1, audioCtx.sampleRate * dur, audioCtx.sampleRate);
      var d = buf.getChannelData(0);
      for (var i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) * 0.25;
      var src = audioCtx.createBufferSource(); src.buffer = buf;
      var f = audioCtx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1800;
      src.connect(f); f.connect(audioCtx.destination); src.start();
    } catch (e) {}
  }
  // ---- Toast (micro-interactions, 2026-12-02) -------------------------
  // Small confirmation for a real action ("Bookmarked page 4",
  // "Saved in this browser"). One toast at a time, fixed bottom-centre,
  // role="status" so screen readers announce it. Slides up + fades in
  // (transform/opacity only, 250ms); auto-dismisses after ~3.2s with a
  // 200ms exit. All motion is off under prefers-reduced-motion via the
  // global kill-switch in styles.css. No fake data: call it only after
  // the action really succeeded.
  var toastEl = null, toastHide = null, toastClear = null;
  function showToast(msg, kind) {
    if (!msg) return;
    try {
      if (!toastEl) {
        toastEl = document.createElement('div');
        toastEl.setAttribute('role', 'status');
        toastEl.setAttribute('aria-live', 'polite');
        document.body.appendChild(toastEl);
      }
      clearTimeout(toastHide); clearTimeout(toastClear);
      toastEl.className = 'toast' + (kind === 'success' ? ' toast--success' : '');
      toastEl.innerHTML = '';
      if (kind === 'success') {
        var check = document.createElement('span');
        check.className = 'toast-check'; check.setAttribute('aria-hidden', 'true');
        toastEl.appendChild(check);
      }
      toastEl.appendChild(document.createTextNode(msg));
      toastHide = setTimeout(function () {
        toastEl.classList.add('toast--leaving');
        toastClear = setTimeout(function () { if (toastEl) { toastEl.className = ''; toastEl.innerHTML = ''; } }, 220);
      }, 3200);
    } catch (e) {}
  }
  // ---- Fullscreen (fixed 2026-12-02; failure UX fixed 2026-12-02) ---------
  // Root cause of the old silent no-op: the button called
  // stage.requestFullscreen() with no vendor fallback, no promise
  // handling and no fullscreenchange listener. In any tab where the API
  // is blocked (embedded webview / iframe without allowfullscreen, older
  // Safari) the returned promise rejects unhandled and the button
  // visibly does nothing; the label never changed and nothing
  // re-rendered. These helpers centralise the vendor fallbacks and
  // always return a promise, so callers can show a plain message
  // instead of failing silently.
  // 2026-12-02 failure-UX fix: the first version swallowed the real
  // error (.catch with no error argument) and showed the SAME
  // "blocked in this tab" message for EVERY failure — a permission /
  // embed block, an old browser with no fullscreen API, and a
  // transient hiccup all looked identical, with no retry. Now every
  // rejection carries a kind ('blocked' | 'unsupported' |
  // 'transient'), callers try the documentElement fallback ONCE for a
  // transient failure only, and the message says what actually
  // happened. A real permission / embed block is never retried — it
  // would fail the same way and only flash the message twice. There
  // is deliberately NO timed retry: requestFullscreen consumes the
  // tap's transient user activation, so a setTimeout retry runs with
  // no activation left and can only fail with "Permissions check
  // failed". The retry for a transient failure is a fresh tap by the
  // user, which brings fresh activation.
  function fullscreenElement() {
    return document.fullscreenElement || document.webkitFullscreenElement ||
      document.mozFullScreenElement || document.msFullscreenElement || null;
  }
  function isFullscreen() { return !!fullscreenElement(); }
  // Classify a fullscreen failure. 'blocked' = this tab / browser /
  // embed genuinely does not allow fullscreen here (iframe without
  // allowfullscreen, webview, Permissions-Policy, user setting):
  // document.fullscreenEnabled is false, or the browser refused with
  // a security error. 'unsupported' = the browser has no fullscreen
  // API at all. 'gesture' = the tap did not reach the browser as a
  // user gesture (Chrome reports this as a TypeError, NOT a
  // SecurityError — the old code misread it as 'transient' and
  // retried a request that could never succeed from that tap).
  // Anything else (a request racing an exit, a hiccup) is
  // 'transient' and worth one retry.
  // 'Permissions check failed' is Chromium's no-activation error:
  // RequestFullscreenConditionsNotMet returns it when
  // AllowedToRequestFullscreen(document) is false, i.e. when there
  // is no TRANSIENT user activation (LocalFrame::
  // HasTransientUserActivation). A requestFullscreen call CONSUMES
  // the activation, so any later attempt from the same tap — a
  // deferred retry or a fallback issued after the first attempt —
  // has no activation left and fails with exactly this error. It is
  // therefore a 'gesture' failure, not a 'transient' one, and must
  // never be retried from the same tap.
  function fullscreenFailureKind(err) {
    if (err && err.kind) return err.kind;
    if (typeof document.fullscreenEnabled !== 'undefined' && document.fullscreenEnabled === false) return 'blocked';
    var name = (err && err.name) || '';
    var msg = (err && err.message) || '';
    if (/permissions check failed/i.test(msg)) return 'gesture';
    if (name === 'SecurityError' || name === 'NotAllowedError') return 'blocked';
    if (name === 'NotSupportedError' || /not supported|unsupported/i.test(msg)) return 'unsupported';
    if (name === 'TypeError' && /user gesture|gesture|activation/i.test(msg)) return 'gesture';
    return 'transient';
  }
  // Plain words per kind: the status line says the cause and the next
  // step; the toast is the short version of the same. 'blocked' says
  // plainly that this tab/browser blocked it and to try a normal tab.
  // FIX AGENT G (2026-12-02): the old transient text — "tap Fullscreen
  // again" — was useless when tapping again failed the same way, and
  // the real error (name + message) was thrown away before any human
  // could see it. Now the status line ALWAYS carries the browser's own
  // reason (when there is one), and no message tells the reader to
  // "tap again" as the only remedy: F11 is named every time, and the
  // failure is also logged to the console so the next inspection can
  // read the exact error instead of guessing.
  // FIX AGENT H (2026-12-02): the full reason (name + message) used
  // to go ONLY to the status line — which is visually clipped to 1px
  // while reading (body.is-reading #readerStatus) — while the VISIBLE
  // toast carried only the short generic text. The user saw "did not
  // start" with no reason, and only an inspection reading
  // textContent/console could find the cause. The toast now carries
  // the same short reason, so the visible message says what happened.
  function fullscreenFailureText(kind, err) {
    var detail = '';
    var shortDetail = '';
    if (err) {
      var d = ((err.name || '') ? err.name + ': ' : '') + (err.message || '');
      if (d) { detail = ' (' + d.slice(0, 140) + ')'; shortDetail = ' (' + d.slice(0, 90) + ')'; }
    }
    if (kind === 'blocked') return {
      status: 'Fullscreen is blocked in this tab — this tab or browser does not allow fullscreen here.' + detail + ' Open the reader directly in a normal browser tab and try again, or press F11 for a full-screen window.',
      toast: 'Fullscreen is blocked in this tab.' + shortDetail + ' Try a normal browser tab, or press F11.'
    };
    if (kind === 'unsupported') return {
      status: 'This browser does not support fullscreen for the reader.' + detail + ' Press F11 for a full-screen window instead.',
      toast: 'This browser does not support fullscreen.' + shortDetail + ' Press F11 instead.'
    };
    if (kind === 'gesture') return {
      status: 'Fullscreen did not start — this tap did not reach the browser as a user gesture.' + detail + ' Tap the Fullscreen button directly (not through an overlay or a second tap), or press F11 for a full-screen window.',
      toast: 'That tap was not counted as a user gesture.' + shortDetail + ' Tap Fullscreen directly, or press F11.'
    };
    return {
      status: 'Fullscreen did not start.' + detail + ' Tap Fullscreen again — the browser may still have been leaving fullscreen — or press F11 for a full-screen window.',
      toast: 'Fullscreen did not start.' + shortDetail + ' Tap Fullscreen again, or press F11.'
    };
  }
  function fullscreenError(message, kind) {
    var e = new Error(message);
    e.kind = kind;
    return e;
  }
  function requestFullscreenEl(el) {
    if (!el) return Promise.reject(fullscreenError('no element', 'transient'));
    // Up-front check: when the document is not allowed fullscreen at
    // all (embedded tab / iframe without allowfullscreen), say so
    // straight away instead of letting the request reject opaquely.
    if (typeof document.fullscreenEnabled !== 'undefined' && document.fullscreenEnabled === false) {
      return Promise.reject(fullscreenError('fullscreen disabled in this document', 'blocked'));
    }
    var fn = el.requestFullscreen || el.webkitRequestFullscreen ||
      el.mozRequestFullScreen || el.msRequestFullscreen;
    if (!fn) return Promise.reject(fullscreenError('unsupported', 'unsupported'));
    try {
      var r = fn.call(el);
      if (r && typeof r.catch === 'function') {
        return r.catch(function (e) { e.kind = fullscreenFailureKind(e); throw e; });
      }
      return Promise.resolve();
    } catch (e) {
      e.kind = fullscreenFailureKind(e);
      return Promise.reject(e);
    }
  }
  function exitFullscreenDoc() {
    var fn = document.exitFullscreen || document.webkitExitFullscreen ||
      document.mozCancelFullScreen || document.msExitFullscreen;
    if (!fn) return Promise.resolve();
    try {
      var r = fn.call(document);
      return (r && typeof r.catch === 'function') ? r : Promise.resolve();
    } catch (e) { return Promise.reject(e); }
  }
  // ---- Fullscreen re-entry (rewritten 2026-12-03: synchronous-in-gesture) ----
  // Chromium facts (third_party/blink/renderer/core/fullscreen/
  // fullscreen.cc): "TypeError: Permissions check failed" comes from
  // RequestFullscreenConditionsNotMet when AllowedToRequestFullscreen
  // (document) is false, and that is true only with TRANSIENT user
  // activation (LocalFrame::HasTransientUserActivation). Per the
  // Fullscreen spec a requestFullscreen call CONSUMES the activation.
  // So the request MUST be issued synchronously inside the tap's
  // click handler — there is NO setTimeout anywhere in this request
  // path. The old design defeated itself: it deferred the request up
  // to 600ms after an exit ("exit-settle wait") and retried transient
  // failures after 150ms — both ran outside the tap's activation,
  // after the first attempt had already consumed it, so they could
  // only fail with "Permissions check failed". The fallback made it
  // worse: the shell request consumed the activation, then the
  // documentElement fallback ran with no activation left and failed
  // identically, masking the shell's real error. Chromium also has a
  // race fix (crbug 556640930, State::kReenteringFullscreen) for
  // requests issued while an exit is still in flight; the old
  // deferral made such requests MORE likely, not less. No exit
  // timestamp is kept any more: the toggleFullscreen callers in
  // reader.js/epub.js already guard with S.isFullscreen() — while an
  // exit is still settling, document.fullscreenElement is still set,
  // so a tap calls exit again instead of requesting — no exit-race
  // request can be issued from the button.
  // Flow: request the shell immediately. On success, done. On
  // failure, try document.documentElement ONCE and ONLY if the shell
  // error kind is 'transient' — a 'gesture'/'blocked'/'unsupported'
  // shell failure cannot be fixed by the fallback. If the fallback
  // also fails, report the SHELL's error (the real attempt), not the
  // fallback's. onFailure is called exactly once, on failure only.
  function requestFullscreenWithRetry(el, onFailure) {
    if (!el) {
      if (onFailure) onFailure(fullscreenError('no element', 'transient'), 'transient');
      return;
    }
    function fail(err) {
      var kind = fullscreenFailureKind(err);
      try {
        if (typeof console !== 'undefined' && console.warn) {
          var ua = (typeof navigator !== 'undefined' && navigator.userActivation) || null;
          console.warn('[SAVVY fullscreen] request failed:', err && err.name, err && err.message,
            'userActivation:', ua ? ('isActive=' + ua.isActive + ' hasBeenActive=' + ua.hasBeenActive) : 'n/a',
            'hasFocus:', (typeof document.hasFocus === 'function') ? document.hasFocus() : 'n/a',
            'fullscreenEnabled:', document.fullscreenEnabled);
        }
      } catch (e) {}
      if (onFailure) onFailure(err, kind);
    }
    // Synchronous-in-gesture: issue the shell request NOW, in the
    // caller's click handler, while the tap's transient activation
    // is still live. No setTimeout anywhere below.
    requestFullscreenEl(el).then(function () {}, function (shellErr) {
      if (fullscreenFailureKind(shellErr) !== 'transient' || el === document.documentElement) { fail(shellErr); return; }
      requestFullscreenEl(document.documentElement).then(function () {}, function () { fail(shellErr); });
    });
  }
  // ---- Pinch-to-zoom (fix agent G, 2026-12-02) ------------------------
  // A real two-finger pinch, built on Touch Events (not Pointer
  // Events): with touch-action:pan-y the browser may take over a
  // two-finger gesture for its own page pinch-zoom and fire
  // pointercancel before the moves arrive, so the pointer-based turn
  // handlers can never see a pinch. A non-passive touchmove handler
  // that calls preventDefault() ONLY while two touches are down owns
  // the gesture on iOS Safari and Chrome/Android; a single finger is
  // never prevented, so scrolling, taps and text selection are
  // untouched. While pinching, el.__savvyPinching is true and the
  // page-turn handlers stand down — a pinch can never turn a page.
  // Double-tap (two quick taps in one spot) is reported too; callers
  // honour it only in the centre zone, so an edge double-tap still
  // turns pages exactly as two single taps do.
  // handlers: onPinchStart(), onPinch(ratio, prevRatio, centre),
  // onPinchEnd(finalRatio), onDoubleTap(clientX, clientY).
  function attachPinchZoom(el, handlers) {
    if (!el || !handlers) return function () {};
    var touches = {};
    var startDist = 0, lastRatio = 1, pinching = false;
    var lastTapAt = 0, lastTapX = 0, lastTapY = 0;
    function dist() {
      var ids = Object.keys(touches);
      if (ids.length < 2) return 0;
      var a = touches[ids[0]], b = touches[ids[1]];
      var dx = a.x - b.x, dy = a.y - b.y;
      return Math.sqrt(dx * dx + dy * dy);
    }
    function centre() {
      var ids = Object.keys(touches);
      if (ids.length < 2) return null;
      var a = touches[ids[0]], b = touches[ids[1]];
      return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    }
    function onStart(e) {
      for (var i = 0; i < e.changedTouches.length; i++) {
        var t = e.changedTouches[i];
        touches[t.identifier] = { x: t.clientX, y: t.clientY };
      }
      if (Object.keys(touches).length >= 2 && !pinching) {
        pinching = true;
        el.__savvyPinching = true;
        lastTapAt = 0; // a pinch is not a tap: forget any earlier tap
        startDist = dist(); lastRatio = 1;
        if (handlers.onPinchStart) handlers.onPinchStart();
      }
    }
    function onMove(e) {
      for (var i = 0; i < e.changedTouches.length; i++) {
        var t = e.changedTouches[i];
        if (touches[t.identifier]) touches[t.identifier] = { x: t.clientX, y: t.clientY };
      }
      if (pinching && Object.keys(touches).length >= 2) {
        e.preventDefault();
        var d = dist();
        if (startDist > 0 && d > 0) {
          var ratio = d / startDist;
          if (handlers.onPinch) handlers.onPinch(ratio, lastRatio, centre());
          lastRatio = ratio;
        }
      }
    }
    function onEnd(e) {
      var wasPinch = pinching;
      var tap = null;
      if (e.changedTouches.length === 1 && !pinching && Object.keys(touches).length === 1) tap = e.changedTouches[0];
      for (var i = 0; i < e.changedTouches.length; i++) delete touches[e.changedTouches[i].identifier];
      if (pinching && Object.keys(touches).length < 2) {
        pinching = false;
        el.__savvyPinching = false;
        lastTapAt = 0; // the lifting finger is not a tap either
        if (handlers.onPinchEnd) handlers.onPinchEnd(lastRatio);
        lastRatio = 1; startDist = 0;
      }
      if (tap && !wasPinch) {
        var now = Date.now();
        var dx = tap.clientX - lastTapX, dy = tap.clientY - lastTapY;
        if (now - lastTapAt < 350 && Math.abs(dx) < 40 && Math.abs(dy) < 40) {
          lastTapAt = 0;
          if (handlers.onDoubleTap) handlers.onDoubleTap(tap.clientX, tap.clientY);
        } else { lastTapAt = now; lastTapX = tap.clientX; lastTapY = tap.clientY; }
      }
    }
    el.addEventListener('touchstart', onStart, { passive: true });
    el.addEventListener('touchmove', onMove, { passive: false });
    el.addEventListener('touchend', onEnd, { passive: true });
    el.addEventListener('touchcancel', onEnd, { passive: true });
    return function detachPinch() {
      try {
        el.removeEventListener('touchstart', onStart);
        el.removeEventListener('touchmove', onMove);
        el.removeEventListener('touchend', onEnd);
        el.removeEventListener('touchcancel', onEnd);
      } catch (e) {}
    };
  }
  // Ctrl+wheel (trackpad pinch sends ctrl+wheel): reader zoom instead
  // of browser zoom. onZoomStep(dir) with dir +1 = zoom in, -1 = out.
  function attachWheelZoom(el, onZoomStep) {
    if (!el || !onZoomStep) return;
    el.addEventListener('wheel', function (e) {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      onZoomStep(e.deltaY < 0 ? 1 : -1);
    }, { passive: false });
  }
  // Small transient zoom readout ("125%", "Text 20px") — the pinch
  // equivalent of the page pill. One badge per page, fades after
  // ~900ms, pointer-transparent, role="status".
  var zoomBadgeEl = null, zoomBadgeTimer = null;
  function showZoomBadge(text) {
    try {
      if (!zoomBadgeEl) {
        zoomBadgeEl = document.createElement('div');
        zoomBadgeEl.className = 'zoom-badge';
        zoomBadgeEl.setAttribute('role', 'status');
        document.body.appendChild(zoomBadgeEl);
      }
      zoomBadgeEl.textContent = text;
      zoomBadgeEl.classList.add('show');
      clearTimeout(zoomBadgeTimer);
      zoomBadgeTimer = setTimeout(function () { if (zoomBadgeEl) zoomBadgeEl.classList.remove('show'); }, 900);
    } catch (e) {}
  }
  // ---- FIT-PAGE (2026-12-03): how much screen the reading view really
  // gets, measured from the live DOM — never a magic 0.82 fudge.
  // While a book is open the header/hero/progress/footer are hidden
  // (body.is-reading), so the only chrome is the sticky slim toolbar
  // above the stage, the shell/stage padding and margin, and the
  // floating bar below it. A page sized to the box this returns is
  // fully visible at 100% zoom — in a normal window AND in fullscreen
  // (the toolbar, shell padding and stage padding all change there,
  // so they are measured here, not assumed). Returns { top,
  // availH, floatReserve }: top = the view's top edge in viewport
  // coordinates when the document is scrolled to the top; availH =
  // the height a page/view may take and still end above the floating
  // bar. Minimum 200px so a tiny window never yields a zero/negative
  // box. No-ops gracefully (returns a rough box) if elements are
  // missing — callers must still clamp.
  function fitSpace() {
    var vh = window.innerHeight || 0;
    var top = 0;
    var bar = document.getElementById('readerToolbar');
    top += bar ? Math.round(bar.getBoundingClientRect().height) : 68;
    var shell = document.getElementById('readerShell');
    if (shell) {
      var sc = window.getComputedStyle(shell);
      top += parseFloat(sc.paddingTop) || 0;
    }
    var stage = document.getElementById('readerStage');
    if (stage) {
      var st = window.getComputedStyle(stage);
      top += (parseFloat(st.marginTop) || 0) + (parseFloat(st.paddingTop) || 0);
    }
    var floatReserve = 0;
    var nav = document.querySelector('.float-nav');
    if (nav && nav.offsetHeight) {
      floatReserve = Math.max(0, vh - Math.round(nav.getBoundingClientRect().top)) + 8;
    }
    return { top: top, availH: Math.max(200, Math.round(vh - top - floatReserve)), floatReserve: floatReserve };
  }
  // ---- Slim toolbar: "Aa / Settings" popover (2026-12-02) --------------
  // One toggle button in the slim bar opens the popover that holds
  // every displaced control (same ids, so reader.js / epub.js wiring
  // is untouched). Closes on a second tap, on Escape, on a click
  // outside, when a reader panel opens (Contents / Search /
  // Bookmarks), and when the toolbar auto-hides mid-read. No-ops
  // when the slim bar is absent (e.g. the home page).
  function wireSettingsPopover() {
    var btn = document.getElementById('settingsBtn');
    var pop = document.getElementById('settingsPopover');
    if (!btn || !pop) return;
    function setOpen(open) {
      pop.hidden = !open;
      btn.setAttribute('aria-expanded', open ? 'true' : 'false');
    }
    btn.addEventListener('click', function (e) { e.stopPropagation(); setOpen(pop.hidden); });
    document.addEventListener('click', function (e) {
      if (!pop.hidden && !pop.contains(e.target) && e.target !== btn) setOpen(false);
    });
    document.addEventListener('click', function (e) {
      if (!pop.hidden && e.target.closest && e.target.closest('#tocBtn,#searchBtn,#notesBtn')) setOpen(false);
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && !pop.hidden) { setOpen(false); btn.focus(); }
    });
    var bar = document.getElementById('readerToolbar');
    if (bar && window.MutationObserver) {
      new MutationObserver(function () {
        if (bar.classList.contains('auto-hidden') && !pop.hidden) setOpen(false);
      }).observe(bar, { attributes: true, attributeFilter: ['class'] });
    }
  }
  wireSettingsPopover();
  global.SavvyReader = {
    loadPrefs: loadPrefs, savePrefs: savePrefs, DEFAULT_PREFS: DEFAULT_PREFS,
    READING_PRESETS: READING_PRESETS, presetFor: presetFor,
    milestoneFor: milestoneFor, progressLabel: progressLabel,
    loadList: loadList, saveList: saveList, saveProgress: saveProgress,
    loadProgress: loadProgress, legacyPage: legacyPage,
    watermarkText: watermarkText, fillWatermark: fillWatermark,
    getOrCreateDeviceId: getOrCreateDeviceId, deviceCode: deviceCode,
    contentHash: contentHash,
    detectBookLang: detectBookLang, normalizeLangCode: normalizeLangCode,
    applyBookLang: applyBookLang,
    loadSavedBook: loadSavedBook, escapeHtml: escapeHtml,
    saveBookFile: saveBookFile, adoptLegacyState: adoptLegacyState,
    reducedMotion: reducedMotion, playTurnSound: playTurnSound,
    toast: showToast,
    isFullscreen: isFullscreen, requestFullscreenEl: requestFullscreenEl,
    requestFullscreenWithRetry: requestFullscreenWithRetry,
    attachPinchZoom: attachPinchZoom, attachWheelZoom: attachWheelZoom,
    showZoomBadge: showZoomBadge, fitSpace: fitSpace,
    fullscreenFailureKind: fullscreenFailureKind,
    fullscreenFailureText: fullscreenFailureText,
    exitFullscreenDoc: exitFullscreenDoc,
    getReadingDays: getReadingDays, recordReadingDay: recordReadingDay,
    currentStreak: currentStreak, weekDays: weekDays,
    DAYS_KEY: DAYS_KEY, COLLECTIONS_KEY: COLLECTIONS_KEY,
    loadCollections: loadCollections, createCollection: createCollection,
    deleteCollection: deleteCollection, addBookToCollection: addBookToCollection,
    removeBookFromCollection: removeBookFromCollection
  };
})(window);
