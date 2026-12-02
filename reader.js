// SAVVY Reader — PDF, Phase 06: three reading modes (client-side, local file).
// Mode 1 Smart Reading: reflowable extracted text (real text, never images —
// Bangla stays as Unicode text). Mode 2 Original Page: PDF.js canvas, true
// page proportions, fit/zoom/thumbnails. Mode 3 Flipbook: realistic page-turn
// animation over rendered canvas pages, PDF only here (EPUB flipbook is in epub.js).
// Progress, bookmarks, highlights and notes are saved per book in localStorage.
// pdf.js is self-hosted under vendor/ (3.11.174) and precached by sw.js,
// so the worker loads offline too. Guarded: if the library ever fails to
// load, the reader shows its own error state instead of dying here.
if (typeof pdfjsLib !== 'undefined') pdfjsLib.GlobalWorkerOptions.workerSrc = 'vendor/pdf.worker.min.js';
var S = window.SavvyReader;
var prefs = S.loadPrefs();
var pdfDoc = null, pageNum = 1, scale = 1.2, fitMode = 'page';
// FIX AGENT G (2026-12-02): one zoom state per mode, driven by pinch,
// double-tap, the Aa Zoom buttons, Ctrl/Cmd + +/−/0 and Ctrl+wheel
// alike — Smart reflows the font size, Original multiplies the fit
// scale (the wrap scrolls, so zoomed text can always be panned into
// view), Flipbook scales the stage with pan. See zoomStep/zoomReset.
var zoomFactor = 1, flipZoom = 1, flipPanX = 0, flipPanY = 0;
var currentBookId = 'sample', currentBookName = 'Sample book';
var mode = prefs.mode || 'smart';
var outline = [];
var textCache = {};      // page number -> extracted text
var thumbDone = {};
var flipBusy = false, flipCanvases = {}; // page -> offscreen canvas snapshot
// FIX AGENT H (2026-12-02): a turn pressed mid-turn was silently
// dropped by the flipBusy guard — ArrowLeft right after ArrowRight
// stayed on the same spread (4–5) instead of stepping back to 2–3.
// Turns pressed mid-turn are QUEUED as a signed COUNT, not just the
// latest direction: +1 per forward press, −1 per back press, so
// rapid ArrowRight ×3 queues three forward steps and ArrowLeft
// after ArrowRight nets out instead of being lost. runPendingFlip
// extracts one step at a time, recomputed from the new page, so the
// first ArrowLeft after ArrowRight always steps back one spread.
var pendingFlipDir = 0;
function runPendingFlip() {
  if (!pendingFlipDir) return;
  var d = pendingFlipDir > 0 ? 1 : -1; pendingFlipDir -= d;
  if (mode === 'flipbook' && pdfDoc) {
    if (!flipTo(flipTarget(d), d)) pendingFlipDir = 0; // no turn started (e.g. at the end of the book) — drop the rest of the queue
  } else pendingFlipDir = 0;
}
var searchTimer = null;
var scrubbing = false; // page scrubber is being dragged — updateProgressUI must not fight it
var gestureTurnAt = 0; // last tap/drag page turn, so the flipbook click handler can ignore the echo click

// The sample files are one short original excerpt, "Vocab Savvy —
// Sample Excerpt" — never present them under their test filenames.
var SAMPLE_TITLES = {
  'sample-test-3page.pdf': 'Vocab Savvy',
  'vocab-savvy-sample.pdf': 'Vocab Savvy',
  'sample-test-2chapter.epub': 'Vocab Savvy',
  'vocab-savvy-sample.epub': 'Vocab Savvy'
};
function displayName(name) { return SAMPLE_TITLES[name] || name; }

// Empty state: no toolbar, no progress, no reading views until a book
// really opens. The main element starts with .no-book in the HTML.
// ITEM 2 FIX (2026-12-02): the PDF empty card (#pdfEmpty) never went
// away after a book opened. Root cause: this function only toggled
// .no-book on <main> and .has-book on #readerShell — but there was NO
// CSS rule hiding #pdfEmpty on either of those states (the only hide
// rule, `.reader-stage.has-book #epubEmpty`, is EPUB-only, and the PDF
// stage never got .has-book at all). So the card stayed in normal flow
// above the reading views and the user had to scroll ~a full screen
// past it. Now the card is hidden directly (hidden attribute) AND via
// every class hook (stage + shell .has-book, main not .no-book — see
// styles.css), so it is gone before the first page renders, in all
// modes. The stage also gets .has-book, which the EPUB-renovation CSS
// rule `.reader-stage:not(.has-book) #view-flipbook` was (wrongly)
// using to hide the PDF flipbook too — see ITEM 4.
function setHasBook(on) {
  var m = $('main'); if (m) m.classList.toggle('no-book', !on);
  var shell = $('readerShell'); if (shell) shell.classList.toggle('has-book', !!on);
  var stage = $('readerStage'); if (stage) stage.classList.toggle('has-book', !!on);
  var empty = $('pdfEmpty'); if (empty) empty.hidden = !!on;
  // FIX AGENT G: while a book is open the page is in reading mode —
  // the site header, hero banner, progress line, shortcuts/footer and
  // bottom nav hide (see styles.css body.is-reading), so the book
  // gets the screen. Removed again when no book is open.
  document.body.classList.toggle('is-reading', !!on);
}

function $(id) { return document.getElementById(id); }
function status(msg) { var el = $('readerStatus'); if (el) el.textContent = msg; }
function setTitle(n) { var el = $('bookTitle'); if (el) el.textContent = n; }

function applyPrefs() {
  document.body.dataset.readerTheme = prefs.theme || 'light';
  document.body.classList.toggle('dark', prefs.theme === 'dark');
  var smart = $('smartView');
  if (smart) {
    smart.style.fontSize = prefs.fontSize + 'px';
    smart.style.lineHeight = prefs.lineHeight;
    smart.style.setProperty('--reader-margin', prefs.margins + 'px');
    smart.style.setProperty('--reader-para', prefs.paraSpacing + 'px');
    smart.classList.toggle('font-sans', prefs.font === 'sans');
    smart.classList.toggle('font-serif', prefs.font !== 'sans');
  }
  var sel = $('themeSelect'); if (sel) sel.value = prefs.theme;
  var fsel = $('fontSelect'); if (fsel) fsel.value = prefs.font;
  var fs = $('fontSizeVal'); if (fs) fs.textContent = prefs.fontSize + 'px';
  var lh = $('lineHeightVal'); if (lh) lh.textContent = prefs.lineHeight.toFixed(1);
  var mg = $('marginVal'); if (mg) mg.textContent = prefs.margins + 'px';
  // FIX AGENT G (item 5): the labels above read from prefs, but the
  // sliders themselves were never moved — they sat at their HTML
  // defaults (1.7 / 24) whatever prefs said, so the label could read
  // "1.3" while the slider sat at 1.7. One source of truth now: the
  // slider positions are set from the same prefs as the labels, on
  // every applyPrefs() (load, preset, slider drag, mode change).
  var lhR = $('lineHeightRange'); if (lhR) lhR.value = String(prefs.lineHeight);
  var mgR = $('marginRange'); if (mgR) mgR.value = String(prefs.margins);
  var snd = $('soundToggle'); if (snd) snd.checked = !!prefs.sound;
  document.querySelectorAll('[data-mode-btn]').forEach(function (b) {
    b.classList.toggle('active', b.dataset.modeBtn === mode);
    b.setAttribute('aria-pressed', b.dataset.modeBtn === mode ? 'true' : 'false');
  });
  var activePreset = S.presetFor ? S.presetFor(prefs) : null;
  document.querySelectorAll('[data-preset]').forEach(function (b) {
    b.setAttribute('aria-pressed', b.dataset.preset === activePreset ? 'true' : 'false');
  });
  // Dead-slider honesty (audit fix #7): font size, font, line height,
  // margins and the comfort presets only change Smart Reading —
  // Original and Flipbook render the page as printed (a canvas image),
  // so there is nothing for them to change. In those modes the controls
  // are disabled with a plain note, never left looking live. (Zoom
  // stays live in Original — it is a separate control and it works.)
  var textSmartOnly = (mode !== 'smart');
  ['fontMinus', 'fontPlus', 'fontSelect', 'lineHeightRange', 'marginRange'].forEach(function (id) {
    var el = $(id); if (el) el.disabled = textSmartOnly;
  });
  document.querySelectorAll('[data-preset]').forEach(function (b) { b.disabled = textSmartOnly; });
  var tn = $('textSettingsNote'); if (tn) tn.hidden = !textSmartOnly;
  S.savePrefs(prefs);
}
function applyThemeToStage() {
  var stage = $('readerStage'); if (!stage) return;
  stage.dataset.theme = prefs.theme || 'light';
}

// ---- progress / bookmarks / highlights / notes ---------------------------
function saveProgress() {
  if (!pdfDoc) return;
  S.saveProgress(currentBookId, { page: pageNum, total: pdfDoc.numPages, mode: mode, at: Date.now() });
  try { localStorage.setItem('savvyLastPage:' + currentBookId, String(pageNum)); } catch (e) {}
  updateProgressUI();
}
function updateProgressUI() {
  if (!pdfDoc) return;
  var pct = Math.round(pageNum / pdfDoc.numPages * 100);
  var bar = $('progressBar'); if (bar) bar.style.width = pct + '%';
  var wrap = $('progressWrap'); if (wrap) wrap.setAttribute('aria-valuenow', String(pct));
  // Quiet progress: a thin gold hairline + "1 of 3". Nothing chatty.
  var lbl = $('progressLabel');
  if (lbl) lbl.textContent = pageNum + ' of ' + pdfDoc.numPages;
  var info = $('pageInfo'); if (info) info.textContent = pageNum + ' of ' + pdfDoc.numPages;
  // PREMIUM PAGE MOVEMENT — PDF: the floating pill + scrubber + go-to
  // always show the true page, so the reader never has to guess.
  var pill = $('floatPagePill'); if (pill) pill.textContent = pageNum + ' / ' + pdfDoc.numPages;
  // FIT-PAGE (2026-12-03): the fullscreen page pill (see styles.css
  // .fs-page-pill) — in fullscreen the toolbar and the floating bar
  // both fade on idle, leaving no page number, no zoom control and no
  // Exit button on screen. This pill never fades, so the reader
  // always knows where they are. Same text as the floating pill.
  var fsp = $('fsPagePill'); if (fsp) fsp.textContent = pageNum + ' / ' + pdfDoc.numPages;
  var scrub = $('pageScrub');
  if (scrub && !scrubbing) { scrub.max = String(pdfDoc.numPages); scrub.value = String(pageNum); }
  var fg = $('floatGoPage'); if (fg) fg.max = String(pdfDoc.numPages);
  updateBookmarkMark();
}
// One-tap bookmark, with a small gold ribbon in the page margin while
// the current page is bookmarked. Called from updateProgressUI and
// renderSideLists, so the mark is always true for the page on screen.
function updateBookmarkMark() {
  var mark = $('bookmarkMark'), btn = $('bookmarkBtn');
  var has = !!pdfDoc && S.loadList(currentBookId, 'bookmarks').some(function (b) { return b.page === pageNum; });
  if (mark) mark.hidden = !has;
  if (btn) btn.setAttribute('aria-pressed', has ? 'true' : 'false');
}
function renderSideLists() {
  var bm = S.loadList(currentBookId, 'bookmarks');
  var bl = $('bookmarkList');
  if (bl) bl.innerHTML = bm.length ? bm.map(function (b, i) {
    return '<li><button data-bm="' + i + '">Page ' + b.page + (b.label ? ' — ' + S.escapeHtml(b.label) : '') + '</button> <button data-bm-del="' + i + '" aria-label="Delete bookmark">×</button></li>';
  }).join('') : '<li class="muted">No bookmarks yet.</li>';
  var hl = S.loadList(currentBookId, 'highlights');
  var hlEl = $('highlightList');
  if (hlEl) hlEl.innerHTML = hl.length ? hl.map(function (h, i) {
    return '<li><span class="hl-dot" style="background:' + S.escapeHtml(h.color || '#ffe58a') + '"></span><button data-hl="' + i + '">' + S.escapeHtml((h.text || '').slice(0, 80)) + ' <span class="muted">(p.' + h.page + ')</span></button> <button data-hl-del="' + i + '" aria-label="Delete highlight">×</button></li>';
  }).join('') : '<li class="muted">No highlights yet. Select text in Smart Reading, then choose Highlight.</li>';
  var nt = S.loadList(currentBookId, 'notes');
  var ntEl = $('noteList');
  if (ntEl) ntEl.innerHTML = nt.length ? nt.map(function (n, i) {
    return '<li><strong>Page ' + n.page + ':</strong> ' + S.escapeHtml(n.text) + ' <button data-note-del="' + i + '" aria-label="Delete note">×</button></li>';
  }).join('') : '<li class="muted">No notes yet.</li>';
  var cnt = $('bookmarkCount'); if (cnt) cnt.textContent = bm.length;
  updateBookmarkMark();
}

