// SAVVY Reader — EPUB, Phase 06: three reading modes (client-side, local file).
// Uses ePub.js (CDN) + JSZip. Mode 1 Smart Reading: reflowable ePub.js
// rendition with font/theme controls (Bangla stays Unicode text, never images).
// Mode 2 Original Page: paginated rendition preserving the EPUB's own styles,
// spread view, zoom via rendition resize. Mode 3 Flipbook: the same rendition
// with a realistic page-turn animation + gestures/keys/sound (off by default).
// C4: the turning leaf is populated from real snapshots of the rendition
// (SVG foreignObject capture of each visible iframe page to canvas) —
// never a blank panel; if a snapshot cannot be taken, the turn falls back
// to a plain next()/prev() with no leaf animation at all.
// Progress (CFI), bookmarks, highlights and notes saved per book in localStorage.
var S = window.SavvyReader;
var prefs = S.loadPrefs();
var book = null, rendition = null, currentBookId = 'sample', currentBookName = 'Sample book';
var mode = prefs.mode || 'smart';
var tocItems = [];
var flipBusy = false;

function $(id) { return document.getElementById(id); }
function status(msg) { var el = $('epubStatus'); if (el) el.textContent = msg; }
function setTitle(n) { var el = $('bookTitle'); if (el) el.textContent = n; }

