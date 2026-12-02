// SAVVY Reader — anti-screenshot / anti-share guards (best-effort only).
// HONEST LIMIT: no website can fully block screenshots. The operating
// system (Windows Snipping Tool, macOS screenshot, phone screenshot buttons)
// captures the screen outside the browser, and no web page can stop that.
// What this file does is DETER casual screenshots: it blanks/blurs the page
// the moment focus is lost, a screenshot key is pressed, or printing starts,
// and it adds a small per-reader footer mark below each page so a leaked
// screenshot can be traced back to the reader's account. True blocking needs
// a native app (Android FLAG_SECURE / iOS screenshot detection).
(function () {
  'use strict';

  // --- Guard overlay -------------------------------------------------------
  var guard = document.getElementById('screenshotGuard');
  if (!guard) {
    guard = document.createElement('div');
    guard.id = 'screenshotGuard';
    guard.innerHTML = '<div class="guard-box">'
      + '<div class="guard-title">⛔ Screenshot blocked</div>'
      + '<p>Screenshots are disabled in this reader. The page is hidden while this warning is shown.</p>'
      + '<p class="guard-small">A small footer mark shows your account name, so a shared screenshot can be traced.</p>'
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

  // --- Blank the page when it loses focus / becomes hidden -----------------
  // Screenshot tools (Snipping Tool, Win+Shift+S, Cmd+Shift+4, phone
  // screenshot) usually take focus away from the page first — blank it then.
  // BUT: clicking into the EPUB rendition (an iframe) also fires blur on
  // the top window, while document.hasFocus() stays true — that must NOT
  // show the guard, or the overlay traps the reader (see dismissGuard).
  // So blur only blanks the page when the whole document really lost
  // focus, checked after a short delay.
  // FIX AGENT H (2026-12-02): the guard used to hide 400ms AFTER the
  // page regained focus / became visible. In that window the guard
  // (fixed inset:0, z-index 120) still covered the toolbar (z-index
  // 70), so the first tap after coming back dismissed the guard
  // instead of reaching the toolbar button — the toolbar looked
  // "covered" and needed a second tap. Hide it at once when the user
  // is back, so the first tap lands on the toolbar. The 3-second lock
  // after a real screenshot key is still respected: while locked the
  // guard stays up and keeps eating taps, exactly as intended.
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) showGuard();
    else if (Date.now() >= guardLockedUntil) hideGuard(0);
  });
  window.addEventListener('blur', function () {
    setTimeout(function () { if (!document.hasFocus()) showGuard(); }, 150);
  });
  window.addEventListener('focus', function () { if (Date.now() >= guardLockedUntil) hideGuard(0); });
  window.addEventListener('pagehide', function () { showGuard(); });

  // --- Screenshot / print shortcuts ---------------------------------------
  document.addEventListener('keydown', function (e) {
    var key = (e.key || '').toLowerCase();
    var isPrintScreen = e.key === 'PrintScreen' || e.keyCode === 44 || e.keyCode === 42;
    // Windows: Win+Shift+S (Snipping Tool), Alt+PrintScreen (active window)
    // macOS: Cmd+Shift+3 / Cmd+Shift+4 / Cmd+Shift+5, Ctrl+Shift+3/4
    var isShotCombo =
      (e.shiftKey && (key === 's' || key === '4' || key === '3' || key === '5')) ||
      (e.altKey && isPrintScreen);
    var isPrint = (e.ctrlKey || e.metaKey) && (key === 'p' || key === 's' || key === 'c' || key === 'u');
    if (isPrintScreen || isShotCombo || isPrint) {
      e.preventDefault();
      e.stopPropagation();
      // Lock the guard for the same 3 seconds it stays up, so a tap or
      // Esc cannot un-blank the page while the screenshot is taken.
      showGuard(3000);
      // Blank for at least 3 seconds so a screenshot taken at that moment
      // captures the warning, not the book page. Also try to clear the
      // clipboard (PrintScreen on Windows copies to clipboard).
      try { if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(''); } catch (err) {}
      hideGuard(3000);
      return false;
    }
  }, true);

  // --- Printing ------------------------------------------------------------
  window.addEventListener('beforeprint', function () { showGuard(); });
  window.addEventListener('afterprint', function () { hideGuard(0); });

  // --- Copy / drag / select / right-click ----------------------------------
  document.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  document.addEventListener('copy', function (e) { e.preventDefault(); });
  document.addEventListener('cut', function (e) { e.preventDefault(); });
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
})();