// ---- PDF loading ----------------------------------------------------------
// Reload restore (item 5): every step of opening a book used to be an
// unbounded await — if the IndexedDB read, the sample fetch, or the
// pdf.js worker setup ever stalled, the promise never settled, the
// status froze at "Opening …" and the sample button stayed disabled
// forever, on reload and on every retry. withTimeout turns a stall
// into a plain, retryable error instead, and openSeq makes a retry
// supersede a stale attempt so a late success cannot clobber the
// new book.
var OPEN_STEP_TIMEOUT_MS = 10000; // one step (worker start, first page) — generous for a real book on a slow connection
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
async function loadPdf(data, name, id, seq) {
  if (seq === undefined) seq = openSeq;
  currentBookName = displayName(name); currentBookId = id; setTitle(displayName(name));
  S.adoptLegacyState(id, name); // C1: carry over state saved under 'local-<filename>'
  status('Opening ' + displayName(name) + '…');
  pdfDoc = await withTimeout(pdfjsLib.getDocument({ data: data }).promise, OPEN_STEP_TIMEOUT_MS, 'Opening ' + displayName(name));
  if (seq !== openSeq) return; // superseded by a newer open — stop touching the UI
  var saved = S.loadProgress(id);
  pageNum = saved && saved.page ? Math.min(saved.page, pdfDoc.numPages) : Math.min(S.legacyPage(id), pdfDoc.numPages);
  try { outline = await pdfDoc.getOutline() || []; } catch (e) { outline = []; }
  // AUDIT FIX 8: the Smart Reading area's lang comes from THIS book —
  // a sample of its own first two pages' text. Never a hardcoded 'bn':
  // an English book must not be read aloud with Bangla pronunciation
  // rules. No extractable text (scanned PDF) leaves lang unset, so the
  // page's lang="en" is inherited rather than guessed. pageText caches,
  // so this sample costs nothing when the pages render.
  try {
    var langSample = await pageText(1);
    if (pdfDoc.numPages > 1) langSample += '\n' + await pageText(2);
    if (S.applyBookLang) S.applyBookLang($('smartView'), S.detectBookLang ? S.detectBookLang(langSample) : null);
  } catch (e) {}
  if (seq !== openSeq) return;
  renderTOC(); renderSideLists(); buildThumbs();
  setHasBook(true); // the book really opened: hide the empty state.
  setMode(saved && saved.mode ? saved.mode : mode, true);
  await withTimeout(goTo(pageNum, true), OPEN_STEP_TIMEOUT_MS, 'Opening page ' + pageNum);
  if (seq !== openSeq) return;
  status('Reading: ' + displayName(name) + ' — your place is saved automatically.');
}
async function loadSavedBook(id, seq) {
  if (seq === undefined) seq = openSeq;
  // Bounded read from the saved library (IndexedDB): a stalled read
  // becomes an error the caller can show, never a frozen page.
  var book = await withTimeout(S.loadSavedBook(id), 5000, 'Reading the saved book from this browser');
  if (!book) {
    var msg = 'That saved book was not found in this browser. Please upload the PDF again on the home page.';
    status(msg);
    var es = $('emptyStatus'); if (es) es.textContent = msg;
    return;
  }
  await loadPdf(book.data, book.name, book.id, seq);
}

// ---- TOC ------------------------------------------------------------------
function renderTOC() {
  var el = $('tocList'); if (!el) return;
  if (!outline.length) { el.innerHTML = '<li class="muted">This PDF has no table of contents.</li>'; return; }
  function walk(items) {
    return items.map(function (it) {
      var dest = '';
      try { dest = it.dest ? JSON.stringify(it.dest) : ''; } catch (e) {}
      return '<li><button class="toc-item" data-dest=\'' + S.escapeHtml(dest) + '\'>' + S.escapeHtml(it.title || 'Untitled') + '</button>' +
        (it.items && it.items.length ? '<ul>' + walk(it.items) + '</ul>' : '') + '</li>';
    }).join('');
  }
  el.innerHTML = '<ul>' + walk(outline) + '</ul>';
  el.querySelectorAll('.toc-item').forEach(function (b) {
    b.addEventListener('click', async function () {
      try {
        var dest = JSON.parse(b.dataset.dest || 'null');
        if (!dest) return;
        var ref = await pdfDoc.getDestination(dest);
        if (ref && ref[0]) { var idx = await pdfDoc.getPageIndex(ref[0]); await goTo(idx + 1); }
      } catch (e) {}
      closePanels();
    });
  });
}

// ---- text extraction (Smart mode, lazy per page) ---------------------------
async function pageText(n) {
  if (textCache[n]) return textCache[n];
  var page = await pdfDoc.getPage(n);
  var tc = await page.getTextContent();
  // Group items into lines by y, then paragraphs by larger gaps.
  // Cluster, don't bucket by exact rounded y: glyphs on one visual
  // line can sit 1px apart in y, and an exact-y bucket would split
  // them into two "lines" joined with a space — a space inside a
  // word breaks Bengali conjunct shaping. Items within 3px of the
  // line's anchor y belong to the same line.
  var sorted = tc.items.slice().sort(function (a, b) { return b.transform[5] - a.transform[5]; });
  var lines = []; // { y: anchor y, items: [] }, top line first
  sorted.forEach(function (it) {
    var y = it.transform[5];
    var line = lines.length ? lines[lines.length - 1] : null;
    if (!line || Math.abs(y - line.y) > 3) { line = { y: y, items: [] }; lines.push(line); }
    line.items.push(it);
  });
  var out = [], prevY = null;
  lines.forEach(function (entry) {
    var line = entry.items.sort(function (a, b) { return a.transform[4] - b.transform[4]; })
      .map(function (it) { return it.str; }).join('').trim();
    if (!line) return;
    if (prevY !== null && (prevY - entry.y) > 18) out.push('\n\n');
    else if (out.length) out.push('\n');
    out.push(line); prevY = entry.y;
  });
  var text = out.join('').replace(/\n{3,}/g, '\n\n').trim();
  // pdf.js emits U+200C after virama in some Bengali extractions,
  // which prevents conjunct formation (split glyphs); the Original
  // canvas (ground truth) shows the conjunct formed, so the ZWNJ is
  // an extraction artifact — strip it when a Bengali letter follows.
  text = text.replace(/\u09CD\u200C(?=[\u0985-\u09FE])/g, '\u09CD');
  textCache[n] = text;
  return text;
}
function smartHtmlFor(text) {
  // Real text as HTML paragraphs — Bangla stays Unicode text, never an image.
  return text.split(/\n\s*\n/).map(function (para) {
    var t = S.escapeHtml(para.trim()).replace(/\n/g, ' ');
    if (!t) return '';
    var isHead = t.length < 90 && !/[।.]$/.test(t) && /^[A-Z\u0980-\u09FF]/.test(t);
    return isHead ? '<h3 class="smart-head">' + t + '</h3>' : '<p>' + t + '</p>';
  }).join('');
}

// ---- C2: render stored highlights as <mark> in Smart view ---------------
// Highlights used to be saved to localStorage but never displayed. These
// helpers wrap the stored text (whitespace-normalised match across text
// nodes) in a <mark>. A highlight spanning a paragraph break cannot match
// inside a single <p> and is skipped — it still shows in the list.
function unwrapMarks(root) {
  root.querySelectorAll('mark[data-hl-mark]').forEach(function (m) {
    var parent = m.parentNode;
    while (m.firstChild) parent.insertBefore(m.firstChild, m);
    parent.removeChild(m);
  });
}
function markTextInElement(root, needle, color, attr, cls) {
  // attr/cls let the search highlight use its own mark
  // (<mark data-search-mark class="search-mark">) instead of a saved
  // highlight's <mark data-hl-mark> — the two must never be confused
  // or unwrapped together. Defaults keep the highlight behaviour.
  attr = attr || 'data-hl-mark';
  var want = String(needle || '').replace(/\s+/g, ' ').trim();
  if (!want) return false;
  var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null);
  var nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  if (!nodes.length) return false;
  var full = nodes.map(function (n) { return n.nodeValue; }).join('');
  // Collapse whitespace for matching, remembering where each collapsed
  // character came from in the original string.
  var norm = '', map = [];
  for (var i = 0; i < full.length; i++) {
    var ch = full[i];
    if (/\s/.test(ch)) {
      if (!norm || norm[norm.length - 1] !== ' ') { norm += ' '; map.push(i); }
    } else { norm += ch; map.push(i); }
  }
  var at = norm.indexOf(want);
  if (at < 0) return false;
  var startOrig = map[at], endOrig = map[at + want.length - 1] + 1;
  var pos = 0, startNode = null, startOff = 0, endNode = null, endOff = 0;
  for (var j = 0; j < nodes.length; j++) {
    var len = nodes[j].nodeValue.length;
    if (startNode === null && startOrig >= pos && startOrig < pos + len) { startNode = nodes[j]; startOff = startOrig - pos; }
    if (endOrig > pos && endOrig <= pos + len) { endNode = nodes[j]; endOff = endOrig - pos; }
    pos += len;
  }
  if (!startNode || !endNode) return false;
  try {
    var range = document.createRange();
    range.setStart(startNode, startOff);
    range.setEnd(endNode, endOff);
    var mark = document.createElement('mark');
    mark.setAttribute(attr, '');
    if (cls) mark.className = cls;
    if (color) mark.style.background = color;
    range.surroundContents(mark);
    return true;
  } catch (e) { return false; }
}
function applyHighlightsToPage(div, n) {
  if (!div) return;
  unwrapMarks(div);
  S.loadList(currentBookId, 'highlights').forEach(function (h) {
    if (h.page === n && h.text) markTextInElement(div, h.text, h.color || '#ffe58a');
  });
}
function refreshSmartHighlights() {
  document.querySelectorAll('#smartView .smart-page').forEach(function (div) {
    applyHighlightsToPage(div, parseInt(div.dataset.page, 10));
  });
}