var THEMES = {
  light: { body: { background: '#FCFBF7', color: '#202522' } },
  paper: { body: { background: '#F7F4EC', color: '#202522' } },
  sepia: { body: { background: '#F5EEDD', color: '#433422' } },
  dark: { body: { background: '#14201B', color: '#EDEBE2' } }
};
// Immersion — this session only, real counts: percent started at, places
// turned since then, minutes actually spent reading (clock advances only
// while the tab is visible).
var sessionStartPct = null, sessionTurned = 0, sessionVisibleMs = 0, lastPct = null;
setInterval(function () { if (!document.hidden && book) sessionVisibleMs += 30000; }, 30000);
function updateSessionUI() {
  var el = $('sessionLabel'); if (!el || !book || sessionStartPct === null) return;
  var mins = Math.floor(sessionVisibleMs / 60000);
  el.textContent = 'This session: started at ' + sessionStartPct + '% • ' +
    sessionTurned + (sessionTurned === 1 ? ' place' : ' places') + ' turned • ' +
    mins + (mins === 1 ? ' minute' : ' minutes') + ' reading';
}
function applyPrefs() {
  document.body.dataset.readerTheme = prefs.theme || 'light';
  document.body.classList.toggle('dark', prefs.theme === 'dark');
  var sel = $('themeSelect'); if (sel) sel.value = prefs.theme;
  var fs = $('fontSizeVal'); if (fs) fs.textContent = prefs.fontSize + 'px';
  var lh = $('lineHeightVal'); if (lh) lh.textContent = prefs.lineHeight.toFixed(1);
  var mg = $('marginVal'); if (mg) mg.textContent = prefs.margins + 'px';
  var snd = $('soundToggle'); if (snd) snd.checked = !!prefs.sound;
  document.querySelectorAll('[data-mode-btn]').forEach(function (b) {
    b.classList.toggle('active', b.dataset.modeBtn === mode);
    b.setAttribute('aria-pressed', b.dataset.modeBtn === mode ? 'true' : 'false');
  });
  var activePreset = S.presetFor ? S.presetFor(prefs) : null;
  document.querySelectorAll('[data-preset]').forEach(function (b) {
    b.setAttribute('aria-pressed', b.dataset.preset === activePreset ? 'true' : 'false');
  });
  S.savePrefs(prefs);
  applyRenditionStyles();
}
function fontFamily() {
  return prefs.font === 'sans'
    ? '"Noto Sans Bengali","Hind Siliguri",system-ui,sans-serif'
    : '"Noto Serif Bengali",Georgia,serif';
}
function applyRenditionStyles() {
  if (!rendition) return;
  try {
    rendition.themes.register('savvy', THEMES[prefs.theme] || THEMES.light);
    rendition.themes.select('savvy');
    if (mode === 'smart') {
      rendition.themes.fontSize(prefs.fontSize + 'px');
      rendition.themes.override('font-family', fontFamily(), true);
      rendition.themes.override('line-height', String(prefs.lineHeight), true);
      rendition.themes.override('p', { 'margin-bottom': prefs.paraSpacing + 'px' }, true);
    } else {
      // Original Page mode: keep the EPUB's own fonts/sizes; only theme bg.
      rendition.themes.fontSize('100%');
    }
  } catch (e) {}
}
function saveProgress(cfi) {
  if (!book) return;
  var loc = cfi || (rendition && rendition.currentLocation && rendition.currentLocation().start
    ? rendition.currentLocation().start.cfi : null);
  S.saveProgress(currentBookId, { cfi: loc, mode: mode, at: Date.now() });
  updateProgressUI();
}
function updateProgressUI() {
  try {
    var loc = rendition && rendition.currentLocation ? rendition.currentLocation() : null;
    if (!loc || !loc.start) return;
    var pct = 0;
    if (book && book.locations && book.locations.length()) {
      pct = Math.round(book.locations.percentageFromCfi(loc.start.cfi) * 100);
    }
    var bar = $('progressBar'); if (bar) bar.style.width = pct + '%';
    var wrap = $('progressWrap'); if (wrap) wrap.setAttribute('aria-valuenow', String(pct));
    var lbl = $('progressLabel');
    if (lbl) {
      var text = pct + '% • ' + (loc.start.displayedPage || '') + ' • Chapter ' + chapterIndex(loc.start.href);
      var m = S.milestoneFor ? S.milestoneFor(pct) : '';
      lbl.textContent = m ? text + ' • ' + m : text;
    }
    var info = $('pageInfo'); if (info) info.textContent = pct + '% • Chapter ' + chapterIndex(loc.start.href);
    if (sessionStartPct === null) { sessionStartPct = pct; lastPct = pct; }
    else if (pct !== lastPct) { sessionTurned++; lastPct = pct; }
    updateSessionUI();
  } catch (e) {}
}
function chapterIndex(href) {
  if (!href) return '—';
  var i = tocItems.findIndex(function (t) { return href && t.href && href.indexOf(t.href.split('#')[0]) >= 0; });
  return i >= 0 ? (i + 1) + ' of ' + tocItems.length : '—';
}
function renderSideLists() {
  var bm = S.loadList(currentBookId, 'bookmarks');
  var bl = $('bookmarkList');
  if (bl) bl.innerHTML = bm.length ? bm.map(function (b, i) {
    return '<li><button data-bm="' + i + '">' + S.escapeHtml(b.label || 'Bookmark') + '</button> <button data-bm-del="' + i + '" aria-label="Delete bookmark">×</button></li>';
  }).join('') : '<li class="muted">No bookmarks yet.</li>';
  var hl = S.loadList(currentBookId, 'highlights');
  var hlEl = $('highlightList');
  if (hlEl) hlEl.innerHTML = hl.length ? hl.map(function (h, i) {
    return '<li><span class="hl-dot" style="background:' + S.escapeHtml(h.color || '#ffe58a') + '"></span><button data-hl="' + i + '">' + S.escapeHtml((h.text || '').slice(0, 80)) + '</button> <button data-hl-del="' + i + '" aria-label="Delete highlight">×</button></li>';
  }).join('') : '<li class="muted">No highlights yet. Select text in Smart Reading, then choose Highlight.</li>';
  var nt = S.loadList(currentBookId, 'notes');
  var ntEl = $('noteList');
  if (ntEl) ntEl.innerHTML = nt.length ? nt.map(function (n, i) {
    return '<li><strong>' + S.escapeHtml(n.label || '') + ':</strong> ' + S.escapeHtml(n.text) + ' <button data-note-del="' + i + '" aria-label="Delete note">×</button></li>';
  }).join('') : '<li class="muted">No notes yet.</li>';
  var cnt = $('bookmarkCount'); if (cnt) cnt.textContent = bm.length;
}
function renderTOC() {
  var el = $('tocList'); if (!el) return;
  if (!tocItems.length) { el.innerHTML = '<li class="muted">This EPUB has no table of contents.</li>'; return; }
  el.innerHTML = '<ul>' + tocItems.map(function (t, i) {
    return '<li><button class="toc-item" data-toc="' + i + '">' + S.escapeHtml(t.label || 'Chapter ' + (i + 1)) + '</button></li>';
  }).join('') + '</ul>';
  el.querySelectorAll('[data-toc]').forEach(function (b) {
    b.addEventListener('click', function () {
      var t = tocItems[+b.dataset.toc];
      if (t && t.href) rendition.display(t.href);
      closePanels();
    });
  });
  var go = $('chapterSelect');
  if (go) go.innerHTML = tocItems.map(function (t, i) {
    return '<option value="' + i + '">' + S.escapeHtml(t.label || 'Chapter ' + (i + 1)) + '</option>';
  }).join('');
}

