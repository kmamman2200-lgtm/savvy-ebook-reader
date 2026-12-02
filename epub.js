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
var scrubbing = false; // page scrubber is being dragged — updateProgressUI must not fight it
var gestureTurnAt = 0; // echo guard: the click after a gesture turn is ignored

// The sample files are one short original excerpt, "Vocab Savvy —
// Sample Excerpt" — never present them under their test filenames.
var SAMPLE_TITLES = {
  'sample-test-3page.pdf': 'Vocab Savvy',
  'vocab-savvy-sample.pdf': 'Vocab Savvy',
  'sample-test-2chapter.epub': 'Vocab Savvy',
  'vocab-savvy-sample.epub': 'Vocab Savvy'
};
function displayName(name) { return SAMPLE_TITLES[name] || name; }

// ---- EPUB reading-area renovation (2026-12-02, agent 3) -------------
// Smart Reading typography, injected into each chapter document by the
// content hook in loadEpub(). Every rule is scoped under html.savvy-smart
// (toggled per mode by applySmartClass), so Original Page and Flipbook
// keep the EPUB's own layout untouched. Drop cap on the chapter's first
// paragraph + a fleuron ornament under chapter headings; colours are
// theme-aware (emerald on light paper, sage-mist on Night) and AA.
var SMART_CSS = [
  'html.savvy-smart body>p:first-of-type::first-letter,',
  'html.savvy-smart body>section:first-of-type>p:first-of-type::first-letter,',
  'html.savvy-smart body>div:first-of-type>p:first-of-type::first-letter{',
  'font-size:3.1em;font-weight:700;line-height:.82;float:left;',
  'padding:.08em .14em 0 0;color:#174C3A;}',
  'html.savvy-smart.savvy-theme-dark body>p:first-of-type::first-letter,',
  'html.savvy-smart.savvy-theme-dark body>section:first-of-type>p:first-of-type::first-letter,',
  'html.savvy-smart.savvy-theme-dark body>div:first-of-type>p:first-of-type::first-letter{color:#A9C6B2;}',
  'html.savvy-smart h1::after,html.savvy-smart h2::after{',
  'content:"❦";display:block;text-align:center;font-size:.6em;line-height:1;',
  'color:#8A6A24;margin:.5em 0 0;}',
  'html.savvy-smart.savvy-theme-dark h1::after,html.savvy-smart.savvy-theme-dark h2::after{color:#A9C6B2;}'
].join('\n');
function applySmartClass(contents) {
  try {
    var doc = contents && contents.document;
    if (!doc || !doc.documentElement) return;
    var el = doc.documentElement;
    el.classList.toggle('savvy-smart', mode === 'smart');
    el.classList.toggle('savvy-theme-dark', prefs.theme === 'dark');
    el.classList.toggle('savvy-theme-sepia', prefs.theme === 'sepia');
  } catch (e) {}
}
// Empty state: the viewer + flipbook overlay stay hidden until a book
// really opens (CSS: .reader-stage:not(.has-book) hides them), and no
// toolbar shows until then either (CSS: .reader-page.no-book).
// ITEM 2 FIX (2026-12-02): mirror the PDF fix — hide the card directly
// (hidden attribute) as well as via every class hook (stage + shell
// .has-book, main not .no-book — see styles.css), so a single missing
// or mismatched CSS rule can never leave the "No book open yet" card
// on screen above the book again. Called in loadEpub() before the
// first page is displayed, so the card is gone before rendering.
function setHasBook(on) {
  var st = $('readerStage'); if (st) st.classList.toggle('has-book', !!on);
  var m = $('main'); if (m) m.classList.toggle('no-book', !on);
  var shell = $('readerShell'); if (shell) shell.classList.toggle('has-book', !!on);
  var empty = $('epubEmpty'); if (empty) empty.hidden = !!on;
}
// Flipbook frame: size the reading frame to fill the viewport below the
// (sticky) toolbar, instead of the fixed 62vh that left a cream void
// around the spread. The toolbar never auto-hides in Flipbook mode, so
// its measured height is stable; in fullscreen the .is-fullscreen CSS
// sizing governs instead, so this does nothing there.
function fitFlipbookFrame() {
  if (mode !== 'flipbook' || !rendition || S.isFullscreen()) return;
  var viewer = $('epubViewer'), bar = $('readerToolbar'), stage = $('readerStage');
  if (!viewer) return;
  var barH = bar ? Math.round(bar.getBoundingClientRect().height) : 0;
  var h = Math.max(420, Math.round(window.innerHeight - barH - 24));
  viewer.style.height = h + 'px';
  try { rendition.resize(); } catch (e) {}
  // Bring the frame into view just below the sticky toolbar.
  if (stage) {
    var top = stage.getBoundingClientRect().top + window.scrollY - barH - 12;
    if (top > window.scrollY + 4) {
      window.scrollTo({ top: top, behavior: S.reducedMotion() ? 'auto' : 'smooth' });
    }
  }
}

function $(id) { return document.getElementById(id); }
function status(msg) { var el = $('epubStatus'); if (el) el.textContent = msg; }
function setTitle(n) { var el = $('bookTitle'); if (el) el.textContent = n; }

