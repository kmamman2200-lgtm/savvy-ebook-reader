// SAVVY Publications — 3D library layer (2026-12-02, child 3).
// CSS 3D only — no WebGL, no heavy libraries. All motion is
// transform/opacity only, and EVERYTHING here is skipped under
// prefers-reduced-motion (the site then works exactly as before).
// No fake data: the only books shown are the site's real sample
// files (3-page PDF, 2-chapter EPUB) plus the reader's own saved
// books; the empty slot on the shelf is honestly labelled as a
// space for the reader's own upload — never a fake book.
// This file never touches reader modes: Smart / Original /
// Flipbook keep working exactly as before. It only plays a brief,
// pointer-transparent "cover opens" moment when a book actually
// starts loading on reader.html / epub.html.
(function () {
  'use strict';
  var reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduced) return;

  // ---- Shelf reveal: shelves fade/slide in once, on scroll. ----
  // Transform + opacity only; IntersectionObserver fires once per
  // shelf, so scrolling back up never re-animates anything.
  var shelves = document.querySelectorAll('.library-wall, .featured-grid.shelf-3d, #saved-library');
  shelves.forEach(function (el) { el.classList.add('shelf-reveal'); });
  if ('IntersectionObserver' in window) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) { entry.target.classList.add('in-view'); io.unobserve(entry.target); }
      });
    }, { threshold: 0.12 });
    shelves.forEach(function (el) { io.observe(el); });
  } else {
    shelves.forEach(function (el) { el.classList.add('in-view'); });
  }

  // ---- Book-open moment (reader.html / epub.html only). ----
  // The overlay div lives in the reader pages' HTML (#bookOpen).
  // It is pointer-events:none and aria-hidden, so it can never
  // block reading, focus or clicks; it removes itself after the
  // animation. Shown when a book starts loading: on page load
  // with ?book= (sample / saved book opened from home) or when
  // the reader picks a file below the toolbar.
  var overlay = document.getElementById('bookOpen');
  if (!overlay) return;
  var titleEl = document.getElementById('bookOpenTitle');
  var formatEl = document.getElementById('bookOpenFormat');
  var coverEl = document.getElementById('bookOpenCover');
  var timer = null, timer2 = null;

  function bookLabel() {
    var t = document.getElementById('bookTitle');
    var raw = t ? t.textContent.trim() : '';
    if (!raw || raw.indexOf('No book loaded') === 0 || raw.indexOf('No EPUB loaded') === 0) return null;
    return raw;
  }
  function showBookOpen(format) {
    var label = bookLabel();
    if (titleEl) titleEl.textContent = label || 'SAVVY Publications';
    if (formatEl) formatEl.textContent = format || '';
    overlay.hidden = false;
    overlay.classList.remove('leaving');
    // Restart the cover animation each time (reflow forces it).
    if (coverEl) { coverEl.classList.remove('opening'); void coverEl.offsetWidth; coverEl.classList.add('opening'); }
    overlay.classList.add('show');
    clearTimeout(timer); clearTimeout(timer2);
    timer = setTimeout(function () { overlay.classList.add('leaving'); }, 950);
    timer2 = setTimeout(function () {
      overlay.classList.remove('show', 'leaving');
      overlay.hidden = true;
    }, 1300);
  }

  var params = new URLSearchParams(location.search);
  var isPdfReader = /reader\.html/.test(location.pathname);
  if (params.get('book')) {
    // Give the reader a beat to paint the toolbar first.
    setTimeout(function () { showBookOpen(isPdfReader ? 'PDF' : 'EPUB'); }, 200);
  }
  // Exposed for the empty-state "Open the free sample" buttons, so the
  // cover-opens moment plays on Moment 1 too — not only on ?book= loads
  // and file-picker changes.
  window.SavvyBookOpen = showBookOpen;
  ['pdfFile2', 'epubFile2'].forEach(function (id) {
    var input = document.getElementById(id);
    if (input) input.addEventListener('change', function () {
      if (input.files && input.files.length) {
        setTimeout(function () { showBookOpen(id === 'epubFile2' ? 'EPUB' : 'PDF'); }, 120);
      }
    });
  });
})();