async function loadEpub(data, name, id) {
  currentBookName = name; currentBookId = id; setTitle(name);
  S.adoptLegacyState(id, name); // C1: carry over state saved under 'local-<filename>'
  if (typeof ePub === 'undefined') {
    status('EPUB library (ePub.js) could not load — check your internet connection and reload. The file itself was not sent anywhere.');
    return;
  }
  status('Opening ' + name + '…');
  if (rendition) { try { rendition.destroy(); } catch (e) {} }
  book = ePub(data);
  var saved = S.loadProgress(id);
  rendition = book.renderTo('epubViewer', {
    width: '100%', height: '100%',
    flow: 'paginated', spread: 'always', minSpreadWidth: 760
  });
  rendition.on('relocated', function (loc) { saveProgress(loc.start.cfi); renderSideLists(); });
  rendition.on('selected', function (cfiRange, contents) {
    var text = contents.window.getSelection().toString().trim();
    if (text) window.__epubSelection = { cfi: cfiRange, text: text };
  });
  await book.ready;
  tocItems = (book.navigation && book.navigation.toc) || [];
  renderTOC(); renderSideLists();
  try { await book.locations.generate(600); } catch (e) {}
  // Restore highlights as annotations.
  S.loadList(id, 'highlights').forEach(function (h) {
    if (h.cfi) { try { rendition.annotations.highlight(h.cfi, {}, function () {}, 'hl', { fill: h.color || '#ffe58a', 'fill-opacity': '0.4' }); } catch (e) {} }
  });
  setMode(saved && saved.mode ? saved.mode : mode, true);
  applyPrefs();
  if (saved && saved.cfi) { try { await rendition.display(saved.cfi); } catch (e) { await rendition.display(); } }
  else await rendition.display();
  status('Reading: ' + name + ' — your place is saved automatically.');
}
async function loadSavedBook(id) {
  var b = await S.loadSavedBook(id);
  if (b && (b.format === 'epub' || /\.epub$/i.test(b.name || ''))) await loadEpub(b.data, b.name, b.id);
  else if (b) status('That saved book is a PDF. Open it in the PDF reader instead.');
  else status('That saved book was not found in this browser. Please upload the EPUB again on the home page.');
}

function setMode(m, silent) {
  mode = m; prefs.mode = m;
  // EPUB has ONE rendition container (#epubViewer): Smart and Original differ
  // only in rendition settings (reflow overrides vs publisher layout), and
  // Flipbook is an animation overlay on top of the same rendition.
  var flip = $('view-flipbook'); if (flip) flip.hidden = (m !== 'flipbook');
  applyPrefs();
  revealToolbar();
  if (m === 'flipbook') ensureToolbarVisible();
  if (!rendition) return;
  try {
    if (m === 'original') {
      rendition.spread('always'); rendition.flow('paginated');
    } else if (m === 'flipbook') {
      rendition.spread('always'); rendition.flow('paginated');
    } else {
      rendition.spread('none'); rendition.flow('paginated');
    }
    rendition.resize();
  } catch (e) {}
  saveProgress();
}
function closePanels() { document.querySelectorAll('.reader-panel').forEach(function (p) { p.hidden = true; }); }
function openPanel(id) { var p = $(id); if (!p) return; var h = p.hidden; closePanels(); p.hidden = !h; }