var THEMES = {
  light: { body: { background: '#FCFBF7', color: '#202522' } },
  paper: { body: { background: '#F7F4EC', color: '#202522' } },
  sepia: { body: { background: '#F5EEDD', color: '#433422' } },
  dark: { body: { background: '#14201B', color: '#EDEBE2' } }
};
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
      // Belt and braces: the serif must land on the chapter body itself
      // in Smart Reading, not only on the rendition's default rule.
      rendition.themes.override('body', { 'font-family': fontFamily() }, true);
      rendition.themes.override('line-height', String(prefs.lineHeight), true);
      rendition.themes.override('p', { 'margin-bottom': prefs.paraSpacing + 'px' }, true);
    } else {
      // Original Page mode: keep the EPUB's own fonts/sizes; only theme bg.
      rendition.themes.fontSize('100%');
    }
  } catch (e) {}
  // Drop cap / chapter ornament live or die with Smart Reading.
  try { currentContents().forEach(function (c) { applySmartClass(c); }); } catch (e) {}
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
    var pct = progressPercent(loc);
    var bar = $('progressBar'); if (bar) bar.style.width = pct + '%';
    var wrap = $('progressWrap'); if (wrap) wrap.setAttribute('aria-valuenow', String(pct));
    var label = positionLabel(pct, loc.start.href);
    var lbl = $('progressLabel');
    if (lbl) lbl.textContent = label;
    var info = $('pageInfo'); if (info) info.textContent = label;
    var pill = $('epubFloatPill'); if (pill) pill.textContent = label;
    var scrub = $('epubScrub');
    if (scrub && !scrubbing) { scrub.value = String(pct); updateScrubBubble(pct, false); }
    updateBookmarkMark();
  } catch (e) {}
}
// PREMIUM PAGE MOVEMENT — EPUB (item 7): the old value was stuck because
// book.locations.generate(600) produced only 4 locations for the whole
// Vocab Savvy sample (0/33/67/100%), and locationFromCfi reports the
// NEXT location boundary — so the second half of chapter 1 and the start
// of chapter 2 both read 67%. Locations are now generated every 150
// characters (~14 locations for the sample, ~4-8% steps), so the bar
// moves with the real position. Verified in Node against the real
// ePub.js 0.3.93 + the real sample EPUB (see sweep test: ch1 0/8/23/
// 38/54/62%, ch2 62/69/92/100%). If locations are ever unavailable,
// fall back to chapter position + page-within-chapter fraction —
// still real movement, never a constant.
function progressPercent(loc) {
  var pct = null;
  try {
    if (book && book.locations && book.locations.length()) {
      var p = book.locations.percentageFromCfi(loc.start.cfi);
      if (typeof p === 'number' && isFinite(p)) pct = Math.round(p * 100);
    }
  } catch (e) {}
  if (pct === null) {
    var ci = chapterIndexNum(loc.start.href);
    var total = tocItems.length || 1;
    if (ci >= 0) {
      var d = loc.start.displayed || {};
      var within = 0;
      if (d.total > 1) within = Math.max(0, Math.min(1, ((d.page || 1) - 1) / (d.total - 1)));
      pct = Math.round(((ci + within) / total) * 100);
    } else pct = 0;
  }
  return Math.max(0, Math.min(100, pct));
}
// "Ch 1 of 2 · 33%" (the cover page, which is not a chapter, reads
// "Cover"). One label for the progress line, the popover page info
// and the floating pill, so they can never disagree.
function positionLabel(pct, href) {
  var ci = chapterIndex(href);
  if (ci === '—') {
    return (String(href || '').indexOf('cover') >= 0) ? 'Cover' : pct + '%';
  }
  return 'Ch ' + ci + ' · ' + pct + '%';
}
// Scrubber bubble: the chapter + percentage at the scrub position
// (shown while dragging). Resolves the chapter from the CFI at that
// percentage via the spine — no invented data.
function updateScrubBubble(pct, show) {
  var bub = $('epubScrubBubble'); if (!bub) return;
  bub.hidden = !show;
  if (!show) return;
  var label = pct + '%';
  try {
    if (book && book.locations && book.locations.length()) {
      var cfi = book.locations.cfiFromPercentage(pct / 100);
      if (cfi) {
        var m = /\/6\/(\d+)!/.exec(cfi);
        if (m) {
          var idx = Math.round(parseInt(m[1], 10) / 2) - 1;
          var items = (book.spine && book.spine.spineItems) || [];
          var item = items[idx];
          if (item) label = 'Ch ' + chapterIndex(item.href) + ' · ' + pct + '%';
        }
      }
    }
  } catch (e) {}
  bub.textContent = label;
  bub.style.left = pct + '%';
}
function scrubGo(pct) {
  if (!book || !rendition) return;
  try {
    if (book.locations && book.locations.length()) {
      var cfi = book.locations.cfiFromPercentage(pct / 100);
      if (cfi) { rendition.display(cfi); return; }
    }
  } catch (e) {}
  // No locations (yet): jump by chapter fraction instead.
  if (tocItems.length) {
    var i = Math.max(0, Math.min(tocItems.length - 1, Math.floor(pct / 100 * tocItems.length)));
    var t = tocItems[i];
    if (t && t.href) rendition.display(t.href);
  }
}
// One-tap bookmark, with a small gold ribbon in the page margin while
// the current place is bookmarked.
function currentCfi() {
  try { var l = rendition.currentLocation(); return l && l.start ? l.start.cfi : null; } catch (e) { return null; }
}
function updateBookmarkMark() {
  var mark = $('bookmarkMark'), btn = $('bookmarkBtn');
  var cfi = currentCfi();
  var has = !!cfi && S.loadList(currentBookId, 'bookmarks').some(function (b) { return b.cfi === cfi; });
  if (mark) mark.hidden = !has;
  if (btn) btn.setAttribute('aria-pressed', has ? 'true' : 'false');
}
function chapterIndexNum(href) {
  if (!href) return -1;
  return tocItems.findIndex(function (t) { return href && t.href && href.indexOf(t.href.split('#')[0]) >= 0; });
}
function chapterIndex(href) {
  var i = chapterIndexNum(href);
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
  updateBookmarkMark();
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
  // Same chapter list in the floating bar's "Go to chapter" control.
  var go2 = $('epubGoChapter');
  if (go2) go2.innerHTML = '<option value="">—</option>' + tocItems.map(function (t, i) {
    return '<option value="' + i + '">' + S.escapeHtml(t.label || 'Chapter ' + (i + 1)) + '</option>';
  }).join('');
}

