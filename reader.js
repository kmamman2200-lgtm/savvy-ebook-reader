// SAVVY Reader — PDF, Phase 06: three reading modes (client-side, local file).
// Mode 1 Smart Reading: reflowable extracted text (real text, never images —
// Bangla stays as Unicode text). Mode 2 Original Page: PDF.js canvas, true
// page proportions, fit/zoom/thumbnails. Mode 3 Flipbook: realistic page-turn
// animation over rendered canvas pages, PDF only here (EPUB flipbook is in epub.js).
// Progress, bookmarks, highlights and notes are saved per book in localStorage.
pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
var S = window.SavvyReader;
var prefs = S.loadPrefs();
var pdfDoc = null, pageNum = 1, scale = 1.2, fitMode = 'width';
var currentBookId = 'sample', currentBookName = 'Sample book';
var mode = prefs.mode || 'smart';
var outline = [];
var textCache = {};      // page number -> extracted text
var thumbDone = {};
var flipBusy = false, flipCanvases = {}; // page -> offscreen canvas snapshot
var searchTimer = null;
// Immersion — this session only, real counts: page resumed on, pages
// turned since then, minutes actually spent reading (the clock only
// advances while the tab is visible).
var sessionStartPage = null, sessionTurned = 0, sessionVisibleMs = 0, lastSeenPage = null;
setInterval(function () { if (!document.hidden && pdfDoc) sessionVisibleMs += 30000; }, 30000);
function updateSessionUI() {
  var el = $('sessionLabel'); if (!el || !pdfDoc || sessionStartPage === null) return;
  var mins = Math.floor(sessionVisibleMs / 60000);
  el.textContent = 'This session: started on page ' + sessionStartPage + ' • ' +
    sessionTurned + (sessionTurned === 1 ? ' page' : ' pages') + ' turned • ' +
    mins + (mins === 1 ? ' minute' : ' minutes') + ' reading';
}
function notePageSeen(n) {
  if (lastSeenPage === null) { lastSeenPage = n; return; }
  if (n !== lastSeenPage) { sessionTurned++; lastSeenPage = n; }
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
  var lbl = $('progressLabel');
  if (lbl) lbl.textContent = S.progressLabel ? S.progressLabel(pct, pageNum, pdfDoc.numPages) : pct + '% • Page ' + pageNum + ' of ' + pdfDoc.numPages;
  var info = $('pageInfo'); if (info) info.textContent = 'Page ' + pageNum + ' of ' + pdfDoc.numPages;
  notePageSeen(pageNum);
  updateSessionUI();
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
}