// ---- C4: snapshot the rendition to canvas (real flipbook leaf) ----------
// ePub.js renders each visible page inside its own iframe (same-origin blob
// URL), so the current spread can be captured: serialise each content
// document into an SVG <foreignObject> and draw it to a canvas. External
// EPUB resources (stylesheets, images) do not load inside an SVG image, so
// the snapshot is plain text on the theme background — good enough for a
// 0.65 s turn, and it is the actual page, never a blank panel.
function themeBg() {
  return (THEMES[prefs.theme] || THEMES.light).body.background || '#FCFBF7';
}
function putCanvasInto(el, canvasEl) {
  if (!el || !canvasEl) return;
  el.innerHTML = '';
  var im = document.createElement('img');
  im.src = canvasEl.toDataURL('image/png'); im.alt = '';
  el.appendChild(im);
}
function currentContents() {
  try {
    if (rendition.getContents) {
      var c = rendition.getContents();
      if (c && c.length) return c;
    }
  } catch (e) {}
  try {
    if (rendition.views) {
      return rendition.views().map(function (v) { return v.contents; }).filter(Boolean);
    }
  } catch (e) {}
  return [];
}
function snapshotContent(contents) {
  return new Promise(function (resolve) {
    var done = false;
    var finish = function (c) { if (!done) { done = true; resolve(c); } };
    setTimeout(function () { finish(null); }, 1500);
    try {
      var doc = contents.document;
      var win = contents.window || (doc && doc.defaultView);
      var w = (win && win.innerWidth) || 600;
      var h = (win && win.innerHeight) || 800;
      var serialized = new XMLSerializer().serializeToString(doc);
      if (serialized.indexOf('xmlns') < 0) {
        serialized = serialized.replace(/<html/i, '<html xmlns="http://www.w3.org/1999/xhtml"');
      }
      var svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + w + '" height="' + h + '">'
        + '<foreignObject x="0" y="0" width="100%" height="100%">' + serialized + '</foreignObject></svg>';
      var url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }));
      var img = new Image();
      img.onload = function () {
        try {
          var c = document.createElement('canvas'); c.width = w; c.height = h;
          var ctx = c.getContext('2d');
          ctx.fillStyle = themeBg(); ctx.fillRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);
          URL.revokeObjectURL(url);
          finish(c);
        } catch (e) { URL.revokeObjectURL(url); finish(null); }
      };
      img.onerror = function () { URL.revokeObjectURL(url); finish(null); };
      img.src = url;
    } catch (e) { finish(null); }
  });
}
async function snapshotSpread() {
  // Returns { pages: [canvas…] in reading order, combined: canvas|null }.
  var list = currentContents();
  var pages = [];
  for (var i = 0; i < list.length; i++) {
    var c = await snapshotContent(list[i]);
    if (c) pages.push(c);
  }
  if (!pages.length) return null;
  var combined = null;
  try {
    var totalW = 0, maxH = 0;
    pages.forEach(function (p) { totalW += p.width; if (p.height > maxH) maxH = p.height; });
    combined = document.createElement('canvas'); combined.width = totalW; combined.height = maxH;
    var ctx = combined.getContext('2d');
    ctx.fillStyle = themeBg(); ctx.fillRect(0, 0, totalW, maxH);
    var x = 0;
    pages.forEach(function (p) { ctx.drawImage(p, x, 0); x += p.width; });
  } catch (e) { combined = null; }
  return { pages: pages, combined: combined };
}
// Poll-based wait for the rendition to land on a new CFI (no listener to
// leak if the turn never relocates). Resolves true when the CFI changed.
function waitForCfiChange(beforeCfi, timeoutMs) {
  return new Promise(function (resolve) {
    if (beforeCfi == null) { setTimeout(function () { resolve(true); }, 600); return; }
    var t0 = Date.now();
    var iv = setInterval(function () {
      var cur = null;
      try { var l = rendition.currentLocation(); cur = l && l.start ? l.start.cfi : null; } catch (e) {}
      var moved = !!cur && cur !== beforeCfi;
      if (moved || Date.now() - t0 > (timeoutMs || 1200)) { clearInterval(iv); resolve(moved); }
    }, 100);
  });
}