// ---- EPUB loading ---------------------------------------------------------
// Reload restore: every step of opening a book used to be an unbounded
// await — if the IndexedDB read, the sample fetch, or the ePub.js
// rendition setup ever stalled, the promise never settled, the status
// froze at "Opening …" and the sample button stayed disabled forever,
// on reload and on every retry. withTimeout turns a stall into a plain,
// retryable error instead, and openSeq makes a retry supersede a stale
// attempt so a late success cannot clobber the new book. Mirrors the
// PDF reader (reader.js) exactly: same helper names, same timeouts.
var OPEN_STEP_TIMEOUT_MS = 10000; // one step (book ready, first display) — generous for a real book on a slow connection
var openSeq = 0;
function beginOpen() { return ++openSeq; }
function withTimeout(promise, ms, label) {
  return new Promise(function (resolve, reject) {
    var done = false;
    var timer = setTimeout(function () {
      if (done) return; done = true;
      reject(new Error(label + ' timed out after ' + Math.round(ms / 1000) + ' seconds. Please try again.'));
    }, ms);
    promise.then(function (v) { if (!done) { done = true; clearTimeout(timer); resolve(v); } },
      function (e) { if (!done) { done = true; clearTimeout(timer); reject(e); } });
  });
}
async function loadEpub(data, name, id, seq) {
  if (seq === undefined) seq = openSeq;
  currentBookName = displayName(name); currentBookId = id; setTitle(displayName(name));
  S.adoptLegacyState(id, name); // C1: carry over state saved under 'local-<filename>'
  if (typeof ePub === 'undefined') {
    // Throw (not a silent return): the callers re-enable the sample
    // button / show a retryable message on error, and a silent return
    // would leave the button stuck on "Opening the free sample…".
    throw new Error('EPUB library (ePub.js) could not load — check your internet connection and reload. The file itself was not sent anywhere.');
  }
  status('Opening ' + displayName(name) + '…');
  if (rendition) { try { rendition.destroy(); } catch (e) {} }
  book = ePub(data);
  var saved = S.loadProgress(id);
  rendition = book.renderTo('epubViewer', {
    width: '100%', height: '100%',
    flow: 'paginated', spread: 'always', minSpreadWidth: 760
  });
  // Smart Reading typography: inject the drop-cap / chapter-ornament
  // stylesheet into every chapter document as it loads (scoped to
  // html.savvy-smart, so the other modes are unaffected).
  try {
    if (rendition.hooks && rendition.hooks.content) {
      rendition.hooks.content.register(function (contents) {
        try {
          var doc = contents.document;
          if (doc && !doc.getElementById('savvy-smart-style')) {
            var st = doc.createElement('style');
            st.id = 'savvy-smart-style';
            st.textContent = SMART_CSS;
            (doc.head || doc.documentElement).appendChild(st);
          }
        } catch (e) {}
        applySmartClass(contents);
      });
    }
  } catch (e) {}
  // Premium Page Movement: gestures + keyboard inside each chapter
  // document (the rendition is an iframe — the parent document never
  // sees these events). Registered once per rendition, not per hook
  // call, so a chapter reload never double-wires.
  try {
    if (rendition.hooks && rendition.hooks.content) {
      rendition.hooks.content.register(function (contents) {
        try { attachEpubGestures(contents); } catch (e) {}
      });
    }
  } catch (e) {}
  rendition.on('relocated', function (loc) { saveProgress(loc.start.cfi); renderSideLists(); });
  rendition.on('selected', function (cfiRange, contents) {
    var text = contents.window.getSelection().toString().trim();
    if (text) window.__epubSelection = { cfi: cfiRange, text: text };
  });
  // book.ready resolves once ePub.js has parsed the package (the CDN
  // library + the service worker are both on this path, so a stalled
  // load becomes a retryable timeout, never a frozen "Opening …").
  await withTimeout(book.ready, OPEN_STEP_TIMEOUT_MS, 'Opening ' + displayName(name));
  if (seq !== openSeq) return; // superseded by a newer open — stop touching the UI
  setHasBook(true); // the book really opened: hide the empty state.
  tocItems = (book.navigation && book.navigation.toc) || [];
  renderTOC(); renderSideLists();
  try { await withTimeout(book.locations.generate(150), OPEN_STEP_TIMEOUT_MS, 'Preparing the progress bar'); } catch (e) {}
  // 150 (not 600): see progressPercent() — 600-char breaks gave the
  // whole sample book only 4 locations, so the progress bar could only
  // ever read 0/33/67/100% and stuck at 67% across chapters.
  // Restore highlights as annotations.
  S.loadList(id, 'highlights').forEach(function (h) {
    if (h.cfi) { try { rendition.annotations.highlight(h.cfi, {}, function () {}, 'hl', { fill: h.color || '#ffe58a', 'fill-opacity': '0.4' }); } catch (e) {} }
  });
  setMode(saved && saved.mode ? saved.mode : mode, true);
  applyPrefs();
  if (saved && saved.cfi) {
    try { await withTimeout(rendition.display(saved.cfi), OPEN_STEP_TIMEOUT_MS, 'Opening your saved place'); }
    catch (e) { await withTimeout(rendition.display(), OPEN_STEP_TIMEOUT_MS, 'Opening the first page'); }
  }
  else await withTimeout(rendition.display(), OPEN_STEP_TIMEOUT_MS, 'Opening the first page');
  if (seq !== openSeq) return; // superseded — the newer open owns the UI now
  if (mode === 'flipbook') fitFlipbookFrame();
  status('Reading: ' + displayName(name) + ' — your place is saved automatically.');
  wakeChevrons(); // start the chevron idle-fade cycle now a book is open
}
async function loadSavedBook(id, seq) {
  if (seq === undefined) seq = openSeq;
  // Bounded read from the saved library (IndexedDB): a stalled read
  // becomes an error the caller can show, never a frozen page.
  var b = await withTimeout(S.loadSavedBook(id), 5000, 'Reading the saved book from this browser');
  if (b && (b.format === 'epub' || /\.epub$/i.test(b.name || ''))) await loadEpub(b.data, b.name, b.id, seq);
  else if (b) status('That saved book is a PDF. Open it in the PDF reader instead.');
  else {
    var msg = 'That saved book was not found in this browser. Please upload the EPUB again on the home page.';
    status(msg);
    var es = $('emptyStatus'); if (es) es.textContent = msg;
  }
}