// ---- PDF loading ----------------------------------------------------------
async function loadPdf(data, name, id) {
  currentBookName = name; currentBookId = id; setTitle(name);
  S.adoptLegacyState(id, name); // C1: carry over state saved under 'local-<filename>'
  status('Opening ' + name + '…');
  pdfDoc = await pdfjsLib.getDocument({ data: data }).promise;
  var saved = S.loadProgress(id);
  pageNum = saved && saved.page ? Math.min(saved.page, pdfDoc.numPages) : Math.min(S.legacyPage(id), pdfDoc.numPages);
  sessionStartPage = pageNum; sessionTurned = 0; sessionVisibleMs = 0; lastSeenPage = pageNum;
  try { outline = await pdfDoc.getOutline() || []; } catch (e) { outline = []; }
  renderTOC(); renderSideLists(); buildThumbs();
  setMode(saved && saved.mode ? saved.mode : mode, true);
  await goTo(pageNum, true);
  status('Reading: ' + name + ' — your place is saved automatically.');
}
async function loadSavedBook(id) {
  var book = await S.loadSavedBook(id);
  if (book) await loadPdf(book.data, book.name, book.id);
  else status('That saved book was not found in this browser. Please upload the PDF again on the home page.');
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
  var lines = {};
  tc.items.forEach(function (it) {
    var y = Math.round(it.transform[5]);
    (lines[y] = lines[y] || []).push(it);
  });
  var ys = Object.keys(lines).map(Number).sort(function (a, b) { return b - a; });
  var out = [], prevY = null;
  ys.forEach(function (y) {
    var line = lines[y].sort(function (a, b) { return a.transform[4] - b.transform[4]; })
      .map(function (it) { return it.str; }).join('').trim();
    if (!line) return;
    if (prevY !== null && (prevY - y) > 18) out.push('\n\n');
    else if (out.length) out.push('\n');
    out.push(line); prevY = y;
  });
  var text = out.join('').replace(/\n{3,}/g, '\n\n').trim();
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
function markTextInElement(root, needle, color) {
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
    mark.setAttribute('data-hl-mark', '');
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
var smartLoaded = {}; // page -> true (lazy-load pages as you scroll)
async function renderSmartPage(n) {
  var host = $('smartView'); if (!host) return;
  var div = document.createElement('article');
  div.className = 'smart-page'; div.dataset.page = n;
  div.innerHTML = '<p class="muted smart-loading">Loading page ' + n + '…</p>';
  host.appendChild(div);
  var text = await pageText(n);
  div.innerHTML = smartHtmlFor(text) || '<p class="muted">Page ' + n + ' has no extractable text (it may be a scanned image). Switch to Original Page mode to see it.</p>';
  div.innerHTML += '<p class="smart-page-no">— Page ' + n + ' —</p>';
  applyHighlightsToPage(div, n); // C2: render stored highlights as <mark>
  smartLoaded[n] = true;
}
async function showSmart() {
  var host = $('smartView'); host.innerHTML = ''; smartLoaded = {};
  var start = Math.max(1, pageNum - 1);
  for (var n = start; n <= Math.min(pdfDoc.numPages, start + 2); n++) await renderSmartPage(n);
  host.onscroll = function () {
    var last = host.querySelector('.smart-page:last-child');
    if (!last) return;
    var next = parseInt(last.dataset.page, 10) + 1;
    if (next <= pdfDoc.numPages && host.scrollTop + host.clientHeight > host.scrollHeight - 800 && !smartLoaded[next]) renderSmartPage(next);
    // Save progress from the page nearest the top of the viewport.
    var pages = host.querySelectorAll('.smart-page');
    pages.forEach(function (p) { if (p.getBoundingClientRect().top < 200) pageNum = parseInt(p.dataset.page, 10); });
    saveProgress();
  };
  var target = host.querySelector('[data-page="' + pageNum + '"]');
  if (target) target.scrollIntoView();
}

// ---- Mode 2: Original Page -------------------------------------------------
var canvas = null, ctx = null;
async function renderOriginal(n) {
  var page = await pdfDoc.getPage(n);
  var base = page.getViewport({ scale: 1 });
  var wrap = $('pageWrap');
  // In fullscreen the stage is the whole screen: let the page grow past
  // the normal 820px cap so it actually fills the screen.
  var cap = S.isFullscreen() ? 1200 : 820;
  var availW = Math.min(wrap.clientWidth || cap, cap);
  if (fitMode === 'width') scale = availW / base.width;
  else if (fitMode === 'height') scale = (window.innerHeight * 0.82) / base.height;
  scale = Math.max(0.5, Math.min(scale, 3));
  var vp = page.getViewport({ scale: scale });
  canvas.height = vp.height; canvas.width = vp.width;
  await page.render({ canvasContext: ctx, viewport: vp }).promise;
  drawCanvasWatermark(vp);
  updateProgressUI(); saveProgress();
  markThumb(n);
}
function drawCanvasWatermark(vp) {
  var text = $('watermarkText') ? $('watermarkText').textContent : 'SAVVY Publications';
  ctx.save(); ctx.font = 'bold 18px sans-serif'; ctx.fillStyle = 'rgba(0,0,0,0.10)'; ctx.textAlign = 'center';
  var stepX = 260, stepY = 170;
  for (var y = stepY / 2; y < vp.height; y += stepY) for (var x = stepX / 2; x < vp.width; x += stepX) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(-0.5); ctx.fillText(text, 0, 0); ctx.restore();
  }
  ctx.restore();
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
  var vp = page.getViewport({ scale: S.isFullscreen() ? 1.7 : 1.1 });
  var c = document.createElement('canvas'); c.width = vp.width; c.height = vp.height;
  await page.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
  var cctx = c.getContext('2d');
  cctx.save(); cctx.font = 'bold 16px sans-serif'; cctx.fillStyle = 'rgba(0,0,0,0.08)'; cctx.textAlign = 'center';
  var text = $('watermarkText') ? $('watermarkText').textContent : '';
  for (var y = 85; y < vp.height; y += 170) for (var x = 130; x < vp.width; x += 260) {
    cctx.save(); cctx.translate(x, y); cctx.rotate(-0.5); cctx.fillText(text, 0, 0); cctx.restore();
  }
  cctx.restore();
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
  var isSpread = window.innerWidth >= 760;
  if (isSpread) {
    var sp = spreadFor(pageNum, pdfDoc.numPages);
    left.style.display = '';
    if (sp.left) putCanvasInto(left, await pageSnapshot(sp.left));
    else left.innerHTML = ''; // inside front cover: blank, as in a real book
    if (sp.right) putCanvasInto(right, await pageSnapshot(sp.right));
    else right.innerHTML = ''; // after the last even page: blank, as in a real book
    var hint = $('flipHint');
    if (hint) hint.textContent = 'Spread ' + (sp.left || '—') + '–' + (sp.right || '—') + ' of ' + pdfDoc.numPages;
  } else {
    left.style.display = 'none';
    putCanvasInto(right, await pageSnapshot(pageNum));
    var hint2 = $('flipHint'); if (hint2) hint2.textContent = 'Page ' + pageNum + ' of ' + pdfDoc.numPages;
  }
  updateProgressUI(); saveProgress();
}
function flipTo(target, dir) {
  if (flipBusy || !pdfDoc) return;
  target = Math.max(1, Math.min(pdfDoc.numPages, target));
  if (target === pageNum && mode === 'flipbook') return;
  var leaf = $('flipLeaf');
  var doSwap = async function () {
    pageNum = target;
    await showFlipbook();
    if (prefs.sound) S.playTurnSound();
  };
  if (S.reducedMotion() || !leaf) { doSwap(); return; }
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
    leaf.classList.add(dir > 0 ? 'anim-forward' : 'anim-back');
    leaf.addEventListener('animationend', function handler() {
      leaf.removeEventListener('animationend', handler);
      leaf.classList.remove('anim-forward', 'anim-back');
      flipBusy = false; doSwap();
    }, { once: true });
    setTimeout(function () { if (flipBusy) { flipBusy = false; doSwap(); } }, 900); // safety
  })();
}