function flipStep(dir) {
  if (flipBusy || !rendition) return;
  var go = function () { if (dir > 0) rendition.next(); else rendition.prev(); if (prefs.sound) S.playTurnSound(); };
  if (S.reducedMotion() || mode !== 'flipbook') { go(); return; }
  // Boundary: never animate (or navigate) past the ends of the book.
  try {
    var loc0 = rendition.currentLocation();
    if (loc0) {
      if (dir > 0 && loc0.atEnd) { status('You are at the end of the book.'); return; }
      if (dir < 0 && loc0.atStart) { status('You are at the beginning of the book.'); return; }
    }
  } catch (e) {}
  var leaf = $('flipLeaf'), stage = $('flipStage');
  if (!leaf || !stage) { go(); return; }
  flipBusy = true;
  var clearCover = function () { stage.style.backgroundImage = ''; stage.style.backgroundColor = ''; };
  (async function () {
    try {
      // 1. Snapshot the spread being left: it covers the stage (so the
      // navigation in step 2 is invisible) and fills the leaf front.
      // The back gets the same snapshot as a placeholder until the
      // arriving page is captured — the leaf is never blank.
      var before = await snapshotSpread();
      if (!before || !before.pages.length) { flipBusy = false; go(); return; }
      if (before.combined) {
        stage.style.backgroundImage = 'url(' + before.combined.toDataURL('image/png') + ')';
        stage.style.backgroundSize = 'contain';
        stage.style.backgroundPosition = 'center';
        stage.style.backgroundRepeat = 'no-repeat';
        stage.style.backgroundColor = themeBg();
      }
      var front = $('flipLeafFront'), back = $('flipLeafBack');
      var turning = dir > 0 ? before.pages[before.pages.length - 1] : before.pages[0];
      putCanvasInto(front, turning);
      putCanvasInto(back, turning);
      // 2. Turn the page for real (hidden behind the cover), then capture
      // the arriving page for the back of the leaf.
      var beforeCfi = null;
      try { var l = rendition.currentLocation(); beforeCfi = l && l.start ? l.start.cfi : null; } catch (e) {}
      if (dir > 0) rendition.next(); else rendition.prev();
      var moved = await waitForCfiChange(beforeCfi, 1200);
      if (!moved) {
        // Nothing to turn to: undo the animation, stay where we are.
        clearCover();
        if (front) front.innerHTML = '';
        if (back) back.innerHTML = '';
        flipBusy = false;
        status(dir > 0 ? 'You are at the end of the book.' : 'You are at the beginning of the book.');
        return;
      }
      var after = await snapshotSpread();
      if (after && after.pages.length) {
        var arriving = dir > 0 ? after.pages[0] : after.pages[after.pages.length - 1];
        putCanvasInto(back, arriving);
      }
      if (prefs.sound) S.playTurnSound();
      // 3. Animate the populated leaf over the cover. The new spread is
      // already underneath, so lifting the cover at the end reveals it —
      // exactly like the PDF reader's doSwap, only the swap happened early.
      leaf.classList.remove('anim-forward', 'anim-back');
      void leaf.offsetWidth; // restart animation
      leaf.classList.add(dir > 0 ? 'anim-forward' : 'anim-back');
      var finished = false;
      var finish = function () {
        if (finished) return; finished = true;
        leaf.classList.remove('anim-forward', 'anim-back');
        clearCover();
        flipBusy = false;
      };
      leaf.addEventListener('animationend', function handler() {
        leaf.removeEventListener('animationend', handler);
        finish();
      }, { once: true });
      setTimeout(finish, 900); // safety
    } catch (e) {
      // Never trap the reader: clear the artifice and just turn the page.
      try { clearCover(); } catch (e2) {}
      flipBusy = false;
      go();
    }
  })();
}
async function doSearch(q) {
  var box = $('searchResults'); if (!box || !book) return;
  q = (q || '').trim(); if (!q) { box.innerHTML = '<li class="muted">Type a word or phrase to search this book.</li>'; return; }
  box.innerHTML = '<li class="muted">Searching all chapters…</li>';
  var needle = q.toLowerCase(), found = [];
  try {
    var items = book.spine.spineItems || [];
    for (var i = 0; i < items.length && found.length < 20; i++) {
      var item = items[i];
      try {
        await item.load(book.load.bind(book));
        var doc = item.document;
        var text = doc && doc.body ? doc.body.textContent || '' : '';
        var idx = text.toLowerCase().indexOf(needle);
        if (idx >= 0) {
          var label = (tocItems.find(function (t) { return t.href && item.href && item.href.indexOf(t.href.split('#')[0]) >= 0; }) || {}).label || ('Chapter ' + (i + 1));
          found.push({ cfi: item.cfiBase, label: label, snippet: text.slice(Math.max(0, idx - 40), idx + 80).replace(/\s+/g, ' ') });
        }
        item.unload();
      } catch (e) {}
      if (i % 3 === 0) await new Promise(function (r) { setTimeout(r, 0); });
    }
  } catch (e) {}
  box.innerHTML = found.length ? found.map(function (f, i) {
    return '<li><button data-search="' + i + '">' + S.escapeHtml(f.label) + ' — ' + S.escapeHtml(f.snippet) + '</button></li>';
  }).join('') : '<li class="muted">No matches for “' + S.escapeHtml(q) + '” in this book.</li>';
  box.querySelectorAll('[data-search]').forEach(function (b) {
    b.addEventListener('click', function () {
      var f = found[+b.dataset.search];
      if (f && f.cfi) rendition.display(f.cfi);
      closePanels();
    });
  });
}
var searchTimer = null;
var idleTimer = null;
// revealToolbar() is also called on mode change and on entering
// fullscreen: the toolbar must never be unreachable when the reader
// needs it. In Flipbook mode it never auto-hides at all — the flipbook
// has no scrollable text to immerse in, and the toolbar holds the
// Fullscreen button.
function revealToolbar() {
  var bar = $('readerToolbar'); if (!bar) return;
  bar.classList.remove('auto-hidden');
  clearTimeout(idleTimer);
  idleTimer = setTimeout(function () { if (book && mode !== 'flipbook' && !document.querySelector('.reader-panel:not([hidden])')) bar.classList.add('auto-hidden'); }, 4000);
}
function ensureToolbarVisible() {
  var bar = $('readerToolbar'); if (!bar) return;
  revealToolbar();
  var r = bar.getBoundingClientRect();
  if (r.bottom < 0) bar.scrollIntoView({ block: 'start' });
}
function armAutoHide() {
  ['mousemove', 'touchstart', 'keydown'].forEach(function (ev) { document.addEventListener(ev, revealToolbar, { passive: true }); });
  revealToolbar();
}

