// SAVVY Reader — anti-screenshot / anti-share guards (best-effort only).
// HONEST LIMIT: no website can fully block screenshots. The operating
// system (Windows Snipping Tool, macOS screenshot, phone screenshot buttons)
// captures the screen outside the browser, and no web page can stop that,
// and neither can a photo of the screen taken with another phone. What this
// file does is DETER casual screenshots as strongly as the web allows: it
// blanks/blurs the page the moment focus is lost, a screenshot key is
// pressed, printing starts, or a screen share/recording begins; it clears
// the clipboard while a book is open; and it puts a faint per-device mark
// on every page so a leaked screenshot can be traced back to a device.
// True blocking needs a native app (Android FLAG_SECURE / iOS screenshot
// detection). No copy here ever claims screenshots are impossible.
(function () {
  'use strict';

  // --- Guard overlay -------------------------------------------------------
  var guard = document.getElementById('screenshotGuard');
  if (!guard) {
    guard = document.createElement('div');
    guard.id = 'screenshotGuard';
    guard.innerHTML = '<div class="guard-box">'
      + '<div class="guard-title">Screenshot protection is on</div>'
      + '<p>Screenshot protection is on in this reader. The page is hidden while this warning is shown.</p>'
      + '<p class="guard-small">A faint mark on each page helps trace a shared screenshot to this device. Honest note: no website can fully stop a screenshot taken by the operating system — this deters casual screenshots.</p>'
      + '<p><button type="button" class="guard-dismiss" id="guardDismiss">Dismiss — Esc</button></p>'
      + '<p class="guard-small">Tap anywhere or press Esc to dismiss.</p>'
      + '</div>';
    document.body.appendChild(guard);
  }
  var hideTimer = null;
  // Screenshot-key / print lock: for a few seconds after a real
  // screenshot or print attempt the guard cannot be dismissed, so the
  // captured image still shows the warning, not the book page. Blur /
  // tab-hide guards are never locked — they must always be dismissible.
  var guardLockedUntil = 0;
  function showGuard(lockMs) {
    guard.classList.add('on');
    if (lockMs) guardLockedUntil = Date.now() + lockMs;
    if (hideTimer) { clearTimeout(hideTimer); hideTimer = null; }
  }
  function hideGuard(delayMs) {
    if (hideTimer) clearTimeout(hideTimer);
    hideTimer = setTimeout(function () { guard.classList.remove('on'); }, delayMs || 0);
  }
  // Dismiss the guard (Escape / tap). The trap this fixes: the guard
  // used to appear on window blur and NEVER go away — clicking into the
  // EPUB rendition (an iframe) fires blur on the top window, and focus
  // never returns to it while the reader keeps reading inside the
  // iframe, so the overlay covered every click forever. Dismissing is
  // always allowed except inside the short screenshot-key lock above,
  // and the failsafe below hides the guard whenever the page is focused
  // and the user interacts with it, so it can never trap the book.
  function dismissGuard() {
    if (Date.now() < guardLockedUntil) return;
    hideGuard(0);
  }
  guard.addEventListener('click', dismissGuard);
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && guard.classList.contains('on')) dismissGuard();
  });
  // Failsafe: if the page is focused and the user is interacting with
  // it, the guard has no business staying up.
  ['pointerdown', 'keydown'].forEach(function (ev) {
    document.addEventListener(ev, function () {
      if (guard.classList.contains('on') && document.hasFocus() && Date.now() >= guardLockedUntil) hideGuard(0);
    }, { passive: true });
  });
  // Expose for the reader so a page re-render can re-hide the guard.
  window.savvyShowGuard = showGuard;
  window.savvyHideGuard = hideGuard;

  // --- Is a book open? -----------------------------------------------------
  // The guards below (clipboard clearing, screen-share blur) only run
  // while a book is actually open. .has-book is set on #readerShell /
  // #readerStage by setHasBook() in reader.js / epub.js; the home page
  // has neither, so everything here is a no-op there.
  function bookOpen() {
    var s = document.getElementById('readerShell');
    var st = document.getElementById('readerStage');
    return !!((s && s.classList.contains('has-book')) || (st && st.classList.contains('has-book')));
  }

  // --- Blank the page when it loses focus / becomes hidden -----------------
  // Screenshot tools (Snipping Tool, Win+Shift+S, Cmd+Shift+4, phone
  // screenshot) usually take focus away from the page first — blank it
  // then. BUT: clicking into the EPUB rendition (an iframe) also fires
  // blur on the top window, while document.hasFocus() stays true — that
  // must NOT show the guard, or the overlay traps the reader (see
  // dismissGuard). So blur blanks INSTANTLY only when the whole document
  // really lost focus, checked synchronously; the delayed re-check is
  // just a fallback for browsers where hasFocus() lags the event.
  // FIX AGENT H (2026-12-02): the guard used to hide 400ms AFTER the
  // page regained focus / became visible. In that window the guard
  // (fixed inset:0, z-index 120) still covered the toolbar (z-index
  // 70), so the first tap after coming back dismissed the guard
  // instead of reaching the toolbar button — the toolbar looked
  // "covered" and needed a second tap. Hide it at once when the user
  // is back, so the first tap lands on the toolbar. The 3-second lock
  // after a real screenshot key is still respected: while locked the
  // guard stays up and keeps eating taps, exactly as intended.
  // 2026-12-03: focus/visible return now keeps the blank for a short
  // 150ms settle (a screenshot tool's overlay may still be fading), but
  // the pointerdown/keydown failsafe above still hides it instantly on
  // any real interaction, so the first tap still lands.
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) showGuard();
    else if (Date.now() >= guardLockedUntil) hideGuard(150);
  });
  window.addEventListener('blur', function () {
    if (!document.hasFocus()) { showGuard(); return; }
    setTimeout(function () { if (!document.hasFocus()) showGuard(); }, 150);
  });
  window.addEventListener('focus', function () { if (Date.now() >= guardLockedUntil) hideGuard(150); });
  window.addEventListener('pagehide', function () { showGuard(); });

  // --- Screenshot / print shortcuts ---------------------------------------
  function inField(t) {
    return !!t && ((t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT') || t.isContentEditable);
  }
  function isCaptureShortcut(e) {
    var key = (e.key || '').toLowerCase();
    var isPrintScreen = e.key === 'PrintScreen' || e.keyCode === 44 || e.keyCode === 42;
    var mod = e.metaKey || e.ctrlKey;
    // Win+Shift+S (Snipping Tool) / Cmd+Shift+3/4/5 / Ctrl+Shift+3/4.
    // The modifier is REQUIRED: a bare Shift+S is a capital S while
    // typing, and must never blank the page. (An earlier version of
    // this check fired on any Shift+3/4/5/S — that false positive is
    // fixed here.)
    var isShotCombo = mod && e.shiftKey && (key === 's' || key === '3' || key === '4' || key === '5');
    var isAltShot = e.altKey && isPrintScreen; // Alt+PrintScreen (active window)
    var isPrint = mod && (key === 'p' || key === 's'); // Ctrl/Cmd+P print, Ctrl/Cmd+S save
    // Ctrl/Cmd+C copy — but NOT while typing in a field: copying text
    // the user just typed (search box, Go-to) is their own text.
    var isCopy = mod && key === 'c' && !inField(e.target);
    var isViewSource = mod && key === 'u';
    return isPrintScreen || isShotCombo || isAltShot || isPrint || isCopy || isViewSource;
  }
  function onCaptureKey(e) {
    // Lock the guard for the same 3 seconds it stays up, so a tap or
    // Esc cannot un-blank the page while the screenshot is taken.
    // Blank for at least 3 seconds so a screenshot taken at that moment
    // captures the warning, not the book page. Also try to clear the
    // clipboard (PrintScreen on Windows copies to clipboard).
    showGuard(3000);
    clearClipboardNow();
    hideGuard(3000);
  }
  document.addEventListener('keydown', function (e) {
    if (!isCaptureShortcut(e)) return; // reading keys (arrows, PgUp/Dn,
    // Home/End, F, B, Esc, Ctrl+plus/minus, Space) pass through untouched.
    e.preventDefault();
    e.stopPropagation();
    onCaptureKey(e);
    return false;
  }, true);
  // Firefox delivers PrintScreen on keyup, not keydown — catch it there too.
  document.addEventListener('keyup', function (e) {
    if (e.key === 'PrintScreen' || e.keyCode === 44) {
      e.preventDefault();
      onCaptureKey(e);
    }
  }, true);

  // --- Printing ------------------------------------------------------------
  window.addEventListener('beforeprint', function () { showGuard(); });
  window.addEventListener('afterprint', function () { hideGuard(0); });

  // --- Copy / drag / select / right-click ----------------------------------
  document.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  document.addEventListener('copy', function (e) {
    // Copying text the user typed into a field is their own text.
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
    e.preventDefault();
  });
  document.addEventListener('cut', function (e) {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
    e.preventDefault();
  });
  document.addEventListener('dragstart', function (e) { e.preventDefault(); });
  document.addEventListener('selectstart', function (e) {
    // Allow selecting in text inputs (name/email fields), block elsewhere.
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
    // C2: allow text selection inside the Smart Reading view, so the
    // Highlight button can work (window.getSelection() was always empty
    // before, and Highlight always reported "Select some text… first").
    // Selection stays blocked in Original / Flipbook views (canvas pages)
    // and copy/cut/print shortcuts are still intercepted elsewhere, so
    // this does not open a copy path on its own. (The EPUB rendition lives
    // in its own iframe document, so its selection was never affected.)
    if (e.target && e.target.closest && e.target.closest('#smartView')) return;
    e.preventDefault();
  });

  // --- Clipboard defence ---------------------------------------------------
  // PrintScreen on Windows copies the screen to the clipboard. Clear it
  // on a capture key (above) AND every ~3s while a book is open, so a
  // capture taken a moment earlier cannot be pasted out. Only while the
  // reader itself has focus and the page is visible — never while the
  // user is in another app — and never while typing in a field (the
  // user may have copied their own text there). writeText can reject
  // (no permission / no focus); that is fine, it just means this layer
  // could not run this time.
  function clearClipboardNow() {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        var p = navigator.clipboard.writeText('');
        if (p && p.catch) p.catch(function () {});
      }
    } catch (err) {}
  }
  setInterval(function () {
    try {
      if (!bookOpen() || document.hidden || !document.hasFocus()) return;
      var a = document.activeElement;
      if (a && ((a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.tagName === 'SELECT') || a.isContentEditable)) return;
      clearClipboardNow();
    } catch (err) {}
  }, 3000);

  // --- Screen-recording interception ---------------------------------------
  // A page-initiated screen share / recording goes through
  // navigator.mediaDevices.getDisplayMedia. While a book is open, wrap
  // it: the reading area is blurred (CSS body.capture-blur) and the
  // guard overlay is shown for the whole capture, so the stream sees
  // the warning, not the book — and if the reader dismisses the guard
  // mid-capture the blur still keeps the page unreadable. The blur and
  // the guard are removed the moment every track ends, the stream goes
  // inactive, or the user cancels the picker. When no book is open the
  // call passes through completely untouched, and normal page function
  // is never affected. This cannot stop OS-level recorders (OBS, phone
  // screen recording) — only browser-initiated sharing.
  try {
    var md = navigator.mediaDevices;
    if (md && md.getDisplayMedia && !md.__savvyWrapped) {
      var origGDM = md.getDisplayMedia.bind(md);
      md.getDisplayMedia = function (constraints) {
        if (!bookOpen()) return origGDM(constraints);
        document.body.classList.add('capture-blur');
        showGuard();
        var cleaned = false;
        var cleanup = function () {
          if (cleaned) return; cleaned = true;
          document.body.classList.remove('capture-blur');
          if (Date.now() >= guardLockedUntil) hideGuard(0);
        };
        var p;
        try { p = origGDM(constraints); } catch (err) { cleanup(); throw err; }
        return p.then(function (stream) {
          var tracks = (stream.getTracks ? stream.getTracks() : []);
          if (!tracks.length) { cleanup(); return stream; }
          var ended = 0;
          tracks.forEach(function (tr) {
            tr.addEventListener('ended', function () { ended++; if (ended >= tracks.length) cleanup(); });
          });
          if (stream.addEventListener) stream.addEventListener('inactive', cleanup);
          return stream;
        }, function (err) { cleanup(); throw err; });
      };
      md.__savvyWrapped = true;
    }
  } catch (e) {}

  // --- Forensic page mark ---------------------------------------------------
  // A faint diagonal tiled mark on every page, carrying ONLY a short
  // per-device code (e.g. "SV-7KQ2XA") — no name, no email; the demo has
  // no accounts. The code comes from a random id stored only in this
  // browser's localStorage (reader-shared.js getOrCreateDeviceId, same
  // key + hash here as a fallback because this file loads first); the
  // raw id never leaves the device and is never stamped on a page.
  // Effective opacity is ~0.07: readable through, but present in any
  // screenshot of the page, so a leak can be matched to a device.
  // Placement (page only, never over UI text):
  //  - PDF Original: baked into the page canvas after every render
  //    (window.savvyWatermarkCanvas, called from reader.js) — it pans
  //    and zooms with the page.
  //  - PDF/EPUB Flipbook + EPUB viewer: a .wm-tiles overlay div over
  //    the stage (pointer-events:none, so taps/swipes/pinch pass
  //    through; the EPUB chapter lives in an iframe, so the overlay
  //    sits above it from the outside).
  //  - PDF Smart Reading: the tile is the article's own background
  //    (background-attachment:local, UNDER the words, never over them).
  function localDeviceCode() {
    try {
      var id = localStorage.getItem('savvyDeviceId.v1');
      if (!id) {
        var buf = new Uint8Array(10);
        if (window.crypto && crypto.getRandomValues) crypto.getRandomValues(buf);
        else for (var i = 0; i < buf.length; i++) buf[i] = Math.floor(Math.random() * 256);
        id = Array.prototype.map.call(buf, function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
        localStorage.setItem('savvyDeviceId.v1', id);
      }
      var h1 = 0xdeadbeef, h2 = 0x41c6ce57;
      for (var j = 0; j < id.length; j++) {
        var ch = id.charCodeAt(j);
        h1 = Math.imul(h1 ^ ch, 2654435761);
        h2 = Math.imul(h2 ^ ch, 1597334677);
      }
      h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
      h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
      var s = (h2 >>> 0).toString(36).toUpperCase();
      while (s.length < 6) s = '0' + s;
      return 'SV-' + s.slice(0, 6);
    } catch (e) { return 'SV-LOCAL'; }
  }
  function getDeviceCode() {
    try {
      if (window.SavvyReader && SavvyReader.deviceCode) return SavvyReader.deviceCode();
    } catch (e) {}
    return localDeviceCode();
  }
  function makeTile(ink, alpha, code) {
    var c = document.createElement('canvas');
    c.width = 300; c.height = 300;
    var x = c.getContext('2d');
    x.clearRect(0, 0, 300, 300);
    x.save();
    x.translate(150, 150);
    x.rotate(-Math.PI / 6);
    x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillStyle = ink; x.globalAlpha = alpha;
    x.font = '700 17px system-ui, -apple-system, sans-serif';
    x.fillText('SAVVY  ·  ' + code, 0, -12);
    x.font = '600 12px system-ui, -apple-system, sans-serif';
    x.fillText('SAVVY PUBLICATIONS', 0, 12);
    x.restore();
    return c;
  }
  var wmTiles = null;
  function ensureTiles() {
    if (wmTiles) return wmTiles;
    var code = getDeviceCode();
    var dark = makeTile('rgb(16,43,36)', 0.85, code);
    var light = makeTile('rgb(244,247,243)', 0.85, code);
    var darkFaint = makeTile('rgb(16,43,36)', 0.07, code);
    var lightFaint = makeTile('rgb(244,247,243)', 0.07, code);
    var de = document.documentElement;
    de.style.setProperty('--wm-tile-dark', 'url(' + dark.toDataURL() + ')');
    de.style.setProperty('--wm-tile-light', 'url(' + light.toDataURL() + ')');
    de.style.setProperty('--wm-tile-dark-faint', 'url(' + darkFaint.toDataURL() + ')');
    de.style.setProperty('--wm-tile-light-faint', 'url(' + lightFaint.toDataURL() + ')');
    wmTiles = { dark: dark, light: light, darkFaint: darkFaint, lightFaint: lightFaint };
    return wmTiles;
  }
  // Bake the tile into a page canvas (PDF Original). Called from
  // reader.js after every render, so it survives turns, zoom and resize.
  window.savvyWatermarkCanvas = function (canvas) {
    try {
      if (!canvas || !canvas.getContext || !canvas.width) return;
      var tiles = ensureTiles();
      // PDF pages stay white even in the dark theme, so the dark tile
      // is always right here.
      var ctx = canvas.getContext('2d');
      var pat = ctx.createPattern(tiles.dark, 'repeat');
      if (!pat) return;
      ctx.save();
      ctx.globalAlpha = 0.08;
      ctx.fillStyle = pat;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.restore();
    } catch (e) {}
  };
  function ensureOverlays() {
    try {
      ensureTiles();
      var hosts = [];
      document.querySelectorAll('#flipStage').forEach(function (el) { hosts.push(el); });
      var vw = document.getElementById('epubViewerWrap');
      if (vw) hosts.push(vw);
      hosts.forEach(function (host) {
        if (host.querySelector(':scope > .wm-tiles')) return;
        var d = document.createElement('div');
        d.className = 'wm-tiles';
        d.setAttribute('aria-hidden', 'true');
        host.appendChild(d);
      });
      var sv = document.getElementById('smartView');
      if (sv) sv.classList.add('wm-bg');
    } catch (e) {}
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ensureOverlays);
  else ensureOverlays();
})();
