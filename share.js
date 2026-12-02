// SAVVY Reader — sharing (v2, agent 9).
// Web Share API where the device supports it, clipboard copy as the
// graceful fallback, and a plain toast message when neither works.
// Shares LINKS only — never book text. "Share my latest note" shares
// the reader's OWN note (their own words) with the reader link, never
// a passage from the book. No fake counts, no fake readers anywhere.
// Buttons opt in with data-share="site|reader|book" or
// data-share-moment (latest own note). Works with plain script tags —
// no build step, no dependencies.
(function (global) {
  'use strict';

  var SITE_URL = 'https://kmamman2200-lgtm.github.io/savvy-ebook-reader/';
  var READER_TITLE = 'SAVVY Publications — Premium Ebook Reader';
  var READER_TEXT = 'Read PDF, EPUB and ebook books free, offline, in the SAVVY reader — page by page, or as a flipbook. No account needed.';

  function toast(msg) {
    var el = document.getElementById('savvyShareToast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'savvyShareToast';
      el.className = 'share-toast';
      el.setAttribute('role', 'status');
      el.setAttribute('aria-live', 'polite');
      document.body.appendChild(el);
    }
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(el._t);
    el._t = setTimeout(function () { el.classList.remove('show'); }, 4000);
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).then(function () {
        toast('Link copied — paste it anywhere to share.');
      }, function () { return copyFallback(text); });
    }
    return copyFallback(text);
  }

  function copyFallback(text) {
    try {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      toast('Link copied — paste it anywhere to share.');
    } catch (e) {
      toast('Copy did not work in this browser — long-press the address bar to copy the link.');
    }
    return Promise.resolve();
  }

  function doShare(data) {
    if (navigator.share) {
      return navigator.share(data).catch(function (e) {
        if (e && e.name === 'AbortError') return; // share sheet closed
        return copyText(data.text + '\n' + data.url);
      });
    }
    return copyText(data.text + '\n' + data.url);
  }

  // Current book, when a reader page has one loaded. The reader scripts
  // keep the name/id as top-level vars (window properties). A book the
  // reader has not named yet is the placeholder "Sample book" — never
  // shared as if it were a real title.
  function currentBook() {
    var name = global.currentBookName;
    if (!name || name === 'Sample book') return null;
    return { name: name, id: global.currentBookId || '' };
  }

  function shareKind(kind) {
    var book = currentBook();
    if (kind === 'book' && book) {
      return {
        title: book.name + ' — SAVVY Publications',
        text: 'I’m reading “' + book.name + '” in the SAVVY ebook reader.',
        url: SITE_URL
      };
    }
    return { title: READER_TITLE, text: READER_TEXT, url: SITE_URL };
  }

  function shareMoment() {
    var S = global.SavvyReader;
    var book = currentBook();
    if (!S || !book) {
      toast('Open a book and write a note first — then you can share it.');
      return;
    }
    var notes = S.loadList(book.id, 'notes') || [];
    var last = null;
    for (var i = notes.length - 1; i >= 0; i--) {
      var t = (notes[i] && (notes[i].text || notes[i].note || '')) + '';
      if (t.trim()) { last = t.trim(); break; }
    }
    if (!last) {
      toast('No note yet — write a short note for this page first.');
      return;
    }
    doShare({
      title: 'My reading note — SAVVY Publications',
      text: 'My note while reading “' + book.name + '”: “' + last + '”',
      url: SITE_URL
    });
  }

  document.addEventListener('click', function (e) {
    var momentBtn = e.target.closest('[data-share-moment]');
    if (momentBtn) { shareMoment(); return; }
    var btn = e.target.closest('[data-share]');
    if (!btn) return;
    doShare(shareKind(btn.getAttribute('data-share')));
  });

  global.SavvyShare = { share: doShare, shareMoment: shareMoment, toast: toast };
})(window);