function setMode(m, silent) {
  mode = m; prefs.mode = m;
  // Mode class on the stage drives the reading-frame sizing in CSS:
  // Smart Reading gets the narrow ~68ch column, Flipbook gets the
  // viewport-filling frame; Original Page keeps the wide frame.
  var stage = $('readerStage');
  if (stage) {
    stage.classList.remove('mode-smart', 'mode-original', 'mode-flipbook');
    stage.classList.add('mode-' + m);
  }
  // Leaving Flipbook: drop the fitted frame height so the other modes
  // go back to their normal 72vh frame.
  if (m !== 'flipbook') { var v = $('epubViewer'); if (v) v.style.height = ''; }
  // EPUB has ONE rendition container (#epubViewer): Smart and Original differ
  // only in rendition settings (reflow overrides vs publisher layout), and
  // Flipbook is an animation overlay on top of the same rendition.
  var flip = $('view-flipbook'); if (flip) flip.hidden = (m !== 'flipbook');
  applyPrefs();
  revealToolbar();
  wakeChevrons();
  if (m === 'flipbook') { ensureToolbarVisible(); fitFlipbookFrame(); }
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
      // The leaf is visible ONLY while it turns: at rest it is a blank
      // white panel that used to cover the right page of the spread and
      // make Flipbook look like an empty cream void.
      leaf.classList.add('is-turning');
      leaf.classList.remove('anim-forward', 'anim-back');
      void leaf.offsetWidth; // restart animation
      leaf.classList.add(dir > 0 ? 'anim-forward' : 'anim-back');
      var finished = false;
      var finish = function () {
        if (finished) return; finished = true;
        leaf.classList.remove('anim-forward', 'anim-back', 'is-turning');
        clearCover();
        flipBusy = false;
      };
      leaf.addEventListener('animationend', function handler() {
        leaf.removeEventListener('animationend', handler);
        finish();
      }, { once: true });
      setTimeout(finish, 1300); // safety (matches the slow .95s turn + settle)
    } catch (e) {
      // Never trap the reader: clear the artifice and just turn the page.
      try { clearCover(); } catch (e2) {}
      try { leaf.classList.remove('is-turning', 'anim-forward', 'anim-back'); } catch (e3) {}
      flipBusy = false;
      go();
    }
  })();
}