// ---- Mode 1: Smart Reading -------------------------------------------------
// ONE page at a time — a page, not a stack. Turning the page replaces
// it; nothing below the fold waits to be scrolled to.
var smartLoaded = {}; // page -> true (the one page on screen)
async function renderSmartPage(n) {
  var host = $('smartView'); if (!host) return;
  var div = document.createElement('article');
  div.className = 'smart-page'; div.dataset.page = n;
  div.innerHTML = '<p class="muted smart-loading">Loading page ' + n + '…</p>';
  host.appendChild(div);
  var text = await pageText(n);
  div.innerHTML = smartHtmlFor(text) || '<p class="muted">Page ' + n + ' has no extractable text (it may be a scanned image). Switch to Original mode to see it.</p>';
  div.innerHTML += '<p class="smart-page-no">— Page ' + n + ' —</p>';
  // AUDIT FIX 9: the footer watermark mark is on every Smart page too
  // — it used to live only inside #pageWrap (Original mode), so the
  // "watermarked on every page" promise failed in Smart Reading.
  // Filled from the reader's own name/email at render time; the shared
  // fillWatermark() refreshes it (via .js-watermark-text) if the name
  // changes mid-session. Same faint footer mark as Original mode.
  div.innerHTML += '<p class="page-mark smart-mark" aria-hidden="true"><span class="js-watermark-text">' + S.escapeHtml(S.watermarkText()) + '</span></p>';
  // Broken-extraction note (2026-12-03): some PDFs have a broken
  // ToUnicode map, so Bengali vowel signs extract as stray Latin
  // symbols (², {, ~, `, |) next to Bengali letters — no font can
  // fix that, and guessing a remap would corrupt the text. When at
  // least two such adjacencies appear, say so honestly on the page
  // and offer the Original (printed) page instead. Silent on clean
  // extractions. Inserted AFTER the innerHTML writes above, so the
  // button's listener survives (innerHTML += would destroy it).
  var brokenCount = (text.match(/[\u00B2\u00B3{}\u007E\u0060\u007C][\u0980-\u09FF]|[\u0980-\u09FF][\u00B2\u00B3{}\u007E\u0060\u007C]/g) || []).length;
  if (brokenCount >= 2) {
    var brokenNote = document.createElement('p');
    brokenNote.className = 'muted';
    brokenNote.style.cssText = 'font-size:0.9em; margin:0 0 12px;';
    brokenNote.textContent = 'এই পাতার বাংলা লেখা ফাইল থেকে ঠিকমতো পড়া যায়নি — কিছু অক্ষর ভেঙে দেখাচ্ছে। ছাপা পাতাটা ঠিক আছে। ';
    var origBtn = document.createElement('button');
    origBtn.type = 'button';
    origBtn.textContent = 'Original mode-এ দেখুন';
    origBtn.addEventListener('click', function () { setMode('original'); });
    brokenNote.appendChild(origBtn);
    div.insertBefore(brokenNote, div.firstChild);
  }
  applyHighlightsToPage(div, n); // C2: render stored highlights as <mark>
  smartLoaded[n] = true;
}
async function showSmart() {
  var host = $('smartView'); host.innerHTML = ''; smartLoaded = {};
  await renderSmartPage(pageNum);
  host.scrollTop = 0;
  updateBookmarkMark();
}

