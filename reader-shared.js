// SAVVY Reader — shared helpers for PDF + EPUB readers (Phase 06).
// Local-browser only: prefs, progress, bookmarks, highlights and notes are
// stored in localStorage / IndexedDB on this device. No server, no sync.
(function (global) {
  'use strict';
  var PREF_KEY = 'savvyReaderPrefs.v1';
  var DEFAULT_PREFS = {
    fontSize: 18, lineHeight: 1.7, margins: 24, paraSpacing: 12,
    font: 'serif', theme: 'light', sound: false, mode: 'smart'
  };
  function loadPrefs() {
    try {
      var p = JSON.parse(localStorage.getItem(PREF_KEY) || '{}');
      return Object.assign({}, DEFAULT_PREFS, p);
    } catch (e) { return Object.assign({}, DEFAULT_PREFS); }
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
  }
  function loadProgress(bookId) {
    try { return JSON.parse(localStorage.getItem(keyFor(bookId, 'progress')) || 'null'); } catch (e) { return null; }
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
  function fillWatermark() {
    var t = watermarkText();
    var el = document.getElementById('watermarkText');
    if (el) el.textContent = t;
    var tiles = document.getElementById('watermarkTiles');
    if (tiles) tiles.innerHTML = Array(12).fill('<span>' + t.replace(/</g, '&lt;') + '</span>').join('');
    var ov = document.getElementById('epubWatermark');
    if (ov) ov.textContent = t;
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
  // saved id when the same file (same name + size) is uploaded again.
  function saveBookFile(name, format, data, size) {
    return openDB().then(function (db) {
      return new Promise(function (res, rej) {
        var getAll = db.transaction('books', 'readonly').objectStore('books').getAll();
        getAll.onsuccess = function () {
          var list = getAll.result || [], found = null;
          for (var i = 0; i < list.length; i++) {
            if (list[i].name === name && list[i].size === size) { found = list[i]; break; }
          }
          if (found) { res(found.id); return; }
          var id = 'book-' + Date.now();
          var tx = db.transaction('books', 'readwrite');
          tx.objectStore('books').put({ id: id, name: name, format: format, size: size, data: data, savedAt: new Date().toISOString() });
          tx.oncomplete = function () { res(id); };
          tx.onerror = function () { rej(tx.error); };
        };
        getAll.onerror = function () { rej(getAll.error); };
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
  global.SavvyReader = {
    loadPrefs: loadPrefs, savePrefs: savePrefs, DEFAULT_PREFS: DEFAULT_PREFS,
    loadList: loadList, saveList: saveList, saveProgress: saveProgress,
    loadProgress: loadProgress, legacyPage: legacyPage,
    watermarkText: watermarkText, fillWatermark: fillWatermark,
    loadSavedBook: loadSavedBook, escapeHtml: escapeHtml,
    saveBookFile: saveBookFile, adoptLegacyState: adoptLegacyState,
    reducedMotion: reducedMotion, playTurnSound: playTurnSound
  };
})(window);
