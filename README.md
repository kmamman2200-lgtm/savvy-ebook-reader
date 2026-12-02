# SAVVY Publications — Free Ebook Reader

Free static ebook PDF reader, hosted free on GitHub Pages. No server, no payment, no account.

Live site: https://kmamman2200-lgtm.github.io/savvy-ebook-reader/

## Design v2 — professional + human + live (2026-12-02)
- Palette: ice blue + deep pine + warm stone/ivory, sparing warm amber accent. Generous whitespace, strict grid, one focal point per screen. All text AA 4.5:1, on solid or heavily-shielded surfaces — never on busy photo areas.
- Nature imagery in `images/nature-v2/`: original illustrations generated for SAVVY Publications — `snow-peak-hiker-hero.jpg` (snowy peak at dawn, lone hiker silhouette), `green-hill-valley-reader.jpg` (reader in a misty green valley), `mountain-lake-dawn.jpg` (still mountain lake at dawn), `glacier-ice-detail.jpg` (blue glacier crevasses), `warm-reading-nature.jpg` (person reading under a tree by a lake at golden hour). Swap the `--img-*` URLs in `styles.css` to change every photo on the site.
- Live feel: gentle hero drift + floating mist (transform/opacity only), soft fade-in — all off under `prefers-reduced-motion`.
- **Bangla font — Kalpurush, self-hosted (2026-12-02):** Bangla text renders in Kalpurush first, Noto Serif/Sans Bengali (Google Fonts) as fallback. The font file is `fonts/kalpurush.ttf` (free/open font by Tanbin Islam Siyam — thank you), uploaded by the publisher and served from this site, so Bangla conjuncts (jukto akkhor) shape correctly even offline. Why self-hosted: an EPUB renders inside an ePub.js iframe, and the parent page's Google Fonts link never reaches inside that iframe — the font has to be injected into each chapter document (`epub.js`: `ensureKalpurushFont`), which only works with a same-origin file. The service worker caches the font with the app shell. If an EPUB embeds its own font, the book's font is kept (the Noto aliases are skipped for that book).
- **Button system (one system, everywhere):** Primary (filled deep pine), Secondary (outline), Ghost (text), Danger — sizes sm 36px / md 44px / lg 52px, fixed height/padding/font/radius. One primary per screen/section; hover lift+darken, amber focus-visible ring, active press, disabled muted. Book-card CTAs are Secondary (equal choices, no competing filled buttons); hero primary is ivory-filled on the dark panel; toolbar actions are Secondary sm with a single Primary sm ("Bookmark this page/place"). JS-generated list/TOC/delete buttons are styled through `.result-list button` / `.toc-item` CSS, not browser defaults.

## What works
- Home page with SAVVY branding, library grid (Sample Book 1 / Sample Book 2 placeholders — replace with real books).
- Upload a PDF in your browser: the file is read locally (FileReader) and saved in the browser's IndexedDB. **Nothing is uploaded to any server.**
- PDF reader (PDF.js from CDN): page-by-page canvas rendering, next/prev, zoom, page number, dark/light mode, bookmark/resume (last page saved in localStorage).
- Offline: service worker caches the app shell. Books saved in IndexedDB can be read offline on the same device/browser.
- EPUB reader (`epub.html`, `epub.js`): real EPUB reading with ePub.js — see Phase 06 below.
- PDF reader (`reader.html`, `reader.js`) and EPUB reader share `reader-shared.js` (prefs, progress, bookmarks, highlights, notes — all local only).

## Phase 06 — Advanced Hybrid Ebook Reader (2026-12-02)
Three reading modes, in both readers, switchable from the toolbar (mode is remembered per reader):
1. **Smart Reading** (reflowable, Kindle-like): PDF text is extracted with PDF.js and shown as real flowing text; EPUB is rendered reflowably with ePub.js. Font size, line height, margins, paragraph spacing, serif/sans font, Light / Paper / Sepia / Night themes, progress, chapter/TOC nav, in-book search, bookmarks, highlights, notes, and position restore. Bangla stays as Unicode text in this mode — it is never converted into images.
2. **Original Page Mode**: PDF pages rendered on canvas at true proportions (fit-to-width / fit-to-height, zoom, fullscreen, lazy page thumbnails, go-to-page). EPUB keeps the publisher's own layout in a paginated spread view.
3. **Realistic Flipbook**: page-turn animation with a 3D turning leaf, shadows and a centre spine; works for PDF and EPUB; turn by tapping a page edge, swiping, or ← → keys; two-page spread on wide screens, single page on phones. Respects `prefers-reduced-motion` (turn becomes an instant swap). Optional page-turn sound is **off by default** and is a tiny WebAudio noise — no audio file.
- Toolbar (premium, minimal, auto-hides after 4 s idle while reading; reappears on mouse move / touch / key): book title, back to library, mode selector, Contents, Search, font settings, theme, bookmark, notes, progress bar + % + pages left, fullscreen.
- Progress, bookmarks, highlights and notes are saved per book in localStorage/IndexedDB on this device only and restore on reopen. Chapters/pages are loaded lazily (PDF text per page, thumbnails on scroll into view, flipbook keeps only nearby page snapshots) so long books do not load everything at once.
- Shortcuts: ← → turn pages, F flipbook toggle, B bookmark, Esc close panels / exit fullscreen.

### Content engines (why these)
- **PDF: PDF.js** (CDN, cdnjs 3.11.174) — already used by this site; renders pages to canvas and extracts text for Smart Reading.
- **EPUB: ePub.js 0.3.93** (CDN, jsdelivr) **+ JSZip 3.10.1** (cdnjs) — the standard free client-side EPUB library; renders reflowable chapters, gives the table of contents, CFI locations for resume/bookmarks/highlights, and full-text search across spine items. If the CDN fails to load, the EPUB page says so plainly instead of faking a book.

## Honest protection limits
Best-effort only on a free static site: no download button, canvas pages (not a file link), right-click save blocked, copy/print disabled in the viewer, name/email watermark on each page. This deters casual sharing. **It does not stop screenshots or screen recording.** Real DRM needs a paid server — not included here.
- Right-click / text-selection disabling is **UI friction only, not security** — it is stated as such on the reader pages.
- **No website can fully block OS screenshots** (Windows Snipping Tool, macOS screenshot, phone screenshot buttons capture outside the browser). This site blanks the page on focus loss / screenshot keys and watermarks every page so a leak is traceable; true blocking needs a native app (Android FLAG_SECURE / iOS screenshot detection).
- Flipbook page-turn sound is off by default; the EPUB flipbook leaf is a plain turning page (no rendered page image on the leaf itself — the new page appears underneath when the turn finishes), and EPUB "Original Page" mode preserves the EPUB's own layout rather than a fixed PDF-style page image.
- Tested 2026-12-02: `node --check` passes for all JS files; shared-core logic (prefs/bookmarks/progress) passes a Node stub test; all pages return 200 locally and live. No headless browser was available in this environment, so the three modes were **not** click-tested in a real browser with a real PDF/EPUB — that live interaction test still needs a browser check.

## For the publisher — how to add a real book
1. Open the live site, go to Upload, type your name/email for the watermark, choose the book PDF, and click "Save book in this browser & Open Reader".
2. That saves the book only in *your* browser on *that* device. Each reader must upload the PDF on their own device for now — there is no central book store on this free static site.
3. To replace the sample cards on the home page, edit `index.html` (the two "Sample Book" cards) with the real book title and a link, and ask Muse to deploy the change.
4. Do not put a real book PDF file in this public repo — anyone could download it. Keep book files off the public site.