// ---- fullscreen (fixed 2026-12-02) ------------------------------------------
// The whole .reader-shell (toolbar + stage) goes fullscreen, so the
// Exit Fullscreen button stays reachable. Failures are shown as a plain
// message instead of failing silently, and the rendition re-lays out to
// fill the screen once the fullscreen layout settles. Escape exits
// natively (the browser consumes it); the keydown handler below is only
// a fallback for embedded contexts that deliver the key.
function refitForFullscreen() {
  if (!rendition) return;
  try { rendition.resize(); } catch (e) {}
  // Flipbook leaf snapshots are taken fresh on every turn from the
  // live rendition, so they pick up the new size automatically.
}
function onFullscreenChange() {
  var fs = S.isFullscreen();
  var shell = $('readerShell'); if (shell) shell.classList.toggle('is-fullscreen', fs);
  var btn = $('fullscreenBtn');
  if (btn) { btn.textContent = fs ? 'Exit Fullscreen' : 'Fullscreen'; btn.setAttribute('aria-pressed', fs ? 'true' : 'false'); }
  if (fs) revealToolbar();
  // Let the fullscreen layout settle, then re-lay out at the new size.
  setTimeout(refitForFullscreen, 80);
}
function toggleFullscreen() {
  var shell = $('readerShell') || $('readerStage');
  if (!shell) return;
  if (S.isFullscreen()) { S.exitFullscreenDoc().catch(function () {}); return; }
  S.requestFullscreenEl(shell).catch(function () {
    var msg = 'Fullscreen is blocked in this tab — open the reader directly in your browser and try again, or press F11 for a full-screen window.';
    status(msg);
    S.toast('Fullscreen is blocked in this tab. Open the reader directly in your browser, or press F11.');
  });
}

