// SAVVY Reader — EPUB, Phase 06: three reading modes (client-side, local file).
// Uses ePub.js (CDN) + JSZip. Mode 1 Smart Reading: reflowable ePub.js
// rendition with font/theme controls (Bangla stays Unicode text, never images).
// Mode 2 Original Page: paginated rendition preserving the EPUB's own styles,
// spread view, zoom via rendition resize. Mode 3 Flipbook: the same rendition
// with a realistic page-turn animation + gestures/keys/sound (off by default).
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
    if (lbl) lbl.textContent = pct + '% • ' + (loc.start.displayedPage || '') + ' • Chapter ' + chapterIndex(loc.start.href);
    var info = $('pageInfo'); if (info) info.textContent = pct + '% • Chapter ' + chapterIndex(loc.start.href);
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

function flipStep(dir) {
  if (flipBusy || !rendition) return;
  var leaf = $('flipLeaf');
  var go = function () { if (dir > 0) rendition.next(); else rendition.prev(); if (prefs.sound) S.playTurnSound(); };
  if (S.reducedMotion() || !leaf || mode !== 'flipbook') { go(); return; }
  flipBusy = true;
  leaf.classList.remove('anim-forward', 'anim-back'); void leaf.offsetWidth;
  leaf.classList.add(dir > 0 ? 'anim-forward' : 'anim-back');
  leaf.addEventListener('animationend', function handler() {
    leaf.removeEventListener('animationend', handler); leaf.classList.remove('anim-forward', 'anim-back'); flipBusy = false; go();
  }, { once: true });
  setTimeout(function () { if (flipBusy) { flipBusy = false; go(); } }, 900);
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
function armAutoHide() {
  var bar = $('readerToolbar'); if (!bar) return;
  function show() { bar.classList.remove('auto-hidden'); clearTimeout(idleTimer); idleTimer = setTimeout(function () { if (book && !document.querySelector('.reader-panel:not([hidden])')) bar.classList.add('auto-hidden'); }, 4000); }
  ['mousemove', 'touchstart', 'keydown'].forEach(function (ev) { document.addEventListener(ev, show, { passive: true }); });
  show();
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
    await loadEpub(buf, f.name, 'local-' + f.name);
  });
  document.querySelectorAll('[data-mode-btn]').forEach(function (b) {
    b.addEventListener('click', function () { setMode(b.dataset.modeBtn); });
  });
  $('prevBtn').onclick = function () { if (mode === 'flipbook') flipStep(-1); else if (rendition) rendition.prev(); };
  $('nextBtn').onclick = function () { if (mode === 'flipbook') flipStep(1); else if (rendition) rendition.next(); };
  $('zoomIn').onclick = function () { if (mode === 'smart') { prefs.fontSize = Math.min(prefs.fontSize + 2, 28); applyPrefs(); } else if (rendition) { rendition.resize(); } };
  $('zoomOut').onclick = function () { if (mode === 'smart') { prefs.fontSize = Math.max(prefs.fontSize - 2, 14); applyPrefs(); } };
  var fsBtn = $('fullscreenBtn'); if (fsBtn) fsBtn.onclick = function () { var st = $('readerStage'); if (document.fullscreenElement) document.exitFullscreen(); else if (st) st.requestFullscreen && st.requestFullscreen(); };
  $('themeBtn').onclick = function () {
    var order = ['light', 'sepia', 'dark', 'paper'];
    prefs.theme = order[(order.indexOf(prefs.theme) + 1) % order.length];
    applyPrefs();
  };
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
    S.saveList(currentBookId, 'bookmarks', list); renderSideLists(); status('Bookmarked. You will resume here next time.');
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
    renderSideLists(); status('Highlighted and saved.');
  };
  var noteBtn = $('addNoteBtn'); if (noteBtn) noteBtn.onclick = function () {
    var inp = $('noteInput'); var text = inp.value.trim(); if (!text || !rendition) return;
    var loc = rendition.currentLocation(); var cfi = loc && loc.start ? loc.start.cfi : null;
    var list = S.loadList(currentBookId, 'notes');
    list.push({ cfi: cfi, label: 'Chapter ' + chapterIndex(loc && loc.start ? loc.start.href : ''), text: text, at: Date.now() });
    S.saveList(currentBookId, 'notes', list); inp.value = ''; renderSideLists();
  };
  document.addEventListener('click', function (e) {
    var bm = e.target.closest('[data-bm]'); if (bm) { var b = S.loadList(currentBookId, 'bookmarks')[+bm.dataset.bm]; if (b && b.cfi) rendition.display(b.cfi); closePanels(); return; }
    var bmd = e.target.closest('[data-bm-del]'); if (bmd) { var l = S.loadList(currentBookId, 'bookmarks'); l.splice(+bmd.dataset.bmDel, 1); S.saveList(currentBookId, 'bookmarks', l); renderSideLists(); return; }
    var hl = e.target.closest('[data-hl]'); if (hl) { var h = S.loadList(currentBookId, 'highlights')[+hl.dataset.hl]; if (h && h.cfi) rendition.display(h.cfi); closePanels(); return; }
    var hld = e.target.closest('[data-hl-del]'); if (hld) { var l2 = S.loadList(currentBookId, 'highlights'); l2.splice(+hld.dataset.hlDel, 1); S.saveList(currentBookId, 'highlights', l2); renderSideLists(); return; }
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
    else if (e.key === 'Escape') { closePanels(); if (document.fullscreenElement) document.exitFullscreen(); }
  });
  armAutoHide(); renderSideLists();
});