// ---- Premium Page Movement: one shared "turn one page" step -----------
// Used by the floating bar, the edge chevrons, edge taps, swipe/drag
// and the arrow keys alike, so every gesture moves exactly one page
// (or one spread in Flipbook). Mirrors the PDF reader's turnPage.
function turnPage(dir) {
  if (!rendition) return;
  wakeChevrons(); // keep the chevrons visible through the turn (feedback)
  if (mode === 'flipbook') { flipStep(dir); return; }
  animateViewerTurn(dir);
  if (dir > 0) rendition.next(); else rendition.prev();
  if (prefs.sound) S.playTurnSound();
}
// Short slide-and-settle on the reading frame while the page turns
// (transform/opacity only; skipped entirely under reduced motion).
function animateViewerTurn(dir) {
  if (S.reducedMotion()) return;
  var w = $('epubViewerWrap'); if (!w) return;
  w.classList.remove('turn-next', 'turn-prev');
  void w.offsetWidth; // restart the animation
  w.classList.add(dir > 0 ? 'turn-next' : 'turn-prev');
  w.addEventListener('animationend', function () { w.classList.remove('turn-next', 'turn-prev'); }, { once: true });
  setTimeout(function () { w.classList.remove('turn-next', 'turn-prev'); }, 300); // safety
}
// ---- Premium Page Movement: edge tap + swipe/drag inside the EPUB -----
// The rendition lives in its own iframe documents, so the gestures that
// turn pages in Smart / Original mode are attached per chapter document
// through the content hook (the parent document never sees these events).
// Mirrors the PDF reader's attachPageGestures: a tap in the outer ~15%
// turns the page, and a mostly-horizontal swipe/drag over 50px turns it
// with a short slide. Vertical scrolling is never hijacked (a
// mostly-vertical move is left alone, and any move over 12px is not a
// tap). Links keep working, a long press stays a selection, and a drag
// that selects text stays a selection — in Smart Reading the mouse keeps
// text selection, so only touch drags turn there; in Original the mouse
// drag turns too (same rule as the PDF reader).
function attachEpubGestures(contents) {
  var doc, win;
  try { doc = contents.document; win = contents.window; } catch (e) { return; }
  if (!doc || !win || doc.__savvyGestures) return;
  doc.__savvyGestures = true;
  // Horizontal drags need pointer moves delivered, while vertical
  // scrolling stays with the browser (same touch-action as the PDF
  // reader's views).
  try {
    if (doc && !doc.getElementById('savvy-gesture-style')) {
      var gst = doc.createElement('style');
      gst.id = 'savvy-gesture-style';
      gst.textContent = 'html,body{touch-action:pan-y}';
      (doc.head || doc.documentElement).appendChild(gst);
    }
  } catch (e) {}
  var frame = null;
  try { frame = win.frameElement || null; } catch (e) {}
  var startX = 0, startY = 0, startT = 0, tracking = false, dragging = false, hadSelection = false;
  function slideFrame(dx) {
    if (!frame || S.reducedMotion()) return;
    try {
      frame.style.transition = 'none';
      var cap = 60, tx = Math.max(-cap, Math.min(cap, dx * 0.35));
      frame.style.transform = 'translateX(' + tx + 'px)';
    } catch (e) {}
  }
  function clearSlide() {
    if (!frame) return;
    try {
      if (S.reducedMotion()) { frame.style.transition = ''; frame.style.transform = ''; return; }
      frame.style.transition = 'transform 180ms ease';
      frame.style.transform = '';
      setTimeout(function () { try { frame.style.transition = ''; } catch (e2) {} }, 200);
    } catch (e) {}
  }
  doc.addEventListener('pointerdown', function (e) {
    if (e.button !== undefined && e.button !== 0) return;
    if (e.target && e.target.closest && e.target.closest('a[href],button,input,select,textarea')) return;
    startX = e.clientX; startY = e.clientY; startT = Date.now();
    tracking = true; dragging = false;
    try { var sel = win.getSelection(); hadSelection = !!(sel && !sel.isCollapsed); } catch (err) { hadSelection = false; }
    wakeChevrons();
  });
  doc.addEventListener('pointermove', function (e) {
    if (!tracking) return;
    var dx = e.clientX - startX, dy = e.clientY - startY;
    if (!dragging && Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy) * 1.2) {
      if (e.pointerType === 'mouse' && mode === 'smart') return; // keep mouse text selection in Smart
      dragging = true;
    }
    if (dragging) slideFrame(dx);
  });
  function endGesture(e) {
    if (!tracking) return;
    tracking = false;
    var dx = e.clientX - startX, dy = e.clientY - startY;
    clearSlide();
    if (dragging) {
      dragging = false;
      if (Math.abs(dx) > 50 && Date.now() - startT < 1200) {
        gestureTurnAt = Date.now();
        // A fast flick over text leaves a stray selection behind — clear it.
        try { var sel = win.getSelection(); if (sel) sel.removeAllRanges(); } catch (err) {}
        turnPage(dx < 0 ? 1 : -1);
      }
      return;
    }
    if (Math.abs(dx) > 12 || Math.abs(dy) > 12) return; // a scroll, not a tap
    if (Date.now() - startT > 600) return; // long press — selecting, not turning
    if (hadSelection) return; // extending a selection, not turning
    if (e.target && e.target.closest && e.target.closest('a[href]')) return; // links work
    var w = win.innerWidth || 1;
    var x = e.clientX / w;
    if (x < 0.15) { gestureTurnAt = Date.now(); turnPage(-1); }
    else if (x > 0.85) { gestureTurnAt = Date.now(); turnPage(1); }
  }
  doc.addEventListener('pointerup', endGesture);
  doc.addEventListener('pointercancel', function () { tracking = false; dragging = false; clearSlide(); });
  // Touch fallback for browsers without Pointer Events in the iframe.
  if (!win.PointerEvent) {
    var tsX = 0, tsY = 0, tsT = 0;
    doc.addEventListener('touchstart', function (e) {
      var t = e.changedTouches[0]; tsX = t.clientX; tsY = t.clientY; tsT = Date.now();
    }, { passive: true });
    doc.addEventListener('touchend', function (e) {
      var t = e.changedTouches[0];
      var dx = t.clientX - tsX, dy = t.clientY - tsY;
      if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.5 && Date.now() - tsT < 900) {
        gestureTurnAt = Date.now(); turnPage(dx < 0 ? 1 : -1);
      }
    }, { passive: true });
  }
  // Keyboard from the reading position: focus is inside this iframe
  // document, so the parent document's keydown handler never fires
  // while the reader is actually reading. Same shortcuts as the PDF
  // reader (and as the parent handler below), focus-safe.
  doc.addEventListener('keydown', function (e) {
    if (!rendition) return;
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT')) return;
    if (e.key === 'ArrowRight') { e.preventDefault(); turnPage(1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); turnPage(-1); }
    else if (e.key === 'f' || e.key === 'F') setMode(mode === 'flipbook' ? 'original' : 'flipbook');
    else if (e.key === 'b' || e.key === 'B') { var b = $('bookmarkBtn'); if (b) b.click(); }
    else if (e.key === 'Escape') { closePanels(); if (S.isFullscreen()) S.exitFullscreenDoc().catch(function () {}); }
  });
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
// needs it.
// ITEM 5 FIX (2026-12-02): same as the PDF reader — the old 4s timer
// hid the toolbar while the Aa dialog was open, because its only guard
// was "no .reader-panel open" and #settingsPopover is not a
// .reader-panel (it is a child of the toolbar, so it faded with it and
// the shared popover observer then closed it). The fade is kept, but
// the timer now NEVER hides while the Aa dialog is open, while the
// pointer is over the toolbar, while focus is inside it, or while a
// reader panel is open — it re-arms for another 4s instead.
function revealToolbar() {
  var bar = $('readerToolbar'); if (!bar) return;
  bar.classList.remove('auto-hidden');
  clearTimeout(idleTimer);
  // The chrome fades away after a few seconds of reading, in every
  // mode, and returns on the next tap, mouse move or key press (see
  // armAutoHide). It is never unreachable: revealToolbar also runs on
  // mode change and on entering fullscreen.
  idleTimer = setTimeout(function () {
    if (!book) return;
    var pop = $('settingsPopover');
    if (pop && !pop.hidden) { revealToolbar(); return; } // Aa dialog open — re-check later, never hide under it
    if (bar.matches(':hover')) { revealToolbar(); return; } // pointer on the toolbar / its popover
    if (bar.contains(document.activeElement)) { revealToolbar(); return; } // keyboard focus inside the toolbar
    if (document.querySelector('.reader-panel:not([hidden])')) { revealToolbar(); return; }
    bar.classList.add('auto-hidden');
  }, 4000);
}
function ensureToolbarVisible() {
  var bar = $('readerToolbar'); if (!bar) return;
  revealToolbar();
  var r = bar.getBoundingClientRect();
  if (r.bottom < 0) bar.scrollIntoView({ block: 'start' });
}
function armAutoHide() {
  ['mousemove', 'touchstart', 'keydown'].forEach(function (ev) { document.addEventListener(ev, revealToolbar, { passive: true }); });
  // ITEM 5 FIX: reveal on ANY interaction — pointerdown and focusin
  // as well — and cancel the idle timer outright while the pointer is
  // over the toolbar or focus is inside it; leaving re-arms it. Same
  // as the PDF reader (see reader.js armAutoHide).
  document.addEventListener('pointerdown', revealToolbar, { passive: true });
  document.addEventListener('focusin', revealToolbar);
  var bar = $('readerToolbar');
  if (bar) {
    bar.addEventListener('pointerenter', function () { clearTimeout(idleTimer); bar.classList.remove('auto-hidden'); });
    bar.addEventListener('focusin', function () { clearTimeout(idleTimer); bar.classList.remove('auto-hidden'); });
    bar.addEventListener('pointerleave', revealToolbar);
    bar.addEventListener('focusout', revealToolbar);
  }
  revealToolbar();
}

