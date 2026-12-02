// SAVVY Reader — anti-screenshot / anti-share guards (best-effort only).
// HONEST LIMIT: no website can fully block screenshots. The operating
// system (Windows Snipping Tool, macOS screenshot, phone screenshot buttons)
// captures the screen outside the browser, and no web page can stop that.
// What this file does is DETER casual screenshots: it blanks/blurs the page
// the moment focus is lost, a screenshot key is pressed, or printing starts,
// and it stamps a strong per-reader watermark on every page so a leaked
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
      + '<p class="guard-small">Every page carries a watermark with your account name, so a shared screenshot can be traced.</p>'
      + '</div>';
    document.body.appendChild(guard);
  }
  var hideTimer = null;
  function showGuard() {
    guard.classList.add('on');
    if (hideTimer) { clearTimeout(hideTimer); hideTimer = null; }
  }
  function hideGuard(delayMs) {
    if (hideTimer) clearTimeout(hideTimer);
    hideTimer = setTimeout(function () { guard.classList.remove('on'); }, delayMs || 0);
  }
  // Expose for the reader so a page re-render can re-hide the guard.
  window.savvyShowGuard = showGuard;
  window.savvyHideGuard = hideGuard;

  // --- Blank the page when it loses focus / becomes hidden -----------------
  // Screenshot tools (Snipping Tool, Win+Shift+S, Cmd+Shift+4, phone
  // screenshot) usually take focus away from the page first — blank it then.
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) showGuard(); else hideGuard(400);
  });
  window.addEventListener('blur', function () { showGuard(); });
  window.addEventListener('focus', function () { hideGuard(400); });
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
      showGuard();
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