document.addEventListener('DOMContentLoaded', function () {
  S.fillWatermark(); applyPrefs();
  if (typeof ePub === 'undefined') status('EPUB library (ePub.js) could not load from the CDN — check your internet connection and reload. Nothing was uploaded.');
  var params = new URLSearchParams(location.search);
  var bookId = params.get('book');
  if (bookId) loadSavedBook(bookId).catch(function () { status('That saved book was not found in this browser. Please upload the EPUB again on the home page.'); });
  else status('No EPUB loaded yet. Upload an EPUB on the home page, or choose a file below — it stays in your browser.');

  $('epubFile2').addEventListener('change', async function (e) {
    var f = e.target.files[0]; if (!f) return;
    var buf = await f.arrayBuffer(); S.fillWatermark();
    // C1: save under the same canonical 'book-…' id as a home upload, so
    // progress/highlights are shared — and put the id in the URL so a
    // reload reopens the same saved book.
    var id = 'local-' + f.name;
    try { id = await S.saveBookFile(f.name, 'epub', buf, f.size); } catch (err) {}
    try { history.replaceState(null, '', 'epub.html?book=' + encodeURIComponent(id)); } catch (err) {}
    await loadEpub(buf, f.name, id);
  });
  document.querySelectorAll('[data-mode-btn]').forEach(function (b) {
    b.addEventListener('click', function () { setMode(b.dataset.modeBtn); });
  });
  $('prevBtn').onclick = function () { if (mode === 'flipbook') flipStep(-1); else if (rendition) rendition.prev(); };
  $('nextBtn').onclick = function () { if (mode === 'flipbook') flipStep(1); else if (rendition) rendition.next(); };
  $('zoomIn').onclick = function () { if (mode === 'smart') { prefs.fontSize = Math.min(prefs.fontSize + 2, 28); applyPrefs(); } else if (rendition) { rendition.resize(); } };
  $('zoomOut').onclick = function () { if (mode === 'smart') { prefs.fontSize = Math.max(prefs.fontSize - 2, 14); applyPrefs(); } };
  var fsBtn = $('fullscreenBtn'); if (fsBtn) { fsBtn.onclick = toggleFullscreen; fsBtn.setAttribute('aria-pressed', 'false'); }
  ['fullscreenchange', 'webkitfullscreenchange', 'mozfullscreenchange', 'MSFullscreenChange'].forEach(function (ev) { document.addEventListener(ev, onFullscreenChange); });
  // Slim toolbar (2026-12-02): the duplicate Theme button is gone —
  // themeSelect in the Aa Settings popover is the one theme control.
  // Guarded so a missing button can never break the wiring below.
  var themeBtn = $('themeBtn'); if (themeBtn) themeBtn.onclick = function () {
    var order = ['light', 'sepia', 'dark', 'paper'];
    prefs.theme = order[(order.indexOf(prefs.theme) + 1) % order.length];
    applyPrefs();
  };
  // Comfort presets — one tap sets font / line height / margins /
  // paragraph spacing together, then saves the choice.
  document.querySelectorAll('[data-preset]').forEach(function (b) {
    b.addEventListener('click', function () {
      var pr = S.READING_PRESETS && S.READING_PRESETS[b.dataset.preset];
      if (!pr) return;
      prefs.fontSize = pr.fontSize; prefs.lineHeight = pr.lineHeight;
      prefs.margins = pr.margins; prefs.paraSpacing = pr.paraSpacing;
      applyPrefs();
    });
  });
  var ts = $('themeSelect'); if (ts) ts.addEventListener('change', function () { prefs.theme = ts.value; applyPrefs(); });
  var fsa = $('fontMinus'); if (fsa) fsa.onclick = function () { prefs.fontSize = Math.max(prefs.fontSize - 2, 14); applyPrefs(); };
  var fsb = $('fontPlus'); if (fsb) fsb.onclick = function () { prefs.fontSize = Math.min(prefs.fontSize + 2, 28); applyPrefs(); };
  var lh = $('lineHeightRange'); if (lh) lh.addEventListener('input', function () { prefs.lineHeight = parseFloat(lh.value); applyPrefs(); });
  var mg = $('marginRange'); if (mg) mg.addEventListener('input', function () { prefs.margins = parseInt(mg.value, 10); applyPrefs(); });
  var ff = $('fontSelect'); if (ff) ff.addEventListener('change', function () { prefs.font = ff.value; applyPrefs(); });
  var st = $('soundToggle'); if (st) st.addEventListener('change', function () { prefs.sound = st.checked; S.savePrefs(prefs); });
  var tocBtn = $('tocBtn'); if (tocBtn) tocBtn.onclick = function () { openPanel('tocPanel'); };
  var searchBtn = $('searchBtn'); if (searchBtn) searchBtn.onclick = function () { openPanel('searchPanel'); var i = $('searchInput'); if (i) i.focus(); };
  var notesBtn = $('notesBtn'); if (notesBtn) notesBtn.onclick = function () { renderSideLists(); openPanel('notesPanel'); };
  var bmBtn = $('bookmarkBtn'); if (bmBtn) bmBtn.onclick = function () {
    if (!rendition) return;
    var loc = rendition.currentLocation(); var cfi = loc && loc.start ? loc.start.cfi : null; if (!cfi) return;
    var list = S.loadList(currentBookId, 'bookmarks');
    if (list.some(function (b) { return b.cfi === cfi; })) { status('This place is already bookmarked.'); return; }
    list.push({ cfi: cfi, label: 'Chapter ' + chapterIndex(loc.start.href) + ' — ' + (loc.start.displayedPage || ''), at: Date.now() });
    S.saveList(currentBookId, 'bookmarks', list); renderSideLists(); status('Bookmarked. You will resume here next time.'); S.toast('Bookmarked. You will resume here next time.', 'success');
  };
  var cs = $('chapterSelect'); if (cs) cs.addEventListener('change', function () { var t = tocItems[+cs.value]; if (t && t.href) rendition.display(t.href); });
  var hlBtn = $('highlightBtn'); if (hlBtn) hlBtn.onclick = function () {
    var sel = window.__epubSelection;
    if (!sel || !sel.text) { status('Select some text in Smart Reading first, then tap Highlight.'); return; }
    var color = ($('highlightColor') && $('highlightColor').value) || '#ffe58a';
    var list = S.loadList(currentBookId, 'highlights');
    list.push({ cfi: sel.cfi, text: sel.text.slice(0, 300), color: color, at: Date.now() });
    S.saveList(currentBookId, 'highlights', list);
    try { rendition.annotations.highlight(sel.cfi, {}, function () {}, 'hl', { fill: color, 'fill-opacity': '0.4' }); } catch (e) {}
    renderSideLists(); status('Highlighted and saved.'); S.toast('Highlighted and saved.', 'success');
  };
  var noteBtn = $('addNoteBtn'); if (noteBtn) noteBtn.onclick = function () {
    var inp = $('noteInput'); var text = inp.value.trim(); if (!text || !rendition) return;
    var loc = rendition.currentLocation(); var cfi = loc && loc.start ? loc.start.cfi : null;
    var list = S.loadList(currentBookId, 'notes');
    list.push({ cfi: cfi, label: 'Chapter ' + chapterIndex(loc && loc.start ? loc.start.href : ''), text: text, at: Date.now() });
    S.saveList(currentBookId, 'notes', list); inp.value = ''; renderSideLists(); S.toast('Note saved.', 'success');
  };
  document.addEventListener('click', function (e) {
    var bm = e.target.closest('[data-bm]'); if (bm) { var b = S.loadList(currentBookId, 'bookmarks')[+bm.dataset.bm]; if (b && b.cfi) rendition.display(b.cfi); closePanels(); return; }
    var bmd = e.target.closest('[data-bm-del]'); if (bmd) { var l = S.loadList(currentBookId, 'bookmarks'); l.splice(+bmd.dataset.bmDel, 1); S.saveList(currentBookId, 'bookmarks', l); renderSideLists(); return; }
    var hl = e.target.closest('[data-hl]'); if (hl) { var h = S.loadList(currentBookId, 'highlights')[+hl.dataset.hl]; if (h && h.cfi) rendition.display(h.cfi); closePanels(); return; }
    var hld = e.target.closest('[data-hl-del]'); if (hld) { var l2 = S.loadList(currentBookId, 'highlights'); var gone = l2[+hld.dataset.hlDel]; l2.splice(+hld.dataset.hlDel, 1); S.saveList(currentBookId, 'highlights', l2); if (gone && gone.cfi) { try { rendition.annotations.remove(gone.cfi, 'highlight'); } catch (e2) {} } renderSideLists(); return; }
    var nd = e.target.closest('[data-note-del]'); if (nd) { var l3 = S.loadList(currentBookId, 'notes'); l3.splice(+nd.dataset.noteDel, 1); S.saveList(currentBookId, 'notes', l3); renderSideLists(); return; }
  });
  var si = $('searchInput'); if (si) si.addEventListener('input', function () { clearTimeout(searchTimer); searchTimer = setTimeout(function () { doSearch(si.value); }, 350); });
  var flipStage = $('flipStage');
  if (flipStage) {
    flipStage.addEventListener('click', function (e) {
      if (mode !== 'flipbook') return;
      var r = flipStage.getBoundingClientRect();
      var x = (e.clientX - r.left) / r.width;
      if (x < 0.35) flipStep(-1); else if (x > 0.65) flipStep(1);
    });
    var touchX = null;
    flipStage.addEventListener('touchstart', function (e) { touchX = e.changedTouches[0].clientX; }, { passive: true });
    flipStage.addEventListener('touchend', function (e) {
      if (touchX === null || mode !== 'flipbook') return;
      var dx = e.changedTouches[0].clientX - touchX; touchX = null;
      if (Math.abs(dx) > 40) flipStep(dx < 0 ? 1 : -1);
    }, { passive: true });
  }
  document.addEventListener('keydown', function (e) {
    if (!rendition) return;
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT')) return;
    if ((e.ctrlKey || e.metaKey) && (e.key === 'p' || e.key === 's' || e.key === 'c')) { e.preventDefault(); return; }
    if (e.key === 'ArrowRight') { e.preventDefault(); mode === 'flipbook' ? flipStep(1) : rendition.next(); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); mode === 'flipbook' ? flipStep(-1) : rendition.prev(); }
    else if (e.key === 'f' || e.key === 'F') setMode(mode === 'flipbook' ? 'original' : 'flipbook');
    else if (e.key === 'b' || e.key === 'B') { var b = $('bookmarkBtn'); if (b) b.click(); }
    else if (e.key === 'Escape') { closePanels(); if (S.isFullscreen()) S.exitFullscreenDoc().catch(function () {}); }
  });
  armAutoHide(); renderSideLists();
});