// ---- mode switching / navigation -------------------------------------------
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
function doSearch(q) {
  var box = $('searchResults'); if (!box) return;
  q = (q || '').trim(); if (!q) { box.innerHTML = '<li class="muted">Type a word or phrase to search this book.</li>'; return; }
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
    box.innerHTML = found.length ? found.map(function (f) {
      return '<li><button data-search-page="' + f.page + '">Page ' + f.page + ' — ' + S.escapeHtml(f.snippet) + '</button></li>';
    }).join('') : '<li class="muted">No matches for “' + S.escapeHtml(q) + '” in this book.</li>';
    box.querySelectorAll('[data-search-page]').forEach(function (b) {
      b.addEventListener('click', function () { goTo(parseInt(b.dataset.searchPage, 10)); closePanels(); });
    });
  })();
}

// ---- toolbar auto-hide ------------------------------------------------------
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
  idleTimer = setTimeout(function () { if (pdfDoc && mode !== 'flipbook' && !document.querySelector('.reader-panel:not([hidden])')) bar.classList.add('auto-hidden'); }, 4000);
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
// message instead of failing silently, and the current mode re-renders
// to fill the screen once the fullscreen layout settles. Escape exits
// natively (the browser consumes it); the keydown handler below is only
// a fallback for embedded contexts that deliver the key.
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
  S.requestFullscreenEl(shell).catch(function () {
    var msg = 'Fullscreen is blocked in this tab — open the reader directly in your browser and try again, or press F11 for a full-screen window.';
    status(msg);
    S.toast('Fullscreen is blocked in this tab. Open the reader directly in your browser, or press F11.');
  });
}