// ---- Transparent edge chevrons: idle fade --------------------------------
// The edge chevrons stay light and translucent while reading and fade to
// near-invisible after ~3.5s without pointer interaction (only opacity
// changes, so they stay tappable and never shift layout). Any mouse move,
// touch, key press, pointer move over the stage, keyboard focus on a
// chevron, or page turn wakes them again. Under prefers-reduced-motion
// there is no idle fade at all: the chevrons simply stay at their
// default translucent state and the tap still works (the CSS transition
// is also killed there). Mirrors the PDF reader's wakeChevrons.
var chevIdleTimer = null;
function wakeChevrons() {
  var cp = $('epubFloatPrev'), cn = $('epubFloatNext');
  if (cp) cp.classList.remove('chev-idle');
  if (cn) cn.classList.remove('chev-idle');
  clearTimeout(chevIdleTimer);
  if (S.reducedMotion() || !book) return;
  chevIdleTimer = setTimeout(function () {
    if (cp) cp.classList.add('chev-idle');
    if (cn) cn.classList.add('chev-idle');
  }, 3500);
}
function armChevronIdle() {
  ['mousemove', 'touchstart', 'keydown'].forEach(function (ev) { document.addEventListener(ev, wakeChevrons, { passive: true }); });
  var stage = $('readerStage');
  if (stage) stage.addEventListener('pointermove', wakeChevrons, { passive: true });
  ['epubFloatPrev', 'epubFloatNext'].forEach(function (id) {
    var b = $(id);
    if (b) { b.addEventListener('focus', wakeChevrons); b.addEventListener('pointerenter', wakeChevrons); }
  });
}

// ---- fullscreen (fixed 2026-12-02; failure UX fixed 2026-12-02) ----------
// The whole .reader-shell (toolbar + stage) goes fullscreen, so the
// Exit Fullscreen button stays reachable. Failures are shown as a plain
// message instead of failing silently, and the rendition re-lays out to
// fill the screen once the fullscreen layout settles. Escape exits
// natively (the browser consumes it); the keydown handler below is only
// a fallback for embedded contexts that deliver the key.
// Failure UX: the rejection is classified (S.fullscreenFailureKind) —
// a real permission/embed block is shown once, plainly, and never
// retried; a transient failure is retried once in the same user
// gesture before any message appears.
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
  // (agent 3) In Flipbook mode the viewer carries an inline height that
  // sizes the frame below the toolbar; in fullscreen the .is-fullscreen
  // CSS sizing governs instead, so clear the inline height on entry
  // and re-fit it on exit. The Fullscreen button itself is untouched.
  if (fs && mode === 'flipbook') { var fv = $('epubViewer'); if (fv) fv.style.height = ''; }
  if (!fs && mode === 'flipbook') setTimeout(fitFlipbookFrame, 120);
}
function toggleFullscreen() {
  var shell = $('readerShell') || $('readerStage');
  if (!shell) return;
  if (S.isFullscreen()) { S.exitFullscreenDoc().catch(function () {}); return; }
  var tried = false;
  function attempt() {
    S.requestFullscreenEl(shell).catch(function (err) {
      var kind = S.fullscreenFailureKind(err);
      if (kind === 'transient' && !tried) { tried = true; attempt(); return; }
      var text = S.fullscreenFailureText(kind);
      status(text.status);
      S.toast(text.toast);
    });
  }
  attempt();
}