// ---- Mode 2: Original Page -------------------------------------------------
var canvas = null, ctx = null;
async function renderOriginal(n) {
  clearSearchOverlay(); // a band from the last search must never sit over a new page
  var page = await pdfDoc.getPage(n);
  var base = page.getViewport({ scale: 1 });
  var wrap = $('pageWrap');
  // In fullscreen the stage is the whole screen: let the page grow past
  // the normal 820px cap so it actually fills the screen.
  var cap = S.isFullscreen() ? 1200 : 820;
  var availW = Math.min(wrap.clientWidth || cap, cap);
  // FIT-PAGE (2026-12-03): the old default was fit-WIDTH, so a tall
  // portrait page rendered ~1160px tall on a ~782px viewport and only
  // ~45-55% of it was visible at 100% zoom (confirmed in the user's
  // own fullscreen tab: page 4 of 32, bottom cut off mid-line, footer
  // unreachable without drag-to-pan). The default is now fit-PAGE:
  // scale = min(width-fit, height-fit), where the height is the real
  // measured space from S.fitSpace() — toolbar + shell/stage chrome
  // above, floating bar below — never the old 0.82 fudge. At 100%
  // (zoomFactor 1) the whole page is on screen, window or fullscreen.
  // 'width' and 'height' stay as explicit choices from the Aa menu.
  var fit = S.fitSpace ? S.fitSpace() : null;
  var availH = fit ? fit.availH : Math.round(window.innerHeight * 0.82);
  if (fitMode === 'width') scale = availW / base.width;
  else if (fitMode === 'height') scale = availH / base.height;
  else scale = Math.min(availW / base.width, availH / base.height);
  // FIX AGENT G: the reader zoom multiplies the fit scale (zoomFactor
  // 1 = fit). The old Zoom buttons overwrote `scale` directly and set
  // fitMode='custom', so pinch, buttons and Fit could never agree on
  // one state; now they all drive zoomFactor (see zoomStep).
  // FIT-PAGE floor (2026-12-03): the old 0.5 floor forced a fit-page
  // render BIGGER than the fit on short screens (a 600px-tall page in
  // a 320px-high space), breaking the fit it was meant to guard. The
  // floor is now min(0.5, fit scale) — never above the fit itself —
  // so 100% always fits, and Zoom + / pinch still enlarge from there
  // (the wrap/document scrolls, so zoomed text can be panned to).
  var floor = Math.min(0.5, scale);
  scale = Math.max(floor, Math.min(scale * zoomFactor, 3));
  // A pinch preview transform (live CSS scale) is cleared before the
  // crisp re-render; the wrap scrolls while zoomed, so zoomed text
  // can always be panned into view (see .page-wrap.zoomed).
  canvas.style.transform = ''; canvas.style.transformOrigin = '';
  if (wrap) { wrap.classList.toggle('zoomed', zoomFactor > 1.05); wrap.dataset.zoomPan = zoomFactor > 1.05 ? '1' : ''; wrap.style.maxHeight = (zoomFactor > 1.05) ? (availH + 'px') : ''; }
  var vp = page.getViewport({ scale: scale });
  canvas.height = vp.height; canvas.width = vp.width;
  // Subtle page-turn fade (opacity only, 180ms in CSS) — skipped under
  // prefers-reduced-motion. The await below lets the faded-out frame
  // paint before the new page fades back in.
  var fade = !S.reducedMotion();
  if (fade) canvas.style.opacity = '0';
  try {
    await page.render({ canvasContext: ctx, viewport: vp }).promise;
  } finally {
    if (fade) canvas.style.opacity = '1';
  }
  // FORENSIC WATERMARK (2026-12-03): bake the faint per-device tile
  // into the page pixels after every render (turn, zoom, resize,
  // fullscreen) — it pans and zooms with the page. Flipbook leaves are
  // separate snapshot canvases, so they are covered by the .wm-tiles
  // overlay on #flipStage instead, never double-marked.
  try { if (window.savvyWatermarkCanvas) window.savvyWatermarkCanvas(canvas); } catch (e) {}
  updateProgressUI(); saveProgress();
  markThumb(n);
}
function buildThumbs() {
  var strip = $('thumbStrip'); if (!strip) return;
  strip.innerHTML = '';
  var total = pdfDoc.numPages;
  for (var n = 1; n <= total; n++) {
    (function (num) {
      var b = document.createElement('button');
      b.className = 'thumb'; b.dataset.page = num; b.setAttribute('aria-label', 'Go to page ' + num);
      b.innerHTML = '<span class="thumb-canvas"></span><span class="thumb-no">' + num + '</span>';
      b.addEventListener('click', function () { goTo(num); });
      strip.appendChild(b);
    })(n);
  }
  // Lazy-render thumbnails only when they scroll into view.
  var io = new IntersectionObserver(function (entries) {
    entries.forEach(function (en) {
      if (!en.isIntersecting) return;
      var num = parseInt(en.target.dataset.page, 10);
      io.unobserve(en.target); renderThumb(num);
    });
  }, { root: strip, rootMargin: '200px' });
  strip.querySelectorAll('.thumb').forEach(function (t) { io.observe(t); });
}
async function renderThumb(n) {
  if (thumbDone[n] || !pdfDoc) return; thumbDone[n] = true;
  try {
    var page = await pdfDoc.getPage(n);
    var vp = page.getViewport({ scale: 0.14 });
    var c = document.createElement('canvas'); c.width = vp.width; c.height = vp.height;
    await page.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
    var slot = document.querySelector('.thumb[data-page="' + n + '"] .thumb-canvas');
    if (slot) slot.appendChild(c);
  } catch (e) {}
}
function markThumb(n) {
  document.querySelectorAll('.thumb').forEach(function (t) { t.classList.toggle('current', parseInt(t.dataset.page, 10) === n); });
  var cur = document.querySelector('.thumb.current');
  if (cur) cur.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

// ---- Mode 3: Flipbook ------------------------------------------------------
async function pageSnapshot(n) {
  if (flipCanvases[n]) return flipCanvases[n];
  var page = await pdfDoc.getPage(n);
  // Bigger snapshot in fullscreen so the turning leaf fills the screen.
  // FIX AGENT G: also bigger while pinch-zoomed in (flipZoom > 1.4),
  // or the zoomed spread would be a blown-up 1.1x snapshot.
  var vp = page.getViewport({ scale: (S.isFullscreen() || flipZoom > 1.4) ? 1.7 : 1.1 });
  var c = document.createElement('canvas'); c.width = vp.width; c.height = vp.height;
  await page.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
  // No watermark is drawn onto the page any more: the diagonal tiled
  // stamp crossed the book text. A single faint footer mark below the
  // page (reader.html .page-mark, filled by S.fillWatermark) replaces it.
  flipCanvases[n] = c;
  // Keep only nearby snapshots in memory (long books).
  Object.keys(flipCanvases).forEach(function (k) { if (Math.abs(+k - n) > 4) delete flipCanvases[k]; });
  return c;
}
function putCanvasInto(el, canvasEl) {
  el.innerHTML = '';
  var img = canvasEl.toDataURL('image/png');
  var im = document.createElement('img'); im.src = img; im.alt = '';
  el.appendChild(im);
}
// ---- H1: book-correct spreads -------------------------------------------
// A real book has page 1 alone on the RIGHT: spreads are (1), (2,3),
// (4,5), … The old pairing (1,2), (3,4), … put page 1 on the left, and a
// single-page book showed page 1 twice (left clamped to 1, right also 1).
function spreadFor(n, total) {
  if (n <= 1) return { left: null, right: 1 };
  var left = (n % 2 === 0) ? n : n - 1;
  return { left: left, right: (left + 1 <= total) ? left + 1 : null };
}
// Target pageNum for the next/previous spread (its left page, or 1).
// Returns the current pageNum when there is no further spread that way.
function flipStepTarget(dir) {
  var total = pdfDoc.numPages, cur = spreadFor(pageNum, total);
  if (dir > 0) {
    var nextLeft = (cur.right || cur.left) + 1;
    return nextLeft > total ? pageNum : nextLeft;
  }
  var prevRight = (cur.left || cur.right) - 1;
  if (prevRight <= 1) return 1;
  return prevRight - 1;
}
function flipTarget(dir) {
  if (window.innerWidth >= 760) return flipStepTarget(dir);
  return Math.max(1, Math.min(pdfDoc.numPages, pageNum + dir));
}
async function showFlipbook() {
  var left = $('flipLeft'), right = $('flipRight');
  // ITEM 4 FIX: a stale turning leaf from an interrupted turn must
  // never cover the freshly rendered spread. At rest the leaf is
  // hidden by CSS (.flip-leaf{visibility:hidden} — only .is-turning
  // shows it); reset it here so every render starts from a clean,
  // leaf-free spread, including the first render after switching
  // INTO Flipbook from Smart/Original. Spread geometry below is
  // untouched: page 1 alone on the right, then (2,3), (4,5), …
  var leaf0 = $('flipLeaf');
  if (leaf0) leaf0.classList.remove('is-turning', 'anim-forward', 'anim-back');
  var isSpread = window.innerWidth >= 760;
  if (isSpread) {
    var sp = spreadFor(pageNum, pdfDoc.numPages);
    left.style.display = '';
    if (sp.left) putCanvasInto(left, await pageSnapshot(sp.left));
    // Page 1 alone on the right is a real cover page — so the blank
    // left page carries the book title + the small SAVVY imprint,
    // instead of pure white.
    else left.innerHTML = '<div class="flip-cover-inside"><p class="flip-cover-title">' + S.escapeHtml(currentBookName) + '</p><p class="flip-cover-imprint">SAVVY</p></div>';
    if (sp.right) putCanvasInto(right, await pageSnapshot(sp.right));
    else right.innerHTML = ''; // after the last even page: blank, as in a real book
    var hint = $('flipHint');
    if (hint) hint.textContent = sp.left ? (sp.left + '–' + (sp.right || sp.left) + ' of ' + pdfDoc.numPages) : ('1 of ' + pdfDoc.numPages);
  } else {
    left.style.display = 'none';
    putCanvasInto(right, await pageSnapshot(pageNum));
    var hint2 = $('flipHint'); if (hint2) hint2.textContent = pageNum + ' of ' + pdfDoc.numPages;
  }
  updateProgressUI(); saveProgress();
}
function flipTo(target, dir) {
  if (!pdfDoc) return false;
  if (flipBusy) { pendingFlipDir += dir; return false; } // FIX AGENT H: queue as a signed count, never drop (see pendingFlipDir above)
  target = Math.max(1, Math.min(pdfDoc.numPages, target));
  if (target === pageNum && mode === 'flipbook') return false;
  var flipStartPage = pageNum; // stale-swap guard: a scrubber/search/bookmark jump mid-turn must not be yanked back by this turn's swap
  var leaf = $('flipLeaf');
  var doSwap = async function () {
    if (pageNum === flipStartPage) pageNum = target;
    await showFlipbook();
    if (prefs.sound) S.playTurnSound();
  };
  // The queued turn (if any) runs after this swap lands, so its
  // target is recomputed from the new page.
  var finishFlipTurn = function () {
    flipBusy = false;
    doSwap().then(runPendingFlip, runPendingFlip);
  };
  if (S.reducedMotion() || !leaf) { doSwap().then(runPendingFlip, runPendingFlip); return true; }
  flipBusy = true;
  var front = $('flipLeafFront'), back = $('flipLeafBack');
  // Front shows the page being turned away; back shows the arriving page.
  // In a spread the turning page is the right one going forward, the left
  // one going back; single-page mode turns the visible page itself.
  (async function () {
    try {
      var isSpread = window.innerWidth >= 760;
      var frontPage, backPage;
      if (!isSpread) { frontPage = pageNum; backPage = target; }
      else if (dir > 0) {
        var curF = spreadFor(pageNum, pdfDoc.numPages), tgtF = spreadFor(target, pdfDoc.numPages);
        frontPage = curF.right || curF.left; backPage = tgtF.left;
      } else {
        var curB = spreadFor(pageNum, pdfDoc.numPages), tgtB = spreadFor(target, pdfDoc.numPages);
        frontPage = curB.left || curB.right; backPage = tgtB.right || tgtB.left;
      }
      putCanvasInto(front, await pageSnapshot(frontPage));
      putCanvasInto(back, await pageSnapshot(backPage));
    } catch (e) {}
    leaf.classList.remove('anim-forward', 'anim-back');
    void leaf.offsetWidth; // restart animation
    // ITEM 4 FIX: the shared CSS hides the idle leaf
    // (.flip-leaf{visibility:hidden}; only .is-turning shows it —
    // added for the EPUB reader, where flipStep() sets it). The PDF
    // turn never set it, so the leaf animation ran invisibly. Show
    // the leaf only for the turn itself, exactly like epub.js.
    leaf.classList.add('is-turning');
    leaf.classList.add(dir > 0 ? 'anim-forward' : 'anim-back');
    leaf.addEventListener('animationend', function handler() {
      leaf.removeEventListener('animationend', handler);
      leaf.classList.remove('anim-forward', 'anim-back', 'is-turning');
      finishFlipTurn();
    }, { once: true });
    setTimeout(function () { if (flipBusy) { leaf.classList.remove('anim-forward', 'anim-back', 'is-turning'); finishFlipTurn(); } }, 1300); // safety (matches the slow .95s turn + settle)
  })();
  return true; // a turn started (animated) — runPendingFlip keeps the queue only while turns start
}

// ---- mode switching / navigation -------------------------------------------
// PREMIUM PAGE MOVEMENT — PDF: one shared "turn one page" step, used by
// the floating bar, the edge chevrons, edge taps and swipe/drag alike,
// so every gesture moves exactly one page (or one spread in Flipbook).
function turnPage(dir) {
  if (!pdfDoc) return;
  wakeChevrons(); // keep the chevron visible through the turn (feedback)
  if (mode === 'flipbook') flipTo(flipTarget(dir), dir);
  else goTo(pageNum + dir);
}
// ---- Reader zoom (fix agent G, 2026-12-02) ------------------------------
// One zoom step for every mode, driven by pinch, double-tap, the Aa
// Zoom buttons, Ctrl/Cmd + +/−/0 and Ctrl+wheel alike:
//  - Smart: the font size steps (the same A+/A− logic, ±2px, 14–28px)
//    and the page reflows — never clipped, nothing to pan.
//  - Original: zoomFactor multiplies the fit scale; the wrap scrolls
//    while zoomed (.page-wrap.zoomed), so zoomed text can always be
//    panned into view — never clipped with no way to reach it.
//  - Flipbook: a CSS scale on the stage plus pan (panFlip); snapshots
//    re-render at 1.7x when zoomed in, so the zoomed spread stays crisp.
function zoomStep(dir) {
  if (!pdfDoc) return;
  if (mode === 'smart') {
    prefs.fontSize = Math.max(14, Math.min(28, prefs.fontSize + dir * 2));
    applyPrefs();
    if (S.showZoomBadge) S.showZoomBadge('Text ' + prefs.fontSize + 'px');
  } else if (mode === 'original') {
    zoomFactor = Math.max(1, Math.min(2.5, zoomFactor * (dir > 0 ? 1.25 : 0.8)));
    renderOriginal(pageNum).catch(function () {});
    if (S.showZoomBadge) S.showZoomBadge(Math.round(zoomFactor * 100) + '% — drag to pan');
  } else {
    flipZoom = Math.max(1, Math.min(2.5, flipZoom * (dir > 0 ? 1.25 : 0.8)));
    if (flipZoom <= 1.05) { flipZoom = 1; flipPanX = 0; flipPanY = 0; }
    applyFlipZoom();
    if (S.showZoomBadge) S.showZoomBadge(Math.round(flipZoom * 100) + '% — drag to pan');
  }
  syncFitButtons();
}
function zoomReset() {
  if (!pdfDoc) return;
  zoomFactor = 1; flipZoom = 1; flipPanX = 0; flipPanY = 0;
  if (mode === 'smart') { prefs.fontSize = 18; applyPrefs(); }
  else if (mode === 'original') { fitMode = 'page'; renderOriginal(pageNum).catch(function () {}); }
  else applyFlipZoom();
  syncFitButtons();
  if (S.showZoomBadge) S.showZoomBadge('Fit to page');
}
// TOP-SPACE (2026-12-03): the Fit buttons show which fit is active.
// Fit page is the default (fitMode starts 'page'), so it starts
// pressed. Pressed = "100% = whole page on screen"; zooming past
// 100% with Zoom +/pinch clears both (the zoom badge shows the %
// instead). Called from the Fit handlers, zoomStep and zoomReset.
function syncFitButtons() {
  var atFit = zoomFactor <= 1.05;
  var w = $('fitWidthBtn'), h = $('fitHeightBtn');
  if (w) w.setAttribute('aria-pressed', atFit && fitMode === 'width' ? 'true' : 'false');
  if (h) h.setAttribute('aria-pressed', atFit && fitMode === 'page' ? 'true' : 'false');
}
function applyFlipZoom() {
  var st = $('flipStage'); if (!st) return;
  st.dataset.zoomPan = flipZoom > 1.05 ? '1' : '';
  if (flipZoom <= 1.05) { st.style.transform = ''; st.style.transformOrigin = ''; return; }
  st.style.transform = 'translate(' + flipPanX + 'px,' + flipPanY + 'px) scale(' + flipZoom + ')';
}
function panFlip(x, y) {
  var st = $('flipStage'); if (!st) return;
  var w = st.offsetWidth || 1, h = st.offsetHeight || 1;
  var mx = Math.max(0, (w * (flipZoom - 1)) / 2 + 20);
  var my = Math.max(0, (h * (flipZoom - 1)) / 2 + 20);
  flipPanX = Math.max(-mx, Math.min(mx, x));
  flipPanY = Math.max(-my, Math.min(my, y));
  applyFlipZoom();
}
// ---- Premium Page Movement: one-tap edge zones + swipe/drag ------------
// One handler for Smart, Original and Flipbook: a tap in the outer edge
// (~15%; Flipbook keeps its wider 35% side zones) turns the page, and a
// mostly-horizontal swipe/drag over 50px turns it with a short slide.
// Mouse drag turns in Original/Flipbook (canvas — nothing to select);
// in Smart Reading the mouse keeps text selection, so only touch drag
// turns there and a mouse tap still works. Vertical scrolling is never
// hijacked: a mostly-vertical move is left alone, and any move over
// 12px is not a tap. The flipbook's own click handler ignores the echo
// click that follows a pointer tap/drag (see gestureTurnAt).
function attachPageGestures(el, edgeFrac, mouseDrag) {
  if (!el) return;
  var startX = 0, startY = 0, startT = 0, tracking = false, dragging = false, pid = null;
  var panStartX = 0, panStartY = 0; // flipbook pan origin while zoomed
  el.addEventListener('pointerdown', function (e) {
    if (e.button !== undefined && e.button !== 0) return;
    // FIX AGENT G: a second finger is a pinch, never a turn — stand
    // down at once (pointerdown fires before the pinch touchstart).
    if (e.isPrimary === false) { tracking = false; dragging = false; el.style.transition = ''; if (!el.dataset.zoomPan) el.style.transform = ''; return; }
    if (el.__savvyPinching) return;
    // FIX AGENT G: while zoomed, a drag PANS instead of turning —
    // the Original wrap scrolls natively, the Flipbook stage pans
    // via panFlip(). Taps never turn while zoomed either (the chrome
    // returns on tap; Next/chevrons/keys still turn).
    if (el.dataset.zoomPan === '1') {
      if (el.id === 'flipStage') {
        startX = e.clientX; startY = e.clientY; startT = Date.now();
        panStartX = flipPanX; panStartY = flipPanY;
        tracking = true; dragging = false; pid = e.pointerId;
      } else if (el.scrollHeight > el.clientHeight + 4 || el.scrollWidth > el.clientWidth + 4) {
        // ITEM 2 (2026-12-03): zoomed Original wrap — the wrap is a
        // real scroll container now (maxHeight caps it at the fit
        // box), so a mouse drag pans it via scrollLeft/scrollTop.
        // Touch already scrolls natively (touch-action pan-x pan-y);
        // this is the mouse-drag path. panStartX/Y hold the scroll
        // origin here (not the flipbook pan origin).
        startX = e.clientX; startY = e.clientY; startT = Date.now();
        panStartX = el.scrollLeft; panStartY = el.scrollTop;
        tracking = true; dragging = false; pid = e.pointerId;
      }
      return;
    }
    if (e.target.closest('button,a,input,select,textarea,.thumb')) return;
    startX = e.clientX; startY = e.clientY; startT = Date.now();
    tracking = true; dragging = false; pid = e.pointerId;
  });
  el.addEventListener('pointermove', function (e) {
    if (!tracking || e.pointerId !== pid) return;
    if (el.__savvyPinching) { tracking = false; dragging = false; return; }
    var dx = e.clientX - startX, dy = e.clientY - startY;
    // FIX AGENT G: zoomed Flipbook drag pans the stage (clamped).
    if (el.dataset.zoomPan === '1' && el.id === 'flipStage') {
      if (Math.abs(dx) > 4 || Math.abs(dy) > 4) dragging = true;
      if (dragging) panFlip(panStartX + dx, panStartY + dy);
      return;
    }
    // ITEM 2 (2026-12-03): zoomed Original drag pans the scroll
    // container (mouse path; touch scrolls natively).
    if (el.dataset.zoomPan === '1' && (el.scrollHeight > el.clientHeight + 4 || el.scrollWidth > el.clientWidth + 4)) {
      if (Math.abs(dx) > 4 || Math.abs(dy) > 4) dragging = true;
      if (dragging) { el.scrollLeft = panStartX - dx; el.scrollTop = panStartY - dy; }
      return;
    }
    if (!dragging && Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy) * 1.2) {
      if (e.pointerType === 'mouse' && !mouseDrag) return;
      dragging = true;
    }
    if (dragging && !S.reducedMotion()) {
      el.style.transition = 'none';
      var cap = 60, tx = Math.max(-cap, Math.min(cap, dx * 0.35));
      el.style.transform = 'translateX(' + tx + 'px)';
    }
  });
  function endGesture(e) {
    if (!tracking) return;
    tracking = false;
    // ITEM 2/4 (2026-12-03): dx/dy are computed BEFORE the
    // zoomPan/pinch early return, so a zoomed drag (or any drag over
    // 12px) can stamp gestureTurnAt and swallow the release click —
    // a click follows pointerup, so without this a drag ending in an
    // edge third turned the page (a vertical drag turned back a
    // spread, a zoomed pan turned too). A real tap (<=12px) still turns.
    var dx = e.clientX - startX, dy = e.clientY - startY;
    // FIX AGENT G: a pinch in progress (or just ended) must never
    // turn the page, and a zoomed drag is a pan, not a turn. Never
    // clear the flip zoom transform here — applyFlipZoom owns it.
    if (el.__savvyPinching || el.dataset.zoomPan === '1') {
      if (el.dataset.zoomPan === '1' && (dragging || Math.abs(dx) > 12 || Math.abs(dy) > 12)) gestureTurnAt = Date.now();
      dragging = false; return;
    }
    el.style.transition = ''; el.style.transform = '';
    if (dragging) {
      dragging = false;
      if (Math.abs(dx) > 50) { gestureTurnAt = Date.now(); turnPage(dx < 0 ? 1 : -1); }
      return;
    }
    if (Math.abs(dx) > 12 || Math.abs(dy) > 12) { gestureTurnAt = Date.now(); return; } // a scroll, not a tap — swallow the echo click so a vertical drag never turns
    if (Date.now() - startT > 600) return; // long press — selecting, not turning
    var sel = window.getSelection();
    if (sel && !sel.isCollapsed) return;
    var r = el.getBoundingClientRect();
    if (!r.width) return;
    var x = (e.clientX - r.left) / r.width;
    if (x < edgeFrac) { gestureTurnAt = Date.now(); turnPage(-1); }
    else if (x > 1 - edgeFrac) { gestureTurnAt = Date.now(); turnPage(1); }
  }
  el.addEventListener('pointerup', endGesture);
  el.addEventListener('pointercancel', function () { tracking = false; dragging = false; el.style.transition = ''; el.style.transform = ''; });
}
async function goTo(n, silent) {
  if (!pdfDoc) return;
  pageNum = Math.max(1, Math.min(pdfDoc.numPages, n));
  if (mode === 'smart') { await showSmart(); }
  else if (mode === 'original') { await renderOriginal(pageNum); }
  else { await showFlipbook(); }
  updateProgressUI(); saveProgress();
}
function setMode(m, silent) {
  mode = m; prefs.mode = m;
  ['smart', 'original', 'flipbook'].forEach(function (k) {
    var el = $('view-' + k); if (el) el.hidden = (k !== m);
  });
  var strip = $('thumbStripWrap'); if (strip) strip.hidden = (m !== 'original');
  // FIX AGENT G: thumbnails only exist in Original — leaving it hides
  // the strip again (and its toggle) so the chrome stays gone.
  if (m !== 'original') {
    var sh = $('readerShell'); if (sh) sh.classList.remove('show-thumbs');
    var tb = $('thumbsToggleBtn'); if (tb) tb.setAttribute('aria-pressed', 'false');
  }
  applyPrefs();
  revealToolbar();
  if (m === 'flipbook') ensureToolbarVisible();
  if (!pdfDoc) return;
  if (!silent) goTo(pageNum);
}
function closePanels() {
  document.querySelectorAll('.reader-panel').forEach(function (p) { p.hidden = true; });
}
function openPanel(id) {
  var p = $(id); if (!p) return;
  var wasHidden = p.hidden;
  closePanels();
  p.hidden = !wasHidden;
}
// ---- In-book search: land ON the match (audit fix #6) -----------------
// Results used to jump to the page and stop — the match itself was never
// shown. Now a result jumps to its page AND highlights the match in view:
// Smart Reading wraps it in a <mark> and scrolls it into view; Original
// Page draws a translucent amber band over the match on the canvas,
// positioned from the PDF.js text geometry (verified against the real
// sample PDF in Node: item.width is in user-space units, so the canvas
// width is item.width * viewport scale — NOT * tx[0], which would be
// ~8x too wide — and tx[4]/tx[5] is the baseline point in canvas px).
// Flipbook pages are canvas snapshots, so the match cannot be
// highlighted on them: the page turns and the status line says plainly
// the match is on that page, naming Smart Reading as the way to see it.
// The panel also shows the real result count, says honestly when the
// 20-result cap cut the scan short, and offers previous/next match.
var searchState = { results: [], index: -1, query: '', capped: false };
function updateSearchCount() {
  var c = $('searchCount'), row = $('searchNavRow');
  var n = searchState.results.length;
  if (row) row.hidden = n === 0;
  var prev = $('searchPrevBtn'), next = $('searchNextBtn');
  if (prev) prev.disabled = n === 0;
  if (next) next.disabled = n === 0;
  if (!c) return;
  if (!searchState.query) { c.textContent = ''; return; }
  if (!n) { c.textContent = 'No matches for "' + searchState.query + '" in this book.'; return; }
  var pos = searchState.index >= 0
    ? 'Match ' + (searchState.index + 1) + ' of ' + n
    : n + ' match' + (n === 1 ? '' : 'es');
  c.textContent = pos + (searchState.capped ? ' (showing the first 20 — narrow your search to see more)' : '');
}
function doSearch(q) {
  var box = $('searchResults'); if (!box) return;
  q = (q || '').trim();
  searchState = { results: [], index: -1, query: q, capped: false };
  clearSearchMarks();
  updateSearchCount();
  if (!q) { box.innerHTML = '<li class="muted">Type a word or phrase to search this book.</li>'; return; }
  box.innerHTML = '<li class="muted">Searching…</li>';
  var needle = q.toLowerCase(), found = [], n = 1;
  (async function scan() {
    while (n <= pdfDoc.numPages && found.length < 20) {
      var t = (await pageText(n)).toLowerCase();
      var i = t.indexOf(needle);
      if (i >= 0) found.push({ page: n, snippet: (await pageText(n)).slice(Math.max(0, i - 40), i + 80).replace(/\s+/g, ' ') });
      n++;
      if (n % 5 === 0) await new Promise(function (r) { setTimeout(r, 0); }); // keep UI responsive
    }
    searchState.results = found;
    searchState.capped = found.length >= 20 && n <= pdfDoc.numPages;
    box.innerHTML = found.length ? found.map(function (f, idx) {
      return '<li><button data-search-idx="' + idx + '">Page ' + f.page + ' — ' + S.escapeHtml(f.snippet) + '</button></li>';
    }).join('') : '<li class="muted">No matches for "' + S.escapeHtml(q) + '" in this book.</li>';
    box.querySelectorAll('[data-search-idx]').forEach(function (b) {
      b.addEventListener('click', function () { jumpToSearchMatch(parseInt(b.dataset.searchIdx, 10)); });
    });
    updateSearchCount();
  })();
}
function jumpToSearchMatch(i) {
  var list = searchState.results;
  if (!list.length) return;
  searchState.index = ((i % list.length) + list.length) % list.length;
  var r = list[searchState.index];
  updateSearchCount();
  closePanels();
  goTo(r.page).then(function () { highlightSearchMatch(r); });
}
function highlightSearchMatch(r) {
  if (!r || !pdfDoc) return;
  var needle = searchState.query;
  if (mode === 'smart') {
    var host = $('smartView'); if (!host) return;
    clearSearchMarks();
    markTextInElement(host, needle, null, 'data-search-mark', 'search-mark');
    var m = host.querySelector('mark[data-search-mark]');
    if (m) m.scrollIntoView({ block: 'center' });
  } else if (mode === 'original') {
    highlightSearchOnCanvas(r.page, needle);
  } else {
    // Flipbook pages are canvas snapshots — the match cannot be
    // highlighted on them. Say so, and name the way to see it.
    status('Match is on page ' + r.page + ' — switch to Smart Reading to see it highlighted.');
  }
}
function clearSearchMarks() {
  var host = $('smartView');
  if (host) host.querySelectorAll('mark[data-search-mark]').forEach(function (m) {
    var parent = m.parentNode;
    while (m.firstChild) parent.insertBefore(m.firstChild, m);
    parent.removeChild(m);
  });
  clearSearchOverlay();
}
function clearSearchOverlay() {
  var ov = $('searchOverlay'); if (ov) ov.innerHTML = '';
}
async function highlightSearchOnCanvas(n, needle) {
  clearSearchOverlay();
  if (!pdfDoc || !needle) return;
  try {
    var page = await pdfDoc.getPage(n);
    var tc = await page.getTextContent();
    var vp = page.getViewport({ scale: scale });
    var wrap = $('pageWrap'), overlay = $('searchOverlay'), canvasEl = canvas;
    if (!wrap || !overlay || !canvasEl) return;
    if (!pdfjsLib.Util || !pdfjsLib.Util.transform) return; // no geometry helper — the jump already landed on the page
    // Whitespace-collapsed match across text items, remembering which
    // item (and offset in it) each collapsed character came from —
    // the same matching the Smart highlight uses, so both modes agree
    // on what counts as the match.
    var chars = [], combined = '';
    tc.items.forEach(function (it, ii) {
      for (var k = 0; k < it.str.length; k++) { chars.push({ item: ii, off: k }); combined += it.str[k]; }
    });
    var norm = '', map = [];
    for (var i = 0; i < combined.length; i++) {
      var ch = combined[i];
      if (/\s/.test(ch)) { if (!norm || norm[norm.length - 1] !== ' ') { norm += ' '; map.push(i); } }
      else { norm += ch; map.push(i); }
    }
    var want = String(needle).replace(/\s+/g, ' ').trim().toLowerCase();
    var at = norm.toLowerCase().indexOf(want);
    if (at < 0) return;
    var startOrig = map[at], endOrig = map[at + want.length - 1] + 1;
    // Canvas pixel size vs displayed size (the canvas can be
    // CSS-scaled down): overlay coordinates are pageWrap coordinates.
    var cRect = canvasEl.getBoundingClientRect(), wRect = wrap.getBoundingClientRect();
    var kx = cRect.width / (canvasEl.width || 1), ky = cRect.height / (canvasEl.height || 1);
    var ox = cRect.left - wRect.left, oy = cRect.top - wRect.top;
    // One band per text item the match covers.
    var segs = {};
    for (var p = startOrig; p < endOrig; p++) {
      var c = chars[p];
      var s = segs[c.item] || (segs[c.item] = { from: c.off, to: c.off });
      s.to = c.off;
    }
    Object.keys(segs).forEach(function (key) {
      var it = tc.items[+key], sg = segs[key];
      if (!it.str.length) return;
      var tx = pdfjsLib.Util.transform(vp.transform, it.transform);
      if (Math.abs(tx[1]) > 0.01) return; // rotated text — skip rather than misplace
      var fontH = Math.hypot(tx[2], tx[3]) || 12;
      var len = it.str.length;
      var itemW = Math.abs(it.width * scale); // item.width is user-space units; scale is the viewport scale
      var x0 = tx[4] + (sg.from / len) * itemW;
      var w = Math.max(4, ((sg.to - sg.from + 1) / len) * itemW);
      var d = document.createElement('div');
      d.className = 'search-hit';
      d.style.left = (ox + x0 * kx) + 'px';
      d.style.top = (oy + (tx[5] - fontH) * ky) + 'px';
      d.style.width = (w * kx) + 'px';
      d.style.height = (fontH * 1.15 * ky) + 'px';
      overlay.appendChild(d);
    });
  } catch (e) {}
}