// ---- wiring ----------------------------------------------------------------
document.addEventListener('DOMContentLoaded', function () {
  canvas = $('pdfCanvas'); ctx = canvas.getContext('2d');
  S.fillWatermark();
  applyPrefs(); applyThemeToStage();
  var params = new URLSearchParams(location.search);
  var bookId = params.get('book');
  if (bookId) loadSavedBook(bookId).catch(function () { status('That saved book was not found in this browser. Please upload the PDF again on the home page.'); });
  else status('No book loaded yet. Upload a PDF on the home page, or choose a file below — it stays in your browser.');

  $('pdfFile2').addEventListener('change', async function (e) {
    var f = e.target.files[0]; if (!f) return;
    var buf = await f.arrayBuffer(); S.fillWatermark();
    // C1: save under the same canonical 'book-…' id as a home upload, so
    // progress/highlights are shared — and put the id in the URL so a
    // reload reopens the same saved book.
    var id = 'local-' + f.name;
    try { id = await S.saveBookFile(f.name, 'pdf', buf, f.size); } catch (err) {}
    try { history.replaceState(null, '', 'reader.html?book=' + encodeURIComponent(id)); } catch (err) {}
    await loadPdf(buf, f.name, id);
  });
  // Mode selector
  document.querySelectorAll('[data-mode-btn]').forEach(function (b) {
    b.addEventListener('click', function () { setMode(b.dataset.modeBtn); });
  });
  // Nav
  $('prevBtn').onclick = function () { if (mode === 'flipbook') flipTo(flipTarget(-1), -1); else goTo(pageNum - 1); };
  $('nextBtn').onclick = function () { if (mode === 'flipbook') flipTo(flipTarget(1), 1); else goTo(pageNum + 1); };
  $('zoomIn').onclick = async function () { if (mode === 'original' && pdfDoc) { fitMode = 'custom'; scale = Math.min(scale + 0.2, 3); await renderOriginal(pageNum); } else if (mode === 'smart') { prefs.fontSize = Math.min(prefs.fontSize + 2, 28); applyPrefs(); } };
  $('zoomOut').onclick = async function () { if (mode === 'original' && pdfDoc) { fitMode = 'custom'; scale = Math.max(scale - 0.2, 0.5); await renderOriginal(pageNum); } else if (mode === 'smart') { prefs.fontSize = Math.max(prefs.fontSize - 2, 14); applyPrefs(); } };
  var fitW = $('fitWidthBtn'); if (fitW) fitW.onclick = async function () { fitMode = 'width'; if (pdfDoc) await renderOriginal(pageNum); };
  var fitH = $('fitHeightBtn'); if (fitH) fitH.onclick = async function () { fitMode = 'height'; if (pdfDoc) await renderOriginal(pageNum); };
  var fsBtn = $('fullscreenBtn'); if (fsBtn) { fsBtn.onclick = toggleFullscreen; fsBtn.setAttribute('aria-pressed', 'false'); }
  ['fullscreenchange', 'webkitfullscreenchange', 'mozfullscreenchange', 'MSFullscreenChange'].forEach(function (ev) { document.addEventListener(ev, onFullscreenChange); });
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
  $('themeBtn').onclick = function () {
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
  var searchBtn = $('searchBtn'); if (searchBtn) searchBtn.onclick = function () { openPanel('searchPanel'); var i = $('searchInput'); if (i) i.focus(); };
  var notesBtn = $('notesBtn'); if (notesBtn) notesBtn.onclick = function () { renderSideLists(); openPanel('notesPanel'); };
  var bmBtn = $('bookmarkBtn'); if (bmBtn) bmBtn.onclick = function () {
    if (!pdfDoc) return;
    var list = S.loadList(currentBookId, 'bookmarks');
    if (list.some(function (b) { return b.page === pageNum; })) { status('Page ' + pageNum + ' is already bookmarked.'); return; }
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
  // Flipbook gestures + click zones
  var flipStage = $('flipStage');
  if (flipStage) {
    flipStage.addEventListener('click', function (e) {
      var r = flipStage.getBoundingClientRect();
      var x = (e.clientX - r.left) / r.width;
      if (x < 0.35) flipTo(flipTarget(-1), -1);
      else if (x > 0.65) flipTo(flipTarget(1), 1);
    });
    var touchX = null;
    flipStage.addEventListener('touchstart', function (e) { touchX = e.changedTouches[0].clientX; }, { passive: true });
    flipStage.addEventListener('touchend', function (e) {
      if (touchX === null) return;
      var dx = e.changedTouches[0].clientX - touchX; touchX = null;
      if (Math.abs(dx) > 40) flipTo(flipTarget(dx < 0 ? 1 : -1), dx < 0 ? 1 : -1);
    }, { passive: true });
  }
  // Single-page (Original Page) swipe — mobile gesture (2026-12-02):
  // a horizontal swipe on the page turns it, mirroring the flipbook
  // swipe above. Vertical scrolling is untouched (touch-action:pan-y
  // on .page-wrap in styles.css); only a mostly-horizontal swipe over
  // 40px turns a page, and only outside flipbook mode. The smart view
  // is reflowable text, so it scrolls normally and needs no swipe.
  var pageWrap = $('pageWrap');
  if (pageWrap) {
    var swipeX = null;
    pageWrap.addEventListener('touchstart', function (e) { swipeX = e.changedTouches[0].clientX; }, { passive: true });
    pageWrap.addEventListener('touchend', function (e) {
      if (swipeX === null || mode === 'flipbook') return;
      var dx = e.changedTouches[0].clientX - swipeX; swipeX = null;
      if (Math.abs(dx) > 40) goTo(pageNum + (dx < 0 ? 1 : -1));
    }, { passive: true });
  }
  // Keyboard
  document.addEventListener('keydown', function (e) {
    if (!pdfDoc) return;
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT')) return;
    if ((e.ctrlKey || e.metaKey) && (e.key === 'p' || e.key === 's' || e.key === 'c')) { e.preventDefault(); return; }
    if (e.key === 'ArrowRight') { e.preventDefault(); mode === 'flipbook' ? flipTo(flipTarget(1), 1) : goTo(pageNum + 1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); mode === 'flipbook' ? flipTo(flipTarget(-1), -1) : goTo(pageNum - 1); }
    else if (e.key === 'f' || e.key === 'F') setMode(mode === 'flipbook' ? 'original' : 'flipbook');
    else if (e.key === 'b' || e.key === 'B') { var b = $('bookmarkBtn'); if (b) b.click(); }
    else if (e.key === 'Escape') { closePanels(); if (S.isFullscreen()) S.exitFullscreenDoc().catch(function () {}); }
  });
  armAutoHide();
  renderSideLists();
});