document.addEventListener('DOMContentLoaded', function () {
  S.fillWatermark(); applyPrefs();
  // Initial reading-mode class on the stage (Smart Reading's narrow
  // column / Flipbook's viewport frame) — setMode() refreshes it later.
  var stage0 = $('readerStage'); if (stage0) stage0.classList.add('mode-' + mode);
  if (typeof ePub === 'undefined') status('EPUB library (ePub.js) could not load from the CDN — check your internet connection and reload. Nothing was uploaded.');
  var params = new URLSearchParams(location.search);
  var bookId = params.get('book');
  if (bookId) {
    // Reload restore: the id comes from the URL (?book=…), the bytes
    // come from the saved library (IndexedDB) — never from in-memory
    // state, so a plain reload reopens the same book. A stall becomes
    // a plain message with a next step, never a frozen page.
    status('Opening your saved book…');
    var restoreSeq = beginOpen();
    loadSavedBook(bookId, restoreSeq).catch(function (e) {
      if (restoreSeq !== openSeq) return; // a newer open (sample / picked file) superseded the restore
      var msg = (e && e.message) || 'That saved book was not found in this browser.';
      var detail = /timed out/.test(msg)
        ? 'The saved book took too long to open (' + msg + ') It is still saved in this browser — reload this page to try again, or tap “Open the free sample” below.'
        : msg + ' Please upload the EPUB again on the home page.';
      status(detail);
      var es = $('emptyStatus'); if (es) es.textContent = detail;
    });
  }
  else status('No EPUB loaded yet. Upload an EPUB on the home page, or choose a file below — it stays in your browser.');

  // One open path for every picked or dropped file: an EPUB opens here, a
  // PDF is saved the same way and handed to the PDF reader.
  async function openPickedFile(f) {
    if (!f) return;
    var seq = beginOpen();
    try {
      var buf = await f.arrayBuffer(); S.fillWatermark();
      var isPdf = /\.pdf$/i.test(f.name) || f.type === 'application/pdf';
      // C1: save under the same canonical 'book-…' id as a home upload, so
      // progress/highlights are shared — and put the id in the URL so a
      // reload reopens the same saved book. A stalled save falls back to
      // the throwaway id (as before) so the book still opens from memory.
      var id = 'local-' + f.name;
      try { id = await withTimeout(S.saveBookFile(f.name, isPdf ? 'pdf' : 'epub', buf, f.size), 5000, 'Saving the book in this browser'); } catch (err) {}
      if (isPdf) { location.href = 'reader.html?book=' + encodeURIComponent(id); return; }
      try { history.replaceState(null, '', 'epub.html?book=' + encodeURIComponent(id)); } catch (err) {}
      if (window.SavvyBookOpen) window.SavvyBookOpen('EPUB');
      await loadEpub(buf, f.name, id, seq);
    } catch (e) {
      if (seq !== openSeq) return; // a newer open superseded this one
      var msg = 'Could not open that file — ' + (e && e.message || e) + ' Please try again, or choose another file.';
      status(msg);
      var es = $('emptyStatus'); if (es) es.textContent = msg;
    }
  }
  $('epubFile2').addEventListener('change', function (e) {
    var f = e.target.files[0]; if (f) openPickedFile(f);
  });
  // Designed empty state: "Open the free sample" fetches the site's own
  // 2-chapter EPUB sample and opens it through the same save/open path
  // as the home page (no invented book, nothing sent to a server);
  // "or drop your own PDF / EPUB here" opens the same file picker as
  // before, or takes a dropped file. Moment 1: the cover-opens moment
  // plays, then the first real sentence is on screen.
  var emptySampleBtn = $('emptySampleBtn');
  if (emptySampleBtn) emptySampleBtn.addEventListener('click', async function () {
    var seq = beginOpen(); // a retry supersedes any earlier still-running attempt
    emptySampleBtn.disabled = true;
    emptySampleBtn.textContent = 'Opening the free sample…';
    status('Loading the free sample…');
    var es = $('emptyStatus'); if (es) es.textContent = '';
    var finished = false;
    // Watchdog: this button must never stick disabled for 15+ seconds.
    // If the open has not finished in ~5s, hand the button back with a
    // plain retry state. The first attempt keeps running underneath; a
    // retry supersedes it (openSeq), so a late success cannot clobber
    // the retry's book.
    var watchdog = setTimeout(function () {
      if (finished || seq !== openSeq) return;
      emptySampleBtn.disabled = false;
      emptySampleBtn.textContent = 'Try opening again';
      var msg = 'Still opening the sample — this is taking longer than usual. You can wait, or tap “Try opening again”.';
      if (es) es.textContent = msg;
      status(msg);
    }, 5000);
    try {
      var res = await withTimeout(fetch('test-books/vocab-savvy-sample.epub'), 8000, 'Loading the free sample');
      if (!res.ok) throw new Error('Sample file could not be loaded (' + res.status + ').');
      var buf = await res.arrayBuffer();
      var id = 'local-vocab-savvy-sample.epub';
      try { id = await withTimeout(S.saveBookFile('vocab-savvy-sample.epub', 'epub', buf, buf.byteLength), 5000, 'Saving the sample in this browser'); } catch (err) {}
      try { history.replaceState(null, '', 'epub.html?book=' + encodeURIComponent(id)); } catch (err) {}
      if (window.SavvyBookOpen) window.SavvyBookOpen('EPUB');
      await loadEpub(buf, 'vocab-savvy-sample.epub', id, seq);
      if (seq !== openSeq) return; // a retry superseded this attempt; it owns the button now
      finished = true; clearTimeout(watchdog);
    } catch (e) {
      if (seq !== openSeq) return; // superseded — the newer attempt owns the button
      finished = true; clearTimeout(watchdog);
      var msg = 'Could not load the sample — ' + (e && e.message || e) + ' You can still drop your own EPUB or PDF here, or tap “Try opening again”.';
      if (es) es.textContent = msg;
      status(msg);
      emptySampleBtn.disabled = false;
      emptySampleBtn.textContent = 'Try opening again';
    }
  });
  var emptyChooseBtn = $('emptyChooseBtn');
  if (emptyChooseBtn) emptyChooseBtn.addEventListener('click', function () { var f = $('epubFile2'); if (f) f.click(); });
  // Drop your own book on the empty card.
  var dropZone = $('epubEmpty');
  if (dropZone) {
    ['dragover', 'dragenter'].forEach(function (ev) {
      dropZone.addEventListener(ev, function (e) { e.preventDefault(); dropZone.classList.add('drag-over'); });
    });
    ['dragleave', 'drop'].forEach(function (ev) {
      dropZone.addEventListener(ev, function (e) { e.preventDefault(); dropZone.classList.remove('drag-over'); });
    });
    dropZone.addEventListener('drop', function (e) {
      var f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
      if (f) openPickedFile(f);
    });
  }
  // Keep the Flipbook frame filling the viewport when the window changes.
  var flipResizeTimer = null;
  window.addEventListener('resize', function () {
    if (mode !== 'flipbook') return;
    clearTimeout(flipResizeTimer);
    flipResizeTimer = setTimeout(fitFlipbookFrame, 150);
  });
  document.querySelectorAll('[data-mode-btn]').forEach(function (b) {
    b.addEventListener('click', function () { setMode(b.dataset.modeBtn); });
  });
  // PREMIUM PAGE MOVEMENT — EPUB: the popover Prev/Next go through the
  // same shared turnPage() step as every other gesture (short animated
  // turn + chevron wake + turn sound).
  $('prevBtn').onclick = function () { turnPage(-1); };
  $('nextBtn').onclick = function () { turnPage(1); };
  // PREMIUM PAGE MOVEMENT — EPUB: floating one-tap controls (item 8) +
  // real page scrubber with bubble + "Go to chapter" (item 3). The
  // scrubber previews while dragging and only jumps on release
  // ('change'); the existing Aa-popover chapter select is untouched.
  // The mode words below reuse [data-mode-btn], so the existing mode
  // wiring + applyPrefs() pressed-state sync cover them for free.
  var efp = $('epubFloatPrevBtn'); if (efp) efp.onclick = function () { turnPage(-1); };
  var efn = $('epubFloatNextBtn'); if (efn) efn.onclick = function () { turnPage(1); };
  var ecp = $('epubFloatPrev'); if (ecp) ecp.onclick = function () { turnPage(-1); };
  var ecn = $('epubFloatNext'); if (ecn) ecn.onclick = function () { turnPage(1); };
  var escrub = $('epubScrub');
  if (escrub) {
    escrub.addEventListener('input', function () {
      scrubbing = true;
      var v = parseInt(escrub.value, 10) || 0;
      updateScrubBubble(v, true);
      var pill = $('epubFloatPill'); if (pill) pill.textContent = v + '%';
    });
    escrub.addEventListener('change', function () {
      var v = parseInt(escrub.value, 10) || 0;
      scrubbing = false;
      updateScrubBubble(v, false);
      scrubGo(v);
    });
  }
  var egc = $('epubGoChapter');
  if (egc) egc.addEventListener('change', function () {
    if (egc.value === '' || !rendition) return;
    var t = tocItems[+egc.value];
    if (t && t.href) rendition.display(t.href);
  });
  armChevronIdle();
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
    var at = -1;
    list.forEach(function (b, i) { if (b.cfi === cfi) at = i; });
    if (at >= 0) {
      // One tap again removes it — the margin mark disappears with it.
      list.splice(at, 1); S.saveList(currentBookId, 'bookmarks', list);
      renderSideLists(); status('Bookmark removed.');
      return;
    }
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
      // Echo guard: the click that follows a swipe/drag turn must not
      // turn a second page (see gestureTurnAt in the handlers below).
      if (Date.now() - gestureTurnAt < 350) return;
      var r = flipStage.getBoundingClientRect();
      var x = (e.clientX - r.left) / r.width;
      if (x < 0.35) flipStep(-1); else if (x > 0.65) flipStep(1);
    });
    var touchX = null;
    flipStage.addEventListener('touchstart', function (e) { touchX = e.changedTouches[0].clientX; }, { passive: true });
    flipStage.addEventListener('touchend', function (e) {
      if (touchX === null || mode !== 'flipbook') return;
      var dx = e.changedTouches[0].clientX - touchX; touchX = null;
      if (Math.abs(dx) > 40) { gestureTurnAt = Date.now(); flipStep(dx < 0 ? 1 : -1); }
    }, { passive: true });
    // PREMIUM PAGE MOVEMENT — EPUB (item 2): mouse drag in Flipbook.
    // Mouse only — touch already has the swipe handler above, and a
    // pointer-based handler would double-fire with it. Mirrors the PDF
    // reader's drag: mostly-horizontal drag over 50px turns with a
    // short slide; the click that follows the drag is swallowed by the
    // echo guard in the click handler above.
    var mStartX = 0, mStartY = 0, mTracking = false, mDragging = false;
    flipStage.addEventListener('mousedown', function (e) {
      if (e.button !== 0 || mode !== 'flipbook') return;
      mStartX = e.clientX; mStartY = e.clientY; mTracking = true; mDragging = false;
    });
    flipStage.addEventListener('mousemove', function (e) {
      if (!mTracking) return;
      var mdx = e.clientX - mStartX, mdy = e.clientY - mStartY;
      if (!mDragging && Math.abs(mdx) > 12 && Math.abs(mdx) > Math.abs(mdy) * 1.2) mDragging = true;
      if (mDragging && !S.reducedMotion()) {
        flipStage.style.transition = 'none';
        var cap = 60, tx = Math.max(-cap, Math.min(cap, mdx * 0.35));
        flipStage.style.transform = 'translateX(' + tx + 'px)';
      }
    });
    flipStage.addEventListener('mouseup', function (e) {
      if (!mTracking) return;
      mTracking = false;
      var mdx = e.clientX - mStartX;
      flipStage.style.transition = ''; flipStage.style.transform = '';
      if (mDragging) {
        mDragging = false;
        if (Math.abs(mdx) > 50) { gestureTurnAt = Date.now(); turnPage(mdx < 0 ? 1 : -1); }
      }
    });
    flipStage.addEventListener('mouseleave', function () {
      if (!mTracking) return;
      mTracking = false; mDragging = false;
      flipStage.style.transition = ''; flipStage.style.transform = '';
    });
  }
  document.addEventListener('keydown', function (e) {
    if (!rendition) return;
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT')) return;
    if ((e.ctrlKey || e.metaKey) && (e.key === 'p' || e.key === 's' || e.key === 'c')) { e.preventDefault(); return; }
    if (e.key === 'ArrowRight') { e.preventDefault(); turnPage(1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); turnPage(-1); }
    else if (e.key === 'f' || e.key === 'F') setMode(mode === 'flipbook' ? 'original' : 'flipbook');
    else if (e.key === 'b' || e.key === 'B') { var b = $('bookmarkBtn'); if (b) b.click(); }
    else if (e.key === 'Escape') { closePanels(); if (S.isFullscreen()) S.exitFullscreenDoc().catch(function () {}); }
  });
  armAutoHide(); renderSideLists();
});