// ---- toolbar auto-hide ------------------------------------------------------
var idleTimer = null;
// revealToolbar() is also called on mode change and on entering
// fullscreen: the toolbar must never be unreachable when the reader
// needs it.
// ITEM 5 FIX (2026-12-02): the old 4s timer hid the toolbar while the
// user was still interacting with it. Its only guard was "no
// .reader-panel open" — but the Aa dialog (#settingsPopover) is NOT a
// .reader-panel, it is a child of the toolbar itself. So 4s after
// opening Aa the toolbar faded (opacity 0 + pointer-events:none,
// taking its own popover with it — clicks on Aa/Fullscreen were then
// refused as "covered" by whatever lay underneath), and the
// MutationObserver in reader-shared.js closed the popover the moment
// .auto-hidden appeared. The fade is kept, but the timer now NEVER
// hides while the Aa dialog is open, while the pointer is over the
// toolbar (or its popover), while focus is inside the toolbar, or
// while a reader panel is open — it re-arms for another 4s instead.
// The Aa dialog therefore still closes only on Escape, outside-click
// or its close path, never on its own. (The shared popover observer
// itself is untouched — it can only fire when .auto-hidden is added,
// which this guard now prevents in exactly those states.)
function revealToolbar() {
  var bar = $('readerToolbar'); if (!bar) return;
  bar.classList.remove('auto-hidden');
  // FIX AGENT G: the floating page pill fades on the SAME idle cycle
  // as the toolbar — one slim bar + the page, nothing else, while
  // reading; both return together on the next tap/hover/key press.
  var nav = $('floatNav'); if (nav) nav.classList.remove('nav-hidden');
  clearTimeout(idleTimer);
  // The chrome fades away after a few seconds of reading, in every
  // mode, and returns on the next tap, mouse move or key press (see
  // armAutoHide). It is never unreachable: revealToolbar also runs on
  // mode change and on entering fullscreen.
  idleTimer = setTimeout(function () {
    if (!pdfDoc) return;
    var pop = $('settingsPopover');
    if (pop && !pop.hidden) { revealToolbar(); return; } // Aa dialog open — re-check later, never hide under it
    if (bar.matches(':hover')) { revealToolbar(); return; } // pointer on the toolbar / its popover
    if (bar.contains(document.activeElement)) { revealToolbar(); return; } // keyboard focus inside the toolbar
    if (document.querySelector('.reader-panel:not([hidden])')) { revealToolbar(); return; }
    bar.classList.add('auto-hidden');
    if (nav) nav.classList.add('nav-hidden');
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
  // ITEM 5 FIX: reveal on ANY interaction, not just mouse/keyboard —
  // pointerdown (tap/click, including on the faded bar's own area via
  // the document) and focusin (keyboard Tab into the toolbar) both
  // bring the chrome back immediately. While the pointer is over the
  // toolbar or focus is inside it, cancel the idle timer outright so
  // the bar cannot fade mid-click; leaving / focus leaving re-arms it.
  // (Note the CSS :hover restore on .auto-hidden could never fire:
  // pointer-events:none on the hidden bar means the mouse can never
  // hover it — the document-level reveal here is the restore path.)
  document.addEventListener('pointerdown', revealToolbar, { passive: true });
  document.addEventListener('focusin', revealToolbar);
  var bar = $('readerToolbar');
  if (bar) {
    bar.addEventListener('pointerenter', function () { clearTimeout(idleTimer); bar.classList.remove('auto-hidden'); });
    bar.addEventListener('focusin', function () { clearTimeout(idleTimer); bar.classList.remove('auto-hidden'); });
    // FIX AGENT G: the hidden bar must return on a tap ON the bar
    // itself. The old bar had pointer-events:none when hidden, so a
    // tap passed through to the page (and the click was refused as
    // "covered"); the bar now stays hit-testable (see styles.css) and
    // pointerdown here reveals it before the click lands.
    bar.addEventListener('pointerdown', revealToolbar, { passive: true });
    bar.addEventListener('pointerleave', revealToolbar);
    bar.addEventListener('focusout', revealToolbar);
  }
  // FIX AGENT G: the floating pill returns the same way — hovering or
  // tapping the faded pill brings it (and the toolbar) back at once.
  var nav = $('floatNav');
  if (nav) {
    nav.addEventListener('pointerenter', function () { clearTimeout(idleTimer); nav.classList.remove('nav-hidden'); revealToolbar(); });
    nav.addEventListener('pointerdown', revealToolbar, { passive: true });
    nav.addEventListener('focusin', revealToolbar);
  }
  revealToolbar();
}

// ---- transparent edge chevrons: idle fade ----------------------------------
// The edge chevrons stay light and translucent while reading and fade
// to near-invisible after ~3.5s without pointer interaction (only
// opacity changes, so they stay tappable and never shift layout).
// Any mouse move, touch, key press, pointer move over the stage,
// keyboard focus on a chevron, or page turn wakes them again.
// Under prefers-reduced-motion there is no idle fade at all: the
// chevrons simply stay at their default translucent state and the
// tap still works (the CSS transition is also killed there).
var chevIdleTimer = null;
function wakeChevrons() {
  var cp = $('floatPrev'), cn = $('floatNext');
  if (cp) cp.classList.remove('chev-idle');
  if (cn) cn.classList.remove('chev-idle');
  clearTimeout(chevIdleTimer);
  if (S.reducedMotion() || !pdfDoc) return;
  chevIdleTimer = setTimeout(function () {
    if (cp) cp.classList.add('chev-idle');
    if (cn) cn.classList.add('chev-idle');
  }, 3500);
}
function armChevronIdle() {
  ['mousemove', 'touchstart', 'keydown'].forEach(function (ev) { document.addEventListener(ev, wakeChevrons, { passive: true }); });
  var stage = $('readerStage');
  if (stage) stage.addEventListener('pointermove', wakeChevrons, { passive: true });
  ['floatPrev', 'floatNext'].forEach(function (id) {
    var b = $(id);
    if (!b) return;
    b.addEventListener('focus', wakeChevrons);
    // Waking on pointerdown keeps the icon fully visible through the
    // tap so the :active press feedback is seen; the click handler
    // wired in DOMContentLoaded still does the instant turn.
    b.addEventListener('pointerdown', wakeChevrons, { passive: true });
  });
  wakeChevrons();
}

// ---- fullscreen (fixed 2026-12-02; failure UX fixed 2026-12-02;
// re-entry fixed by fix agent G, 2026-12-02) --------------------------
// The whole .reader-shell (toolbar + stage) goes fullscreen, so the
// Exit Fullscreen button stays reachable. Failures are shown as a plain
// message instead of failing silently, and the current mode re-renders
// to fill the screen once the fullscreen layout settles. Escape exits
// natively (the browser consumes it); the keydown handler below is only
// a fallback for embedded contexts that deliver the key.
// Re-entry: the request itself lives in reader-shared.js
// (requestFullscreenWithRetry) — the primary path, kept untouched.
// This file's fallback (used only if that helper is absent) is a
// SINGLE synchronous attempt via requestFullscreenEl, then the real
// error via fullscreenFailureText — no retry loop, no timer here.
// The old 600ms exit-settle wait and 150ms retry in
// reader-shared.js are removed — do not re-add any timer.
// The Fullscreen button keeps its id/class hooks untouched.
function refitForFullscreen() {
  if (!pdfDoc) return;
  if (mode === 'original') renderOriginal(pageNum);
  else if (mode === 'flipbook') { flipCanvases = {}; showFlipbook(); }
  // Smart mode reflows on its own; its height is grown by CSS (.is-fullscreen).
}
function onFullscreenChange() {
  var fs = S.isFullscreen();
  var shell = $('readerShell'); if (shell) shell.classList.toggle('is-fullscreen', fs);
  var btn = $('fullscreenBtn');
  if (btn) { btn.textContent = fs ? 'Exit Fullscreen' : 'Fullscreen'; btn.setAttribute('aria-pressed', fs ? 'true' : 'false'); }
  if (fs) revealToolbar();
  // Let the fullscreen layout settle, then re-render at the new size.
  setTimeout(refitForFullscreen, 80);
}
function toggleFullscreen() {
  var shell = $('readerShell') || $('readerStage');
  if (!shell) return;
  if (S.isFullscreen()) { S.exitFullscreenDoc().catch(function () {}); return; }
  if (S.requestFullscreenWithRetry) {
    S.requestFullscreenWithRetry(shell, function (err, kind) {
      var text = S.fullscreenFailureText(kind, err);
      status(text.status);
      S.toast(text.toast);
    });
    return;
  }
  // Fallback when requestFullscreenWithRetry is absent: one
  // attempt only, then the real error — no transient retry loop.
  S.requestFullscreenEl(shell).catch(function (err) {
    var kind = S.fullscreenFailureKind(err);
    var text = S.fullscreenFailureText(kind, err);
    status(text.status);
    S.toast(text.toast);
  });
}

// ---- wiring ----------------------------------------------------------------
document.addEventListener('DOMContentLoaded', function () {
  canvas = $('pdfCanvas'); ctx = canvas.getContext('2d');
  S.fillWatermark();
  // Font warm-up (2026-12-03): load Kalpurush (regular + bold) up
  // front so it is ready before Smart Reading renders — otherwise
  // the first Smart page can paint in a fallback font. The
  // @font-face itself lives in the main document and the font is in
  // the service-worker cache; this only warms it.
  if (document.fonts && document.fonts.load) { document.fonts.load('16px "Kalpurush"').catch(function () {}); document.fonts.load('700 16px "Kalpurush"').catch(function () {}); }
  applyPrefs(); applyThemeToStage();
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
        : msg + ' Please upload the PDF again on the home page.';
      status(detail);
      var es = $('emptyStatus'); if (es) es.textContent = detail;
    });
  }
  else status('No book loaded yet. Upload a PDF on the home page, or choose a file below — it stays in your browser.');

  // One open path for every picked or dropped file: a PDF opens here, an
  // EPUB is saved the same way and handed to the EPUB reader.
  async function openPickedFile(f) {
    if (!f) return;
    var seq = beginOpen();
    try {
      var buf = await f.arrayBuffer(); S.fillWatermark();
      var isEpub = /\.epub$/i.test(f.name) || f.type === 'application/epub+zip';
      // C1: save under the same canonical 'book-…' id as a home upload, so
      // progress/highlights are shared — and put the id in the URL so a
      // reload reopens the same saved book. A stalled save falls back to
      // the throwaway id (as before) so the book still opens from memory.
      var id = 'local-' + f.name;
      try { id = await withTimeout(S.saveBookFile(f.name, isEpub ? 'epub' : 'pdf', buf, f.size), 5000, 'Saving the book in this browser'); } catch (err) {}
      if (isEpub) { location.href = 'epub.html?book=' + encodeURIComponent(id); return; }
      try { history.replaceState(null, '', 'reader.html?book=' + encodeURIComponent(id)); } catch (err) {}
      if (window.SavvyBookOpen) window.SavvyBookOpen('PDF');
      await loadPdf(buf, f.name, id, seq);
    } catch (e) {
      if (seq !== openSeq) return; // a newer open superseded this one
      var msg = 'Could not open that file — ' + (e && e.message || e) + ' Please try again, or choose another file.';
      status(msg);
      var es = $('emptyStatus'); if (es) es.textContent = msg;
    }
  }
  $('pdfFile2').addEventListener('change', function (e) {
    var f = e.target.files[0]; if (f) openPickedFile(f);
  });
  // Empty state — Moment 1: "Open the free sample" and the page BECOMES
  // the book. The cover-opens moment plays, then the first real sentence
  // is on screen with nothing above it but the hairline and the back arrow.
  var emptySampleBtn = $('emptySampleBtn');
  if (emptySampleBtn) emptySampleBtn.addEventListener('click', async function () {
    var seq = beginOpen(); // a retry supersedes any earlier still-running attempt
    emptySampleBtn.disabled = true;
    emptySampleBtn.textContent = 'Opening the free sample…';
    status('Opening the free sample…');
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
      var res = await withTimeout(fetch('test-books/vocab-savvy-sample.pdf'), 8000, 'Loading the free sample');
      if (!res.ok) throw new Error('Sample file could not be loaded (' + res.status + ').');
      var buf = await res.arrayBuffer();
      var id = 'local-vocab-savvy-sample.pdf';
      try { id = await withTimeout(S.saveBookFile('vocab-savvy-sample.pdf', 'pdf', buf, buf.byteLength), 5000, 'Saving the sample in this browser'); } catch (err) {}
      try { history.replaceState(null, '', 'reader.html?book=' + encodeURIComponent(id)); } catch (err) {}
      if (window.SavvyBookOpen) window.SavvyBookOpen('PDF');
      await loadPdf(buf, 'vocab-savvy-sample.pdf', id, seq);
      if (seq !== openSeq) return; // a retry superseded this attempt; it owns the button now
      finished = true; clearTimeout(watchdog);
    } catch (e) {
      if (seq !== openSeq) return; // superseded — the newer attempt owns the button
      finished = true; clearTimeout(watchdog);
      var msg = 'Could not load the sample — ' + (e && e.message || e) + ' You can still drop your own PDF or EPUB here, or tap “Try opening again”.';
      if (es) es.textContent = msg;
      status(msg);
      emptySampleBtn.disabled = false;
      emptySampleBtn.textContent = 'Try opening again';
    }
  });
  var emptyChooseBtn = $('emptyChooseBtn');
  if (emptyChooseBtn) emptyChooseBtn.addEventListener('click', function () { var f = $('pdfFile2'); if (f) f.click(); });
  // Drop your own book on the empty card.
  var dropZone = $('pdfEmpty');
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
  // Mode selector
  document.querySelectorAll('[data-mode-btn]').forEach(function (b) {
    b.addEventListener('click', function () { setMode(b.dataset.modeBtn); });
  });
  // Nav
  $('prevBtn').onclick = function () { if (mode === 'flipbook') flipTo(flipTarget(-1), -1); else goTo(pageNum - 1); };
  $('nextBtn').onclick = function () { if (mode === 'flipbook') flipTo(flipTarget(1), 1); else goTo(pageNum + 1); };
  // PREMIUM PAGE MOVEMENT — PDF: floating one-tap controls (item 1) +
  // real page scrubber with bubble + "Go to page" (item 3). The scrubber
  // previews while dragging and only jumps on release ('change'); the
  // existing Aa-popover Go-to (#goPage) is untouched.
  var fp = $('floatPrevBtn'); if (fp) fp.onclick = function () { turnPage(-1); };
  var fn = $('floatNextBtn'); if (fn) fn.onclick = function () { turnPage(1); };
  var cp = $('floatPrev'); if (cp) cp.onclick = function () { turnPage(-1); };
  var cn = $('floatNext'); if (cn) cn.onclick = function () { turnPage(1); };
  function floatGo() { var inp = $('floatGoPage'); if (!inp) return; var v = parseInt(inp.value, 10); if (v && pdfDoc) goTo(v); }
  var fgb = $('floatGoBtn'); if (fgb) fgb.onclick = floatGo;
  var fgi = $('floatGoPage'); if (fgi) fgi.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); floatGo(); } });
  var scrub = $('pageScrub');
  if (scrub) {
    scrub.addEventListener('input', function () {
      scrubbing = true;
      var v = parseInt(scrub.value, 10) || 1;
      var bub = $('scrubBubble');
      if (bub) {
        bub.hidden = false; bub.textContent = 'Page ' + v;
        var max = parseInt(scrub.max, 10) || 1;
        bub.style.left = (max > 1 ? ((v - 1) / (max - 1) * 100) : 0) + '%';
      }
      var pill = $('floatPagePill'); if (pill && pdfDoc) pill.textContent = v + ' / ' + pdfDoc.numPages;
    });
    scrub.addEventListener('change', function () {
      var v = parseInt(scrub.value, 10) || 1;
      scrubbing = false;
      var bub = $('scrubBubble'); if (bub) bub.hidden = true;
      if (pdfDoc) goTo(v);
    });
  }
  // FIX AGENT G: Zoom +/− drive the shared zoomStep() in every mode
  // (Smart font, Original canvas scale + pan, Flipbook stage scale +
  // pan) — the old Original-only handler did nothing in Flipbook and
  // nothing visible was wired for Smart here. Fit restores 100%.
  $('zoomIn').onclick = function () { zoomStep(1); };
  $('zoomOut').onclick = function () { zoomStep(-1); };
  var fitW = $('fitWidthBtn'); if (fitW) fitW.onclick = async function () { fitMode = 'width'; zoomFactor = 1; syncFitButtons(); if (pdfDoc) await renderOriginal(pageNum); };
  // FIT-PAGE (2026-12-03): the "Fit page" button used to set fitMode
  // 'height' with the 0.82 fudge — it fit the height only and could
  // still overflow the width. It now sets true fit-page (whole page
  // on screen, width AND height), which is also the default.
  var fitH = $('fitHeightBtn'); if (fitH) fitH.onclick = async function () { fitMode = 'page'; zoomFactor = 1; syncFitButtons(); if (pdfDoc) await renderOriginal(pageNum); };
  syncFitButtons();
  var fsBtn = $('fullscreenBtn'); if (fsBtn) { fsBtn.onclick = toggleFullscreen; fsBtn.setAttribute('aria-pressed', 'false'); }
  ['fullscreenchange', 'webkitfullscreenchange', 'mozfullscreenchange', 'MSFullscreenChange'].forEach(function (ev) { document.addEventListener(ev, onFullscreenChange); });
  // FIT-PAGE (2026-12-03): the PDF reader had NO resize listener, so
  // rotating a phone, snapping a window or changing browser zoom left
  // the Original page rendered at the old viewport's fit — too big or
  // too small. Re-fit on resize (debounced): Original re-renders at
  // the current fit (zoomFactor is kept, so a zoomed page stays
  // zoomed); Smart and Flipbook are CSS-sized and need no re-render.
  var pdfResizeTimer = null;
  window.addEventListener('resize', function () {
    if (!pdfDoc || mode !== 'original') return;
    clearTimeout(pdfResizeTimer);
    pdfResizeTimer = setTimeout(function () { renderOriginal(pageNum).catch(function () {}); }, 150);
  });
  // Comfort presets — one tap sets font / line height / margins /
  // paragraph spacing together, then saves the choice.
  document.querySelectorAll('[data-preset]').forEach(function (b) {
    b.addEventListener('click', function () {
      var pr = S.READING_PRESETS && S.READING_PRESETS[b.dataset.preset];
      if (!pr) return;
      prefs.fontSize = pr.fontSize; prefs.lineHeight = pr.lineHeight;
      prefs.margins = pr.margins; prefs.paraSpacing = pr.paraSpacing;
      applyPrefs(); applyThemeToStage();
    });
  });
  // Theme / font settings
  // Slim toolbar (2026-12-02): the duplicate Theme button is gone —
  // themeSelect in the Aa Settings popover is the one theme control.
  // Guarded so a missing button can never break the wiring below.
  var themeBtn = $('themeBtn'); if (themeBtn) themeBtn.onclick = function () {
    var order = ['light', 'sepia', 'dark', 'paper'];
    prefs.theme = order[(order.indexOf(prefs.theme) + 1) % order.length];
    applyPrefs(); applyThemeToStage();
  };
  var ts = $('themeSelect'); if (ts) ts.addEventListener('change', function () { prefs.theme = ts.value; applyPrefs(); applyThemeToStage(); });
  var fsa = $('fontMinus'); if (fsa) fsa.onclick = function () { prefs.fontSize = Math.max(prefs.fontSize - 2, 14); applyPrefs(); };
  var fsb = $('fontPlus'); if (fsb) fsb.onclick = function () { prefs.fontSize = Math.min(prefs.fontSize + 2, 28); applyPrefs(); };
  var lh = $('lineHeightRange'); if (lh) lh.addEventListener('input', function () { prefs.lineHeight = parseFloat(lh.value); applyPrefs(); });
  var mg = $('marginRange'); if (mg) mg.addEventListener('input', function () { prefs.margins = parseInt(mg.value, 10); applyPrefs(); });
  var ff = $('fontSelect'); if (ff) ff.addEventListener('change', function () { prefs.font = ff.value; applyPrefs(); });
  var st = $('soundToggle'); if (st) st.addEventListener('change', function () { prefs.sound = st.checked; S.savePrefs(prefs); });
  // Panels
  var tocBtn = $('tocBtn'); if (tocBtn) tocBtn.onclick = function () { openPanel('tocPanel'); };
  // FIX AGENT G: thumbnails are hidden by default while reading (the
  // strip costs ~120px of book height) and come back on demand. The
  // strip only exists in Original mode, so turning it on switches
  // there; leaving Original hides it again (see setMode).
  var thBtn = $('thumbsToggleBtn');
  if (thBtn) thBtn.onclick = function () {
    var shell = $('readerShell'); if (!shell) return;
    var on = shell.classList.toggle('show-thumbs');
    thBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
    if (on) setMode('original');
  };
  var searchBtn = $('searchBtn'); if (searchBtn) searchBtn.onclick = function () { openPanel('searchPanel'); var i = $('searchInput'); if (i) i.focus(); };
  var notesBtn = $('notesBtn'); if (notesBtn) notesBtn.onclick = function () { renderSideLists(); openPanel('notesPanel'); };
  var bmBtn = $('bookmarkBtn'); if (bmBtn) bmBtn.onclick = function () {
    if (!pdfDoc) return;
    var list = S.loadList(currentBookId, 'bookmarks');
    var at = -1;
    list.forEach(function (b, i) { if (b.page === pageNum) at = i; });
    if (at >= 0) {
      // One tap again removes it — the margin mark disappears with it.
      list.splice(at, 1); S.saveList(currentBookId, 'bookmarks', list);
      renderSideLists(); status('Bookmark removed from page ' + pageNum + '.');
      return;
    }
    list.push({ page: pageNum, label: '', at: Date.now() }); S.saveList(currentBookId, 'bookmarks', list);
    renderSideLists(); status('Bookmarked page ' + pageNum + '. You will resume here next time.'); S.toast('Bookmarked page ' + pageNum + '.', 'success');
  };
  var goBtn = $('goBtn'); if (goBtn) goBtn.onclick = function () { var v = parseInt($('goPage').value, 10); if (v) goTo(v); };
  var hlBtn = $('highlightBtn'); if (hlBtn) hlBtn.onclick = function () {
    var sel = window.getSelection(); var text = sel ? sel.toString().trim() : '';
    if (!text) { status('Select some text in Smart Reading first, then tap Highlight.'); return; }
    var color = ($('highlightColor') && $('highlightColor').value) || '#ffe58a';
    var list = S.loadList(currentBookId, 'highlights');
    list.push({ page: pageNum, text: text.slice(0, 300), color: color, at: Date.now() });
    S.saveList(currentBookId, 'highlights', list); renderSideLists(); refreshSmartHighlights(); status('Highlighted and saved.'); S.toast('Highlighted and saved.', 'success');
  };
  var noteBtn = $('addNoteBtn'); if (noteBtn) noteBtn.onclick = function () {
    var inp = $('noteInput'); var text = inp.value.trim(); if (!text || !pdfDoc) return;
    var list = S.loadList(currentBookId, 'notes');
    list.push({ page: pageNum, text: text, at: Date.now() });
    S.saveList(currentBookId, 'notes', list); inp.value = ''; renderSideLists(); S.toast('Note saved.', 'success');
  };
  document.addEventListener('click', function (e) {
    var bm = e.target.closest('[data-bm]'); if (bm) { goTo(S.loadList(currentBookId, 'bookmarks')[+bm.dataset.bm].page); closePanels(); return; }
    var bmd = e.target.closest('[data-bm-del]'); if (bmd) { var l = S.loadList(currentBookId, 'bookmarks'); l.splice(+bmd.dataset.bmDel, 1); S.saveList(currentBookId, 'bookmarks', l); renderSideLists(); return; }
    var hl = e.target.closest('[data-hl]'); if (hl) { goTo(S.loadList(currentBookId, 'highlights')[+hl.dataset.hl].page); closePanels(); return; }
    var hld = e.target.closest('[data-hl-del]'); if (hld) { var l2 = S.loadList(currentBookId, 'highlights'); l2.splice(+hld.dataset.hlDel, 1); S.saveList(currentBookId, 'highlights', l2); renderSideLists(); refreshSmartHighlights(); return; }
    var nd = e.target.closest('[data-note-del]'); if (nd) { var l3 = S.loadList(currentBookId, 'notes'); l3.splice(+nd.dataset.noteDel, 1); S.saveList(currentBookId, 'notes', l3); renderSideLists(); return; }
  });
  var si = $('searchInput'); if (si) si.addEventListener('input', function () { clearTimeout(searchTimer); searchTimer = setTimeout(function () { doSearch(si.value); }, 350); });
  var spb = $('searchPrevBtn'); if (spb) spb.onclick = function () { jumpToSearchMatch(searchState.index - 1); };
  var snb = $('searchNextBtn'); if (snb) snb.onclick = function () { jumpToSearchMatch(searchState.index + 1); };
  // Flipbook gestures + click zones — now shared with Smart/Original
  // via attachPageGestures (one handler, so a tap can never turn two
  // pages). The click handler below keeps the flipbook's wider 35/65
  // zones as a fallback for non-pointer input, but ignores the echo
  // click that follows a pointer tap/drag. Mouse drag now works in the
  // flipbook too (item 9); touch swipe + tap are unchanged.
  var flipStage = $('flipStage');
  if (flipStage) {
    flipStage.addEventListener('click', function (e) {
      if (Date.now() - gestureTurnAt < 500) return; // pointer handler already turned
      // FIX AGENT G: while pinch-zoomed, a tap pans / reveals chrome —
      // it must not also turn the page.
      if (flipZoom > 1.05) return;
      var r = flipStage.getBoundingClientRect();
      var x = (e.clientX - r.left) / r.width;
      if (x < 0.35) flipTo(flipTarget(-1), -1);
      else if (x > 0.65) flipTo(flipTarget(1), 1);
    });
    attachPageGestures(flipStage, 0.35, true);
  }
  // Smart + Original edge taps and swipe/drag (item 2). The old
  // touch-only swipe on .page-wrap is replaced by the pointer handler
  // above — same 40px-feel threshold (50px drag), now mouse + touch,
  // with a short slide; vertical scrolling is untouched.
  attachPageGestures($('pageWrap'), 0.15, true);
  attachPageGestures($('smartView'), 0.15, false);
  // ---- Pinch-to-zoom (fix agent G, 2026-12-02) -----------------------
  // Two-finger pinch + double-tap, one handler per reading surface
  // (S.attachPinchZoom in reader-shared.js — Touch Events, so the
  // browser cannot steal the gesture for its own page zoom).
  // Smart: pinch drives the font size (same A+/A− steps, reflow).
  // Original: the canvas scales live around the pinch centre (cheap
  // CSS preview, origin fixed on the first move so it cannot drift)
  // and re-renders crisp on release; the wrap scrolls, so zoomed
  // text can always be panned into view. Flipbook: the stage scales
  // around the pinch centre; snapshots re-render at 1.7x when zoomed
  // in. Double-tap toggles fit ↔ zoomed, centre only (edge
  // double-taps still turn pages).
  if (S.attachPinchZoom) {
    var smartBase = 18, smartApplied = 18;
    S.attachPinchZoom($('smartView'), {
      onPinchStart: function () { smartBase = prefs.fontSize; smartApplied = prefs.fontSize; },
      onPinch: function (ratio) {
        if (mode !== 'smart') return;
        var next = Math.max(14, Math.min(28, Math.round(smartBase * ratio / 2) * 2));
        if (next !== smartApplied) { smartApplied = next; prefs.fontSize = next; applyPrefs(); if (S.showZoomBadge) S.showZoomBadge('Text ' + next + 'px'); }
      },
      onDoubleTap: function (x) {
        if (mode !== 'smart' || !pdfDoc) return;
        var v = $('smartView').getBoundingClientRect();
        if ((x - v.left) / v.width < 0.15 || (x - v.left) / v.width > 0.85) return;
        prefs.fontSize = prefs.fontSize < 21 ? 22 : 18;
        applyPrefs();
        if (S.showZoomBadge) S.showZoomBadge('Text ' + prefs.fontSize + 'px');
      }
    });
    var origBase = 1, origCentre = null, origScroll = null, origScale = 1, origOriginSet = false;
    S.attachPinchZoom($('pageWrap'), {
      onPinchStart: function () {
        origBase = zoomFactor; origScale = scale; origOriginSet = false; origCentre = null;
        var w = $('pageWrap');
        origScroll = w ? { l: w.scrollLeft, t: w.scrollTop } : { l: 0, t: 0 };
      },
      onPinch: function (ratio, prev, c) {
        if (mode !== 'original' || !pdfDoc || !c) return;
        origCentre = c;
        var f = Math.max(1, Math.min(2.5, origBase * ratio));
        var cv = canvas;
        if (!cv) return;
        // Origin from the still-untransformed rect on the first move
        // only — recomputing it every move would chase the transform.
        if (!origOriginSet) {
          var r0 = cv.getBoundingClientRect();
          if (r0.width) {
            cv.style.transformOrigin = ((c.x - r0.left) / r0.width * 100) + '% ' + ((c.y - r0.top) / r0.height * 100) + '%';
            origOriginSet = true;
          }
        }
        cv.style.transform = 'scale(' + (f / zoomFactor) + ')';
      },
      onPinchEnd: function (ratio) {
        if (mode !== 'original' || !pdfDoc) return;
        var w = $('pageWrap');
        var before = zoomFactor;
        zoomFactor = Math.max(1, Math.min(2.5, origBase * ratio));
        if (zoomFactor === before) { if (canvas) canvas.style.transform = ''; return; }
        renderOriginal(pageNum).then(function () {
          // Keep the pinch point under the fingers after the crisp
          // re-render (scroll so the centre stays put).
          if (w && origCentre && origScale > 0) {
            var r = w.getBoundingClientRect();
            var px = origCentre.x - r.left, py = origCentre.y - r.top;
            var k = scale / origScale;
            w.scrollLeft = (origScroll.l + px) * k - px;
            w.scrollTop = (origScroll.t + py) * k - py;
          }
          if (S.showZoomBadge) S.showZoomBadge(Math.round(zoomFactor * 100) + '% — drag to pan');
        }).catch(function () {});
      },
      onDoubleTap: function (x) {
        if (mode !== 'original' || !pdfDoc) return;
        var w = $('pageWrap'); if (!w) return;
        var r = w.getBoundingClientRect();
        if ((x - r.left) / r.width < 0.15 || (x - r.left) / r.width > 0.85) return;
        zoomFactor = zoomFactor > 1.05 ? 1 : 1.8;
        renderOriginal(pageNum).catch(function () {});
        if (S.showZoomBadge) S.showZoomBadge(zoomFactor > 1 ? 'Zoomed in — drag to pan' : 'Fit to page');
      }
    });
    var flipBase = 1, flipOriginSet = false;
    S.attachPinchZoom($('flipStage'), {
      onPinchStart: function () { flipBase = flipZoom; flipOriginSet = false; },
      onPinch: function (ratio, prev, c) {
        if (mode !== 'flipbook' || !pdfDoc || !c) return;
        flipZoom = Math.max(1, Math.min(2.5, flipBase * ratio));
        var st = $('flipStage');
        if (st && !flipOriginSet) {
          // Layout box, not getBoundingClientRect: the stage may
          // already carry a scale transform from an earlier pinch,
          // and the transformed rect would put the origin in the
          // wrong place. offsetLeft/Top are relative to the
          // (untransformed) reader stage.
          var stageR = $('readerStage').getBoundingClientRect();
          var lx = stageR.left + st.offsetLeft, ty = stageR.top + st.offsetTop;
          if (st.offsetWidth) {
            st.style.transformOrigin = ((c.x - lx) / st.offsetWidth * 100) + '% ' + ((c.y - ty) / st.offsetHeight * 100) + '%';
            flipOriginSet = true;
          }
        }
        applyFlipZoom();
      },
      onPinchEnd: function () {
        if (mode !== 'flipbook' || !pdfDoc) return;
        gestureTurnAt = Date.now(); // swallow the echo click after a pinch
        if (flipZoom <= 1.05) { flipZoom = 1; flipPanX = 0; flipPanY = 0; applyFlipZoom(); return; }
        if (flipZoom > 1.4) { flipCanvases = {}; showFlipbook(); }
        if (S.showZoomBadge) S.showZoomBadge(Math.round(flipZoom * 100) + '% — drag to pan');
      },
      onDoubleTap: function (x) {
        if (mode !== 'flipbook' || !pdfDoc) return;
        var st = $('flipStage'); if (!st) return;
        var r = st.getBoundingClientRect();
        if ((x - r.left) / r.width < 0.35 || (x - r.left) / r.width > 0.65) return;
        flipZoom = flipZoom > 1.05 ? 1 : 1.8;
        flipPanX = 0; flipPanY = 0;
        applyFlipZoom();
        if (flipZoom > 1.4) { flipCanvases = {}; showFlipbook(); }
        if (S.showZoomBadge) S.showZoomBadge(flipZoom > 1 ? 'Zoomed in — drag to pan' : 'Fit to page');
      }
    });
  }
  // Ctrl+wheel (trackpad pinch) over the reading stage: reader zoom.
  if (S.attachWheelZoom) S.attachWheelZoom($('readerStage'), function (dir) { zoomStep(dir); });
  // Keyboard
  document.addEventListener('keydown', function (e) {
    if (!pdfDoc) return;
    // TEXT-INPUT-only return (2026-12-03): a search box, Go-to
    // number or chapter select keeps editing, but the range scrubber
    // (#pageScrub, type=range) must NOT swallow ArrowLeft/Right —
    // its arrows turn the page (below), like everywhere else.
    if (e.target && (e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT' || (e.target.tagName === 'INPUT' && e.target.type !== 'range'))) return;
    // FIX AGENT G: Ctrl/Cmd + +/−/0 is READER zoom, not browser zoom
    // (the inspector's Ctrl+plus zoomed the whole browser, chrome
    // included). preventDefault stops the browser zoom.
    if ((e.ctrlKey || e.metaKey) && (e.key === '+' || e.key === '=' || e.key === '-' || e.key === '0')) {
      e.preventDefault();
      if (e.key === '0') zoomReset();
      else zoomStep(e.key === '-' ? -1 : 1);
      return;
    }
    if ((e.ctrlKey || e.metaKey) && (e.key === 'p' || e.key === 's' || e.key === 'c')) { e.preventDefault(); return; }
    if (e.key === 'ArrowRight') { e.preventDefault(); mode === 'flipbook' ? flipTo(flipTarget(1), 1) : goTo(pageNum + 1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); mode === 'flipbook' ? flipTo(flipTarget(-1), -1) : goTo(pageNum - 1); }
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'PageDown' || e.key === 'PageUp' || e.key === 'Home' || e.key === 'End') {
      // Scroll keys (2026-12-03): Smart scrolls its view; Original
      // scrolls the wrap only while zoomed (at 100% the whole page
      // is on screen, so there is nothing to scroll); Flipbook is
      // left alone. No click-first needed — this is a document handler.
      if (mode === 'flipbook') return;
      var scroller = mode === 'smart' ? $('smartView') : (mode === 'original' && zoomFactor > 1.05 ? $('pageWrap') : null);
      if (!scroller) return;
      e.preventDefault();
      if (e.key === 'ArrowDown') scroller.scrollTop += 120;
      else if (e.key === 'ArrowUp') scroller.scrollTop -= 120;
      else if (e.key === 'PageDown') scroller.scrollTop += scroller.clientHeight * 0.85;
      else if (e.key === 'PageUp') scroller.scrollTop -= scroller.clientHeight * 0.85;
      else if (e.key === 'Home') scroller.scrollTop = 0;
      else if (e.key === 'End') scroller.scrollTop = scroller.scrollHeight;
    }
    else if (e.key === ' ') {
      // Space scrolls down one screen — only when the focus is on
      // the page itself (body / smartView / pageWrap), never on a
      // button or input, where Space means click/type.
      var st = e.target;
      if (!(st === document.body || st === $('smartView') || st === $('pageWrap'))) return;
      if (mode === 'flipbook') return;
      var spaceScroller = mode === 'smart' ? $('smartView') : (mode === 'original' && zoomFactor > 1.05 ? $('pageWrap') : null);
      if (!spaceScroller) return;
      e.preventDefault();
      spaceScroller.scrollTop += spaceScroller.clientHeight * 0.85;
    }
    else if (e.key === 'f' || e.key === 'F') setMode(mode === 'flipbook' ? 'original' : 'flipbook');
    else if (e.key === 'b' || e.key === 'B') { var b = $('bookmarkBtn'); if (b) b.click(); }
    else if (e.key === 'Escape') { closePanels(); if (S.isFullscreen()) S.exitFullscreenDoc().catch(function () {}); }
  });
  armAutoHide();
  armChevronIdle(); // transparent edge chevrons: idle fade + wake
  renderSideLists();
});
