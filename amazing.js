// SAVVY Reader — AMAZING FEATURES (2026-12-02).
// Additive wow layer: nothing here edits reader.js / epub.js / app.js.
// It only READS their real state (progress, highlights, reading days)
// through the globals they already expose, and adds its own UI.
// Every feature below uses real data from THIS browser only — no
// invented books, counts, reviews or readers anywhere.
//   A1 · Finish celebration — a quiet fanfare on the last page.
//   A2 · Focus mode — one bright paragraph, the rest fades (PDF Smart).
//   A3 · Today's reading-goal ring — real pages read today (home).
//   A4 · Quote card — a shareable image from the reader's OWN highlight.
//   A5 · Streak lights — pure CSS restyle, see amazing.css.
//   A6 · Offline badge — honest "you're offline, books still open".
(function (global) {
  'use strict';
  var S = global.SavvyReader || null;
  var DOC = document;

  function $(id) { return DOC.getElementById(id); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function todayStr(d) {
    d = d || new Date();
    function p(n) { return (n < 10 ? '0' : '') + n; }
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
  }
  function reducedMotion() {
    return (S && S.reducedMotion) ? S.reducedMotion()
      : !!(global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }
  function toast(msg, kind) { if (S && S.toast) S.toast(msg, kind); }
  function bookId() { return global.currentBookId || ''; }
  function bookName() { return global.currentBookName || ''; }
  function bookIsOpen() {
    var id = bookId(), name = bookName();
    return !!id && name !== 'Sample book' && name !== '';
  }
  function storeGet(k) { try { return global.localStorage.getItem(k); } catch (e) { return null; } }
  function storeSet(k, v) { try { global.localStorage.setItem(k, v); } catch (e) {} }

  // ---- shared: distinct pages read today (real positions only) ------
  // PDF: window.pageNum (a real page of a real book). EPUB: the
  // rendition's current displayed page inside its chapter. Each
  // distinct (book, chapter, page) counts once per day — turning
  // back and forth never inflates the count.
  var PAGES_PREFIX = 'savvyAmazing:pages:';
  function pagesKey(date) { return PAGES_PREFIX + date; }
  function loadTodayPages(date) {
    try {
      var arr = JSON.parse(storeGet(pagesKey(date)) || '[]');
      return Array.isArray(arr) ? arr : [];
    } catch (e) { return []; }
  }
  function recordPosition() {
    if (!bookIsOpen()) return;
    var key = null;
    try {
      if (typeof global.pageNum === 'number' && global.pdfDoc) {
        key = bookId() + '|pdf|' + global.pageNum;
      } else if (global.rendition && global.rendition.currentLocation) {
        var loc = global.rendition.currentLocation();
        if (loc && loc.start) {
          var d = loc.start.displayed || {};
          key = bookId() + '|' + (loc.start.href || '') + '|' + (d.page || 1);
        }
      }
    } catch (e) { key = null; }
    if (!key) return;
    var today = todayStr();
    var list = loadTodayPages(today);
    if (list.indexOf(key) === -1) {
      list.push(key);
      if (list.length > 500) list = list.slice(-500);
      storeSet(pagesKey(today), JSON.stringify(list));
    }
    // Prune pages older than 31 days so storage never grows forever.
    try {
      var cutoff = new Date(); cutoff.setDate(cutoff.getDate() - 31);
      var cut = todayStr(cutoff);
      Object.keys(global.localStorage).forEach(function (k) {
        if (k.indexOf(PAGES_PREFIX) === 0 && k.slice(PAGES_PREFIX.length) < cut) {
          global.localStorage.removeItem(k);
        }
      });
    } catch (e) {}
  }
  function watchProgress() {
    var wrap = $('progressWrap');
    if (!wrap) return;
    // Record the opening position too (a reload re-opens the same page).
    setTimeout(recordPosition, 1500);
    if (global.MutationObserver) {
      new MutationObserver(function () { recordPosition(); })
        .observe(wrap, { attributes: true, attributeFilter: ['aria-valuenow'] });
    }
  }

  // ---- A1 · Finish celebration ---------------------------------------
  // Fires when real progress reaches 100% — last PDF page, or the end
  // of the EPUB. Once per book per day, and once per page-load, so
  // scrubbing back and forth on the last page never re-fires it.
  var FINISH_PREFIX = 'savvyAmazing:finished:';
  var finishShownThisLoad = {};
  var lastFocused = null;
  function confetti(host) {
    if (reducedMotion() || !host) return;
    var box = DOC.createElement('div');
    box.className = 'amazing-confetti';
    box.setAttribute('aria-hidden', 'true');
    var colors = ['#d9a441', '#174c3a', '#7fa08f', '#b49a68', '#f3d98b'];
    for (var i = 0; i < 26; i++) {
      var p = DOC.createElement('i');
      p.style.left = (Math.random() * 100) + '%';
      p.style.background = colors[i % colors.length];
      p.style.animationDelay = (Math.random() * 0.5) + 's';
      p.style.animationDuration = (2 + Math.random() * 1.2) + 's';
      box.appendChild(p);
    }
    host.appendChild(box);
    setTimeout(function () { if (box.parentNode) box.parentNode.removeChild(box); }, 3600);
  }
  function showFinish() {
    var id = bookId();
    if (!bookIsOpen() || finishShownThisLoad[id]) return;
    if (storeGet(FINISH_PREFIX + id) === todayStr()) return;
    finishShownThisLoad[id] = true;
    storeSet(FINISH_PREFIX + id, todayStr());
    // Keep a finished-books record for a future stats view: real
    // finishes only, with the real book name and date.
    try {
      var list = JSON.parse(storeGet('savvyAmazing:finished-list:v1') || '[]');
      if (!Array.isArray(list)) list = [];
      list = list.filter(function (f) { return f && f.id !== id; });
      list.unshift({ id: id, name: bookName(), date: todayStr() });
      storeSet('savvyAmazing:finished-list:v1', JSON.stringify(list.slice(0, 50)));
    } catch (e) {}
    lastFocused = DOC.activeElement;
    var ov = DOC.createElement('div');
    ov.className = 'amazing-finish';
    ov.setAttribute('role', 'dialog');
    ov.setAttribute('aria-label', 'You finished the book');
    ov.innerHTML = '<div class="amazing-finish-card">'
      + '<div class="amazing-finish-rule" aria-hidden="true"></div>'
      + '<h2>You finished &ldquo;' + esc(bookName()) + '&rdquo;</h2>'
      + '<p>Every page, start to finish — nicely read. Your place is saved, so you can come back to any page whenever you like.</p>'
      + '<p class="btn-row"><button type="button" class="btn btn-primary" id="amazingAgainBtn">Read again from the start</button> '
      + '<button type="button" class="btn btn-secondary" id="amazingFinishClose">Keep browsing</button></p>'
      + '</div>';
    DOC.body.appendChild(ov);
    confetti(DOC.body);
    function close() {
      if (ov.parentNode) ov.parentNode.removeChild(ov);
      if (lastFocused && lastFocused.focus) { try { lastFocused.focus(); } catch (e) {} }
      DOC.removeEventListener('keydown', onKey, true);
    }
    function onKey(e) { if (e.key === 'Escape') { e.preventDefault(); close(); } }
    DOC.addEventListener('keydown', onKey, true);
    ov.addEventListener('click', function (e) { if (e.target === ov) close(); });
    var closeBtn = $('amazingFinishClose');
    if (closeBtn) closeBtn.addEventListener('click', close);
    var againBtn = $('amazingAgainBtn');
    if (againBtn) {
      againBtn.addEventListener('click', function () {
        close();
        try {
          if (typeof global.goTo === 'function' && global.pdfDoc) global.goTo(1);
          else if (typeof global.scrubGo === 'function') global.scrubGo(0);
          else if (global.rendition && global.rendition.display) global.rendition.display();
        } catch (e) {}
      });
      againBtn.focus();
    }
  }
  function watchFinish() {
    var wrap = $('progressWrap');
    if (!wrap) return;
    function check() {
      var v = wrap.getAttribute('aria-valuenow');
      if (String(v) !== '100') return;
      // PDF: also require the real last page (aria-valuenow rounds).
      if (global.pdfDoc && typeof global.pageNum === 'number' && global.pageNum !== global.pdfDoc.numPages) return;
      showFinish();
    }
    if (global.MutationObserver) {
      new MutationObserver(check).observe(wrap, { attributes: true, attributeFilter: ['aria-valuenow'] });
    }
    setTimeout(check, 1500);
  }

  // ---- A2 · Focus mode (PDF Smart Reading only) -----------------------
  // One paragraph bright, the rest fades. Works on the Smart view's
  // real <p> elements; the EPUB rendition lives in an iframe, so
  // focus mode is PDF-only and says so plainly.
  var FOCUS_KEY = 'savvyAmazing:focus';
  // FIX AGENT G (2026-12-02): Focus mode is OFF by default.
  // Verified against the local tree AND the live file: there was
  // never a default-on line — focusOn starts false and only a stored
  // '1' turns it back on. The "default ON" the inspection saw was
  // that stored '1' in the inspected browser profile (one earlier
  // tap on Aa → Focus persists across every later session, silently,
  // so it LOOKS like a default). The default is now named here so it
  // cannot drift back: a missing key, '0', or any other value stays
  // OFF; only a reader who explicitly turned Focus on keeps it, and
  // restoring it now says so with a toast naming how to turn it off.
  var FOCUS_DEFAULT_ON = false;
  var focusOn = false, focusRaf = null;
  function isPdfReader() {
    return !!$('smartView') && typeof global.goTo === 'function'
      && global.location.pathname.indexOf('reader.html') >= 0;
  }
  function smartVisible() {
    var v = $('view-smart');
    return !!v && !v.hidden;
  }
  function brightestPara() {
    var view = $('smartView');
    if (!view) return;
    var rect = view.getBoundingClientRect();
    var target = rect.top + rect.height * 0.45;
    var best = null, bestDist = Infinity;
    view.querySelectorAll('p, h3.smart-head').forEach(function (el) {
      var r = el.getBoundingClientRect();
      if (r.height === 0) return;
      var d = Math.abs((r.top + r.height / 2) - target);
      if (d < bestDist) { bestDist = d; best = el; }
    });
    view.querySelectorAll('.focus-bright').forEach(function (el) { el.classList.remove('focus-bright'); });
    if (best) best.classList.add('focus-bright');
  }
  function applyFocusSoon() {
    if (!focusOn) return;
    if (focusRaf) return;
    focusRaf = global.requestAnimationFrame ? global.requestAnimationFrame(function () {
      focusRaf = null; brightestPara();
    }) : setTimeout(function () { focusRaf = null; brightestPara(); }, 50);
  }
  function setFocus(on, silent) {
    focusOn = !!on;
    DOC.body.classList.toggle('amazing-focus', focusOn);
    storeSet(FOCUS_KEY, focusOn ? '1' : '0');
    var btn = $('amazingFocusBtn');
    if (btn) btn.setAttribute('aria-pressed', focusOn ? 'true' : 'false');
    if (focusOn) {
      if (!smartVisible()) {
        // Not in Smart Reading right now: stay off for this view, but
        // keep the saved choice — switching to Smart re-applies it
        // (see the #view-smart observer in initFocus).
        focusOn = false;
        DOC.body.classList.remove('amazing-focus');
        if (btn) btn.setAttribute('aria-pressed', 'false');
        if (!silent) toast('Focus mode works in Smart Reading — switch to Smart first.');
        return;
      }
      applyFocusSoon();
      if (!silent) toast('Focus mode on — one paragraph bright, the rest fades. Scroll to move the light.', 'success');
    } else if (!silent) {
      var view = $('smartView');
      if (view) view.querySelectorAll('.focus-bright').forEach(function (el) { el.classList.remove('focus-bright'); });
    }
  }
  function initFocus() {
    if (!isPdfReader()) return;
    var pop = $('settingsPopover');
    if (!pop) return;
    var sec = DOC.createElement('section');
    sec.className = 'settings-group';
    sec.setAttribute('aria-label', 'Focus mode');
    sec.innerHTML = '<h3>Focus</h3><div class="btn-row">'
      + '<button class="btn btn-secondary btn-sm" id="amazingFocusBtn" type="button" aria-pressed="false">Focus mode</button></div>'
      + '<p class="muted" style="margin:6px 0 0">One paragraph bright, the rest fades. Smart Reading only.</p>';
    pop.appendChild(sec);
    var btn = $('amazingFocusBtn');
    if (btn) btn.addEventListener('click', function () { setFocus(!focusOn); });
    var view = $('smartView');
    if (view) view.addEventListener('scroll', applyFocusSoon, { passive: true });
    global.addEventListener('resize', applyFocusSoon);
    // Re-apply when the reader switches into Smart mode.
    var smart = $('view-smart');
    if (smart && global.MutationObserver) {
      new MutationObserver(function () { if (focusOn && smartVisible()) applyFocusSoon(); })
        .observe(smart, { attributes: true, attributeFilter: ['hidden'] });
    }
    if (FOCUS_DEFAULT_ON || storeGet(FOCUS_KEY) === '1') {
      setFocus(true, true);
      if (storeGet(FOCUS_KEY) === '1') toast('Focus mode is on — your saved choice. Turn it off in Aa, under Focus.');
    }
  }

  // ---- A3 · Today's reading-goal ring (home) --------------------------
  // A real ring for a real count: distinct pages read today (see
  // recordPosition). Goal is the reader's own choice, saved locally.
  var GOAL_KEY = 'savvyAmazing:goal';
  var GOAL_CHOICES = [5, 10, 20];
  function goalValue() {
    var g = parseInt(storeGet(GOAL_KEY) || '10', 10);
    return GOAL_CHOICES.indexOf(g) >= 0 ? g : 10;
  }
  function renderGoalRing() {
    var section = $('continueSection');
    var main = $('main') || DOC.body;
    if (!section || !$('streakBox')) {
      // Home without the engagement section (or a reader page): the
      // ring only belongs on the home page.
      if (!DOC.querySelector('#saved-library')) return;
      section = null;
    }
    if ($('amazingGoalCard')) return;
    var card = DOC.createElement('section');
    card.className = 'card';
    card.id = 'amazingGoalCard';
    card.setAttribute('aria-labelledby', 'amazing-goal-title');
    var C = 2 * Math.PI * 32;
    card.innerHTML = '<h2 id="amazing-goal-title">Today&rsquo;s reading</h2>'
      + '<div class="amazing-goal"><div class="amazing-goal-ring" aria-hidden="true">'
      + '<svg viewBox="0 0 76 76"><circle class="ring-bg" cx="38" cy="38" r="32"></circle>'
      + '<circle class="ring-fg" id="amazingRingFg" cx="38" cy="38" r="32" stroke-dasharray="' + C.toFixed(1) + '" stroke-dashoffset="' + C.toFixed(1) + '"></circle></svg>'
      + '<span class="amazing-goal-num"><strong id="amazingGoalNum">0</strong><span id="amazingGoalDen">of 10</span></span></div>'
      + '<div class="amazing-goal-body"><p id="amazingGoalText" class="muted">No pages read yet today — open a book and turn a page to start the ring.</p>'
      + '<div class="amazing-goal-btns" role="group" aria-label="Daily page goal">'
      + '<span class="muted">Daily goal:</span>'
      + GOAL_CHOICES.map(function (g) {
          return '<button type="button" class="btn btn-secondary btn-sm" data-amazing-goal="' + g + '" aria-pressed="' + (g === goalValue()) + '">' + g + ' pages</button>';
        }).join('')
      + '</div></div></div>';
    if (section && section.parentNode) section.parentNode.insertBefore(card, section.nextSibling);
    else main.appendChild(card);
    updateGoalRing();
    card.addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('[data-amazing-goal]') : null;
      if (!b) return;
      storeSet(GOAL_KEY, b.getAttribute('data-amazing-goal'));
      updateGoalRing();
    });
    // Another tab (the reader) records pages — refresh the ring live.
    global.addEventListener('storage', function (e) {
      if (e && e.key && e.key.indexOf(PAGES_PREFIX) === 0) updateGoalRing();
    });
  }
  function updateGoalRing() {
    var card = $('amazingGoalCard');
    if (!card) return;
    var goal = goalValue();
    var count = loadTodayPages(todayStr()).length;
    var pct = goal > 0 ? Math.min(1, count / goal) : 0;
    var C = 2 * Math.PI * 32;
    var fg = $('amazingRingFg');
    if (fg) fg.style.strokeDashoffset = (C * (1 - pct)).toFixed(1);
    var num = $('amazingGoalNum'); if (num) num.textContent = String(count);
    var den = $('amazingGoalDen'); if (den) den.textContent = 'of ' + goal;
    var txt = $('amazingGoalText');
    if (txt) {
      txt.textContent = count === 0
        ? 'No pages read yet today — open a book and turn a page to start the ring.'
        : count >= goal
          ? count + ' pages read today — daily goal reached. Beautifully done.'
          : count + ' page' + (count === 1 ? '' : 's') + ' read today — ' + (goal - count) + ' more to reach your ' + goal + '-page goal.';
    }
    card.querySelectorAll('[data-amazing-goal]').forEach(function (b) {
      b.setAttribute('aria-pressed', parseInt(b.getAttribute('data-amazing-goal'), 10) === goal ? 'true' : 'false');
    });
  }

  // ---- A4 · Quote card from the reader's OWN highlight ----------------
  // The text is the reader's own highlight (or, if there is none, the
  // button says so) — never book text chosen by us, never a quote we
  // invented. Drawn on a canvas in this browser: pine gradient, gold
  // rule, the reader's words, the real book title, their own name.
  function latestHighlightText() {
    if (!S || !bookIsOpen()) return null;
    var list = S.loadList(bookId(), 'highlights') || [];
    for (var i = list.length - 1; i >= 0; i--) {
      var t = ((list[i] && list[i].text) || '').trim();
      if (t) return t;
    }
    return null;
  }
  function wrapLines(ctx, text, maxWidth) {
    var words = text.split(/\s+/), lines = [], line = '';
    words.forEach(function (w) {
      var test = line ? line + ' ' + w : w;
      if (ctx.measureText(test).width > maxWidth && line) { lines.push(line); line = w; }
      else line = test;
    });
    if (line) lines.push(line);
    return lines;
  }
  function drawQuoteCard(text, book, readerName) {
    var W = 1080, H = 1080;
    var cv = DOC.createElement('canvas');
    cv.width = W; cv.height = H;
    var ctx = cv.getContext('2d');
    var grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#0e2a22'); grad.addColorStop(1, '#123d2f');
    ctx.fillStyle = grad; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = 'rgba(180,154,104,.55)'; ctx.lineWidth = 2;
    ctx.strokeRect(48, 48, W - 96, H - 96);
    ctx.fillStyle = '#b49a68';
    ctx.font = '700 150px Georgia, serif';
    ctx.fillText('“', 90, 260);
    var quote = text.length > 220 ? text.slice(0, 217).trim() + '…' : text;
    ctx.fillStyle = '#f7f4ec';
    ctx.font = '600 54px "Noto Serif Bengali", Georgia, serif';
    var lines = wrapLines(ctx, quote, 840);
    if (lines.length > 8) lines = lines.slice(0, 8);
    var y = 340;
    lines.forEach(function (ln) { ctx.fillText(ln, 110, y); y += 78; });
    ctx.fillStyle = '#b49a68';
    ctx.fillRect(110, y + 10, 120, 4);
    ctx.fillStyle = '#d8e2d9';
    ctx.font = '600 40px Georgia, serif';
    ctx.fillText(book, 110, y + 86);
    ctx.font = '400 30px Georgia, serif';
    ctx.fillStyle = '#a9c6b2';
    var foot = readerName ? 'Highlighted by ' + readerName + ' · SAVVY Publications' : 'SAVVY Publications';
    ctx.fillText(foot, 110, y + 140);
    return cv.toDataURL('image/png');
  }
  function showQuoteCard(dataUrl) {
    var old = DOC.querySelector('.amazing-card-modal');
    if (old && old.parentNode) old.parentNode.removeChild(old);
    var last = DOC.activeElement;
    var modal = DOC.createElement('div');
    modal.className = 'amazing-card-modal';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-label', 'Your quote card');
    var canShare = !!(global.navigator && global.navigator.share && global.navigator.canShare);
    modal.innerHTML = '<div class="amazing-card-box">'
      + '<img alt="Quote card made from your own highlight" src="' + dataUrl + '">'
      + '<p>Made from your own highlight — your words, your book. Save it or share it anywhere.</p>'
      + '<p class="btn-row">'
      + '<a class="btn btn-primary" id="amazingCardDownload" href="' + dataUrl + '" download="savvy-quote.png">Save image</a>'
      + (canShare ? '<button type="button" class="btn btn-secondary" id="amazingCardShare">Share…</button>' : '')
      + '<button type="button" class="btn btn-ghost" id="amazingCardClose">Close</button>'
      + '</p></div>';
    DOC.body.appendChild(modal);
    function close() {
      if (modal.parentNode) modal.parentNode.removeChild(modal);
      if (last && last.focus) { try { last.focus(); } catch (e) {} }
      DOC.removeEventListener('keydown', onKey, true);
    }
    function onKey(e) { if (e.key === 'Escape') { e.preventDefault(); close(); } }
    DOC.addEventListener('keydown', onKey, true);
    modal.addEventListener('click', function (e) { if (e.target === modal) close(); });
    var dl = $('amazingCardDownload');
    if (dl) dl.addEventListener('click', function () { toast('Quote card saved as an image.', 'success'); });
    var sh = $('amazingCardShare');
    if (sh) sh.addEventListener('click', function () {
      try {
        var blob = null;
        var parts = dataUrl.split(',');
        var bin = global.atob(parts[1]);
        var arr = new Uint8Array(bin.length);
        for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
        blob = new Blob([arr], { type: 'image/png' });
        var file = new File([blob], 'savvy-quote.png', { type: 'image/png' });
        if (global.navigator.canShare({ files: [file] })) {
          global.navigator.share({ files: [file], title: 'My reading quote — SAVVY Publications' })
            .catch(function () {});
          return;
        }
      } catch (e) {}
      toast('Sharing images is not supported in this browser — use “Save image” instead.');
    });
    var cl = $('amazingCardClose');
    if (cl) { cl.addEventListener('click', close); cl.focus(); }
  }
  function initQuoteCard() {
    var panel = $('notesPanel');
    if (!panel) return;
    var p = DOC.createElement('p');
    p.innerHTML = '<button class="btn btn-secondary btn-sm" id="amazingQuoteBtn" type="button">Make a quote card from my latest highlight</button> '
      + '<span class="amazing-quote-status" id="amazingQuoteStatus" role="status"></span>';
    panel.appendChild(p);
    var btn = $('amazingQuoteBtn');
    var st = $('amazingQuoteStatus');
    if (!btn) return;
    btn.addEventListener('click', function () {
      var text = latestHighlightText();
      if (!text) {
        var msg = 'No highlight yet — select some text in the book, then tap Highlight, and come back here.';
        if (st) st.textContent = msg;
        toast(msg);
        return;
      }
      if (st) st.textContent = '';
      var readerName = '';
      try { readerName = (global.localStorage.getItem('savvyReaderName') || '').trim(); } catch (e) {}
      showQuoteCard(drawQuoteCard(text, bookName(), readerName));
    });
  }

  // ---- A6 · Offline badge ---------------------------------------------
  function initOfflineBadge() {
    var badge = DOC.createElement('div');
    badge.className = 'amazing-offline-badge';
    badge.setAttribute('role', 'status');
    badge.textContent = 'You\u2019re offline — your saved books still open.';
    badge.hidden = !!global.navigator.onLine;
    DOC.body.appendChild(badge);
    function update() { badge.hidden = !!global.navigator.onLine; }
    global.addEventListener('online', update);
    global.addEventListener('offline', update);
  }

  // ---- init -------------------------------------------------------------
  function init() {
    var isHome = !!$('streakBox') || !!$('saved-library');
    var isReader = !!$('readerStage') || !!$('progressWrap');
    if (isHome) renderGoalRing();
    if (isReader) {
      watchProgress();
      watchFinish();
      initFocus();
      initQuoteCard();
    }
    initOfflineBadge();
  }
  if (DOC.readyState === 'loading') DOC.addEventListener('DOMContentLoaded', init);
  else init();
})(window);
