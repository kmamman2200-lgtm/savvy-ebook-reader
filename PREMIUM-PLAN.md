# SAVVY Publications — Premium Ebook Reader: 15-Part Plan (FULL DETAIL)

## Final direction (user, 2026-12-02)
- **ALL formats must be supported — PDF, EPUB, ebook, whatever the user wants.** Not PDF-only, not EPUB-only.
- **ALL pro features must be included. Nothing basic.**
- The site is an **ebook reader** (Kindle/Amazon-level feel) that reads **every format**: PDF books, EPUB books, and any other ebook format the publisher adds later.
- **Flipbook must be possible** — a real page-flip animation like a physical book (page curl / flip effect), with a Flipbook / Single-page toggle, for **both PDF and EPUB**.
- Work **one part at a time, in order, no restart.** Part 1 is already DONE and live. Parts 2–15 follow one by one.

## Product definition
- Live site: https://kmamman2200-lgtm.github.io/savvy-ebook-reader/
- Repo: https://github.com/kmamman2200-lgtm/savvy-ebook-reader (public, GitHub Pages, free only)
- Local folder: `~/workspace/ebook-reader-site/`
- Free only — nothing bought, no paid service, no paid hosting, no paid DRM.
- No invented book titles, authors, testimonials, reviews, prices, or sales figures. Sample books stay as "Sample Book 1 / 2" placeholders until the publisher replaces them with real books.
- No fake payments, no fake checkout, no fake "payment successful" screen, no fake DRM claims.

## Honest limits (stay true in every part — write them on the site, do not hide them)
- No server: this is a free static site on GitHub Pages. There is no backend, no database, no real user accounts, no server-side DRM.
- Uploads are **local-browser only**: a PDF/EPUB the publisher or reader uploads is read in that browser and saved in that browser's IndexedDB on that device. It is not sent to any server. Another device/browser must upload the file again.
- No website can fully block screenshots or screen recording — the phone/computer operating system can always capture the screen. The site deters casual screenshots (blank on focus loss, screenshot-key blank, watermark on every page) and makes a leaked screenshot traceable. True blocking needs a native app (Android FLAG_SECURE / iOS screenshot detection).
- EPUB / PDF / ebook accounts, payments, reviews, and the publisher dashboard are **local-only** until a server exists. Every such page must say so in plain words.

## Global pro-feature checklist (every item below must exist by Part 15)
- [ ] Formats: PDF reader + EPUB reader + generic ebook reading (any format the publisher uploads; new formats added the same way, never PDF-only or EPUB-only branding)
- [ ] Flipbook mode: real page-flip / page-curl animation for PDF **and** EPUB, toggle "Flipbook / Single page", works with mouse click, tap, swipe, and ← → keys; can be turned off
- [ ] Upload: PDF upload + EPUB upload (one upload area, format auto-detected), cover image upload, title/author/description/price-in-BDT fields typed by the publisher only
- [ ] Offline / PWA: full service-worker caching, install-as-app, app icon + manifest, offline page, "you are offline — saved books still work" banner; saved PDF + EPUB books both readable offline on the same device/browser
- [ ] Anti-share / watermark: tiled watermark (reader name + email + date/time) baked onto every PDF canvas page and overlaid on every EPUB page; no download button; no file link; pages as canvas/rendered content, not a file; right-click save blocked; copy/cut blocked; print blocked (Ctrl/Cmd+P, beforeprint blank, print CSS hides content); focus-loss blank; screenshot-key blank (PrintScreen, Win+Shift+S, Cmd+Shift+3/4/5); screenshot-attempt counter (local only); honest "not unbreakable DRM" note on the site
- [ ] Reading: table of contents (PDF outline + EPUB navigation), page thumbnails strip (PDF) / chapter list (EPUB), bookmarks (per book, saved locally, list view), highlights + annotations (saved locally, colour choice, list view, delete), reading progress bar + % read + pages/chapters left, resume where you left off (per book), go-to-page box (PDF) / go-to-chapter + location (EPUB), search inside the book (PDF text search + EPUB full-text search, results list, jump to result)
- [ ] Themes & typography: light / night (dark) / sepia / paper modes for both readers; font size control (A− / A+); line-spacing control; font choice (serif / sans); margins control; full-screen reading mode
- [ ] Library: search books by title/author, filter by format (PDF / EPUB / All), filter saved vs sample, sort by title / newest / size / last read; empty-state messages; "Continue reading" row; "My books" (saved in this browser)
- [ ] Reader profile (local only): name, email, my books, bookmarks list, highlights list, reading history, reading stats (books finished, pages read — local only)
- [ ] Publisher dashboard (local only): add / edit / delete books, cover upload, title, author, description, price in BDT, format, publish/unpublish; clear "this device/browser only" note
- [ ] Ratings & reviews (local only): 1–5 star rating + short written review per book, stored in this browser, shown on the book detail page, average rating shown only from real local ratings (no invented reviews, no invented average)
- [ ] Payments info (no real integration): bKash / Nagad / SSLCommerz info pages, price in BDT, "Buy" button that plainly says payment is not live yet and what will happen later; no fake checkout
- [ ] Book detail pages: big cover, description, format badge (PDF/EPUB), file size, page/chapter count, price in BDT or "Free to read", Read now, Save for offline, bookmark/progress summary, ratings & reviews section
- [ ] SEO + speed + accessibility: meta description + Open Graph on every page, sitemap.xml + robots.txt for the real live URL, fonts with display=swap, deferred scripts, keyboard navigation, aria labels, focus-visible, colour contrast, reduced-motion respect, mobile layout check at 360px / 768px / 1280px
- [ ] Content pages: About, Contact (publisher email placeholder for the publisher to fill in), Privacy Policy, Terms of Use, FAQ — all honest about the free local-only setup

## Work order
**One part at a time, in order.** Each part is finished, pushed live to GitHub Pages, and verified (live URL returns 200) before the next part starts. Never skip ahead, never restart Part 1.

---

## Part 1 — Premium design system ✅ DONE (2026-12-02, live)
- **Goal:** the whole site looks and feels premium, not basic.
- **Pages/files touched:** `styles.css` (rewritten), `index.html`, `reader.html`, `epub.html` (heads + hero + header), `sw.js` (cache v2).
- **Exact features delivered:**
  - Fonts: Playfair Display (headings, display serif) + Inter (UI/body) via Google Fonts, with Georgia/system fallbacks so the site still works offline if fonts fail to load.
  - Colour palette (CSS variables, so later parts can theme the readers): deep ink `#17142b`, warm paper `#faf7f1`, gold accent `#c9a227`, deep purple `#5b21b6`, soft lavender `#ede9fe`; border `#e7e0d2`; danger/ok colours.
  - Spacing scale (4px base: 4/8/12/16/24/32/48/64), radius scale (8/12/16/24px), shadow scale (sm / md / lg / gold).
  - Buttons: pill-shaped, hover lift + shadow, gold primary variant, ghost variant, danger variant; focus-visible gold outline on every interactive element.
  - Book covers: 3D spine effect (dark gradient strip on the left edge), "SAVVY" mark on the cover, gradient covers, hover lift.
  - Hero: deep gradient (ink → purple), gold eyebrow badge ("Premium Reader — Free"), trust line ("Free • Offline reading • No account needed • Watermark protected"), gold + ghost action buttons.
  - Header: sticky, blurred dark ink, logo with "Premium Ebook Reader" tagline.
  - Motion: fade-up entrance animations (staggered on book cards), hover-lift transitions, `prefers-reduced-motion` respected (animations off).
  - Dark mode refined: dark ink background, soft lavender text, dark cards/inputs/notices.
  - Responsive: hero/cards/nav adapt at 600px and below.
- **Acceptance:** live home, reader, EPUB pages all return 200; `styles.css` served live contains the new design tokens; no JS IDs broken (upload/reader/watermark IDs unchanged).

## Part 2 — Home page redesign (premium, all formats)
- **Goal:** the home page sells the reader in 10 seconds and shows every format.
- **Pages/files:** `index.html` (major rewrite), `styles.css` (new sections).
- **Exact features:**
  - Hero (from Part 1) + format badges: "PDF • EPUB • Ebook — all formats" shown under the headline.
  - "How it works" — 3 steps: 1) Upload a PDF or EPUB (stays in your browser), 2) Read page by page or flipbook, 3) Pick up where you left off, offline.
  - Featured books row: the 2 sample books as large featured cards (placeholder text only, no invented titles/authors) + "More in the Library" link.
  - Categories row: All / PDF / EPUB / Free to read (filters that link to the Library in Part 3).
  - "Why premium" strip: offline, flipbook, watermark protection, no account needed — each with the honest one-line limit next to it.
  - "Reader reviews coming soon" section — heading + text only, NO invented testimonials, NO fake names, NO fake stars.
  - Upload section kept, with its honest local-only note; upload accepts **both `.pdf` and `.epub`** (format auto-detected, shown after choosing the file).
  - Protection section kept, with the honest "not unbreakable DRM" note.
  - Footer: links to About / Contact / Privacy / Terms / FAQ (pages built in Part 14; links may point to placeholder sections until then, never to fake pages).
- **Acceptance:** home shows PDF + EPUB + ebook wording everywhere (never "PDF reader" as the site's name); no invented content; all links work.

## Part 3 — Library + search / filter / sort
- **Goal:** readers can find any book fast.
- **Pages/files:** new `library.html` (or a Library section on home if simpler — decide in the part, keep one clear Library page), `app.js` extended, `styles.css`.
- **Exact features:**
  - Search box: searches title + author across saved books (IndexedDB) and sample books; live results as you type; "No books found for '…'" empty state.
  - Filters: format — All / PDF / EPUB; source — Saved in this browser / Sample books; price — Free / Paid (only real prices the publisher set).
  - Sort: Title A–Z, Newest saved, Largest file, Last read.
  - Each result card: cover, title, author (only if real), format badge (PDF/EPUB), size, price in BDT or "Free to read", progress % if started, "Read" + "Details" buttons.
  - "Continue reading" row at the top: books with saved progress, most recent first, with "Page X of Y" / "Chapter N" and a resume button.
  - Result count line ("Showing 3 of 3 books").
- **Acceptance:** search/filter/sort all work on real local data; empty states shown; no fake counts.

## Part 4 — Book detail pages
- **Goal:** one rich page per book, for every format.
- **Pages/files:** new `book.html` (reads `?book=<id>`), `app.js` / new `book.js`, `styles.css`.
- **Exact features:**
  - Big cover (uploaded cover image, or gradient placeholder if none), title, author (publisher-typed only), format badge (PDF / EPUB), file size, page count (PDF) / chapter count (EPUB), language, publisher (SAVVY Publications).
  - Description (publisher-typed only; sample books show the placeholder line).
  - Price: BDT amount if the publisher set one, otherwise "Free to read"; Buy button behaviour is defined in Part 11 (info only, no fake checkout).
  - Buttons: "Read now" (opens the right reader for the format), "Save for offline" (saves the file in IndexedDB; shows "Saved ✓" state), "Bookmark" quick action.
  - "Your progress" box: last page/chapter read, % read, bookmarks count, highlights count, "Resume" button — all from local storage; empty state "Not started yet".
  - Ratings & reviews section (built in Part 12; section shell + empty state here: "No reviews yet — be the first").
  - "More books" row: other books in the library (same format first).
- **Acceptance:** detail page works for a saved PDF and a saved EPUB; sample books show placeholder text only; no invented details.

## Part 5 — Premium PDF reader upgrade (with flipbook)
- **Goal:** the PDF reader feels like a real premium book, not a file viewer.
- **Pages/files:** `reader.html`, `reader.js`, `styles.css` (reader components).
- **Exact features — all of these, for PDF:**
  - **Flipbook mode (user requirement):** real page-flip / page-curl animation like a physical book — the page visibly curls and turns; toggle "📖 Flipbook / 📄 Single page"; flip by clicking/tapping the page corner or edge, by swiping, and by ← → keys; flip animation can be turned off (toggle back to Single page); in flipbook mode two pages can show side-by-side on wide screens; page numbers and progress stay correct while flipping.
  - Table of contents: PDF outline (bookmarks) in a slide-in side panel; click a chapter to jump; panel closes after jumping.
  - Page thumbnails strip: small page previews along the bottom/side; click a thumbnail to jump; current page highlighted.
  - Highlights & annotations: select text on a page → highlight (colour choice: yellow / green / pink / blue) → optional short note; highlights list panel (all highlights for this book, jump to each, delete each); all saved locally per book.
  - Bookmarks: bookmark button per page (already exists — keep + upgrade): bookmarks list panel, jump + delete, bookmark count shown.
  - Reading progress: top progress bar + "% read" + "Page X of Y" + "≈ N pages left"; progress saved per book and shown on the Library/Detail pages.
  - Themes: Light / Night (dark) / Sepia / Paper modes for the reader page area (canvas background + page area colours change; text rendering unchanged); theme remembered per reader.
  - Typography & view: zoom in/out (keep), fit-width / fit-page, full-screen reading mode, go-to-page box (type a page number + Go).
  - Search inside the book: search box, searches the PDF text, results list ("Page 12 — …matching line…"), click a result to jump to that page and highlight the match.
  - Keyboard shortcuts: ← → turn pages, F flipbook toggle, B bookmark, Esc closes panels/full-screen; shortcuts listed in a small "Shortcuts" help pop-up.
  - Existing protections stay: canvas-only pages, tiled watermark (name + email) on every page, no download, copy/print/right-click blocked, focus-loss + screenshot-key blanking (from Part 8's upgrade, already partly built).
- **Acceptance:** every feature above works on a real uploaded PDF; flipbook animation is visibly a page curl/flip, not just a fade; no feature is a dead button.

## Part 6 — EPUB reader (real implementation, with flipbook)
- **Goal:** EPUB reading is real, premium, and equal to PDF — the EPUB page is no longer "coming soon".
- **Pages/files:** `epub.html` (rewritten as the real EPUB reader), new `epub.js`, `styles.css` (EPUB reader components); uses the free ePub.js library from CDN (with a clear fallback message if the CDN fails to load).
- **Exact features — all of these, for EPUB:**
  - Upload an EPUB (from the home upload area or inside the EPUB reader); file read in the browser only, saved in IndexedDB, readable offline on the same device/browser.
  - Reflowable text rendering (ePub.js): chapters flow like a real ebook, not a PDF image.
  - **Flipbook mode for EPUB too:** same page-flip / page-curl animation and the same "Flipbook / Single page" toggle as PDF; flip by click/tap/swipe/keys.
  - Table of contents: EPUB navigation (chapters/sections) in a slide-in panel; click to jump.
  - Themes: Light / Night / Sepia / Paper; font size A− / A+; line-spacing control; font choice (serif / sans-serif); margins control — all remembered per reader.
  - Bookmarks, highlights + annotations (same as PDF: colour choice, note, list panel, jump, delete), saved locally per book.
  - Reading progress: progress bar + % read + chapter position ("Chapter 3 of 12"), resume where you left off.
  - Search inside the book: full-text search across the EPUB, results list with chapter + matching line, click to jump.
  - Go-to-chapter dropdown + location display.
  - Same protections as PDF: no download button, no file link, watermark overlay (reader name + email) on every EPUB page, copy/print/right-click blocked, focus-loss + screenshot-key blanking.
  - Honest note kept: EPUB upload is local-browser only; no server.
- **Acceptance:** a real EPUB file opens, renders chapters, flips pages, searches, bookmarks, and resumes; the "coming soon" text is gone; no fake EPUB content.

## Part 7 — Offline-first upgrade (PWA)
- **Goal:** the site works like an app, even with no internet.
- **Pages/files:** `sw.js` (full rewrite), new `manifest.json`, new app icon files (simple SVG/PNG icon generated locally, no stock photo), `index.html` (install prompt + offline banner), offline page.
- **Exact features:**
  - Service worker caches the full app shell (all HTML/CSS/JS, fonts fallback) — versioned cache, old caches deleted on update.
  - Web app manifest: name "SAVVY Publications — Ebook Reader", short name "SAVVY Reader", theme colour ink, background paper, display standalone, icons (192px + 512px).
  - "Install app" prompt/button (browser install prompt when available; instructions when not).
  - Offline banner: "You are offline — your saved books still work" shown when the network drops; banner hides when back online.
  - Offline page: if a page is not cached, a friendly offline page is shown (not a browser error).
  - Saved PDF books **and** saved EPUB books both open and read offline on the same device/browser (IndexedDB is not cleared by the service worker).
  - Update flow: when a new version is deployed, the reader is told "New version available — Refresh" (no silent breakage).
- **Acceptance:** with the network off, home + reader + a saved PDF + a saved EPUB all open; install prompt/icon present; offline banner works.

## Part 8 — Anti-share premium upgrade
- **Goal:** the strongest protection a free website can honestly offer, for both formats.
- **Pages/files:** `anti-screenshot.js` (upgrade), `reader.js`, `epub.js`, `styles.css` (guard overlay), `reader.html`, `epub.html` (honest note text).
- **Exact features (PDF + EPUB):**
  - Tiled watermark on every page: reader name + email + current date/time, repeated diagonally across the page; baked into the PDF canvas image; overlaid on EPUB pages; watermark text updates if the reader changes their name/email.
  - Focus-loss blank: page blanks (opaque guard overlay + warning) on `visibilitychange` → hidden, `window blur`, `pagehide`; returns ~400ms after focus returns.
  - Screenshot-key blank: PrintScreen, Win+Shift+S, Alt+PrintScreen, Cmd/Ctrl+Shift+3/4/5 — page blanks for 3 seconds, clipboard clear attempted, warning shown.
  - Screenshot-attempt counter (local only): counts blanking events, shows "Screenshot attempts blocked: N (this browser)" in the reader settings — a deterrent, not a server log.
  - Copy/cut blocked, right-click save blocked on the page area, drag blocked, text selection disabled on the page area (inputs still work).
  - Print blocked: Ctrl/Cmd+P, Ctrl/Cmd+S intercepted; `beforeprint` blanks the page; print CSS hides all content.
  - No download button anywhere; no file link anywhere; book files are never put in the public repo.
  - Honest note on the reader pages (kept, in plain words): this deters casual sharing and makes leaks traceable, it does **not** fully stop OS-level screenshots or screen recording; true blocking needs a native app.
- **Acceptance:** all deterrents trigger on the live site for both readers; the honest note is visible; no claim of "unbreakable DRM" anywhere.

## Part 9 — Upload + publisher dashboard (local)
- **Goal:** the publisher can manage books without code.
- **Pages/files:** new `dashboard.html`, new `dashboard.js`, `styles.css` (dashboard components), `app.js` (shared IndexedDB helpers).
- **Exact features:**
  - Add a book: upload PDF or EPUB (format auto-detected), cover image upload (JPG/PNG, preview shown, optional), title, author, description, price in BDT (number, 0 = Free), language, category; "Save book" stores everything in IndexedDB on this device/browser.
  - Book list: all books in this browser with cover thumbnail, title, format badge, price, "Edit / Delete / View" actions; delete asks for confirmation.
  - Edit a book: change any field, replace the cover, replace the file (same format) — without losing bookmarks/progress if the file is unchanged.
  - Publish / unpublish toggle: unpublished books are hidden from the Library but kept in the dashboard.
  - Dashboard stats (local only, real numbers): total books, PDF count, EPUB count, free vs paid count.
  - Clear note at the top: "Publisher dashboard — this device/browser only. Books added here are saved in this browser only until a server exists. To put a book on the live site for everyone, a server is needed later."
- **Acceptance:** a book added in the dashboard appears in the Library and Detail page; edit/delete work; no code editing needed; no invented books.

## Part 10 — Reader accounts (local only)
- **Goal:** the reader has a "My library" home, without a real server account.
- **Pages/files:** new `profile.html` (or "My Library" section), `profile.js`, `styles.css`.
- **Exact features:**
  - Reader profile: name + email (the same ones used for the watermark), saved in localStorage; edit anytime; "Your name appears as the watermark on every page" note.
  - My books: all saved books with cover, progress %, last-read date, "Resume" button.
  - Bookmarks list: every bookmark across all books, with book title + page/chapter, jump + delete.
  - Highlights list: every highlight + note across all books, jump + delete.
  - Reading history: list of books opened, with last-read date and pages read, most recent first; "Clear history" button (local only).
  - Reading stats (local only, real numbers): books started, books finished (100% read), total pages read, total highlights.
  - Clear note: "This is a local profile in this browser only — no password, no account on a server, nothing syncs to another device."
- **Acceptance:** profile shows real local data only; empty states when nothing is saved; nothing claims to be a server account.

## Part 11 — Payments placeholder (info only, no real integration)
- **Goal:** readers understand how buying will work later — without any fake checkout.
- **Pages/files:** new `payments.html` (+ bKash / Nagad / SSLCommerz info sections on it), `book.html` Buy button behaviour, `styles.css`.
- **Exact features:**
  - Price display: every paid book shows its BDT price (publisher-set only); free books show "Free to read".
  - Buy button: clicking it opens an honest info panel — "Payment is not live yet. When it is live, you will pay with bKash / Nagad / card via SSLCommerz, and the book will unlock in your library. No money is taken now." No fake payment form, no fake success screen.
  - Info sections: bKash (what it is, that it will be an option), Nagad (same), SSLCommerz (cards / mobile banking, same) — factual descriptions only, no account numbers, no QR codes, no fake merchant details.
  - "How buying will work" — 4 steps: 1) Choose a book, 2) Pay with bKash/Nagad/card, 3) Book unlocks in your library, 4) Read offline with watermark protection.
- **Acceptance:** no real payment code, no fake checkout, no money can be taken; every Buy flow ends in the honest "not live yet" message.

## Part 12 — Reviews & ratings (local only)
- **Goal:** real reader feedback, stored locally, never invented.
- **Pages/files:** `book.html` (reviews section), new `reviews.js`, `styles.css` (stars).
- **Exact features:**
  - Rate a book: 1–5 stars (tap a star), stored per book in this browser.
  - Write a review: short text (name shown is the reader's profile name), stored per book in this browser; edit/delete your own review.
  - Average rating shown only if at least one real local rating exists, as "★ 4.0 (2 ratings in this browser)"; with zero ratings, show "No ratings yet — be the first".
  - Reviews list on the book detail page, newest first, with star + text + date.
  - Clear note: "Reviews are saved in this browser only for now."
- **Acceptance:** rating + review save and display; zero invented reviews; averages are computed from real local data only.

## Part 13 — SEO + speed + accessibility
- **Goal:** the site is findable, fast, and usable by everyone.
- **Pages/files:** all HTML files, new `sitemap.xml`, new `robots.txt`, `styles.css`, scripts (defer where possible).
- **Exact features:**
  - Every page: unique `<title>`, meta description, Open Graph tags (title, description, type website, image = app icon), `theme-color`, canonical link to the real live URL.
  - `sitemap.xml` + `robots.txt` using the real live URL `https://kmamman2200-lgtm.github.io/savvy-ebook-reader/` (not a placeholder domain).
  - Speed: Google Fonts with `display=swap`, PDF.js/ePub.js from CDN with fallback message, scripts deferred where they do not block first paint, no render-blocking custom code, images (covers/icons) sized correctly.
  - Accessibility: keyboard navigation through header/nav/buttons/reader controls, aria-labels on icon-only buttons, focus-visible outlines, alt text on every image, colour contrast checked (text vs background), `prefers-reduced-motion` respected, reader controls usable without a mouse.
  - Mobile check: layout verified at 360px, 768px, 1280px widths; no horizontal overflow; toolbar wraps; book grid becomes 1 column on small phones.
- **Acceptance:** every page returns 200; sitemap/robots valid for the live URL; no console errors on load; mobile widths have no overflow.

## Part 14 — Admin / content pages
- **Goal:** the site looks like a real publication, with honest policies.
- **Pages/files:** new `about.html`, `contact.html`, `privacy.html`, `terms.html`, `faq.html`; header/footer links on every page.
- **Exact features:**
  - About: what SAVVY Publications is (publisher's own words — publisher to fill in; no invented history), what the reader does, the all-formats list (PDF / EPUB / ebook), the free local-only model in plain words.
  - Contact: publisher email placeholder clearly marked "Publisher — replace with your real email", plus a note that messages are not collected by the site (no form backend on a free static site; a mailto link only).
  - Privacy Policy: what is stored (books, bookmarks, highlights, name/email — all in the visitor's own browser only), what is NOT collected (no server, no tracking, no account data sent anywhere), cookies (none set by the site itself), CDN note (Google Fonts / PDF.js / ePub.js CDNs may log requests — stated plainly).
  - Terms of Use: books are for the reader's own reading; no sharing, no downloading, no redistribution; watermark means a shared copy can be traced; the site may change; no warranty beyond the free service.
  - FAQ: at least these questions, answered plainly — Which formats can I read? (PDF, EPUB, ebook) / Can I read offline? (yes, saved books, same device/browser) / Can I download a book? (no) / Can I take a screenshot? (the reader tries to block it, but the OS can still capture — honest answer) / Do I need an account? (no) / How do I add a book? (publisher dashboard, this browser only) / How will payment work? (not live yet — see Payments page).
- **Acceptance:** all 5 pages exist, are linked from header/footer, contain no invented facts, and state the local-only model honestly.

## Part 15 — Final polish + live deploy check
- **Goal:** everything from Parts 1–14, verified end-to-end, nothing basic left.
- **Pages/files:** every file in the repo.
- **Exact checks (all must pass):**
  - Every page opens on mobile (360px) and desktop (1280px): no overflow, no broken layout, no unreadable text.
  - Every link checked: no broken internal links, no dead buttons, no placeholder `example.com` or `hello@example.com` left anywhere.
  - Every pro feature re-tested live: PDF reader + EPUB reader, flipbook on both, upload both formats, offline reading both formats, watermark on both, TOC, thumbnails, highlights, bookmarks, progress, in-book search, themes, font size/line spacing, library search/filter/sort, dashboard add/edit/delete, profile, ratings, payments info, SEO files.
  - No invented books/authors/testimonials/reviews/prices anywhere; no fake payment; no fake DRM claim.
  - Live check: home, reader, EPUB reader, library, book detail, dashboard, profile, payments, about, contact, privacy, terms, FAQ, sitemap.xml, robots.txt — every URL returns 200.
  - README updated with the final feature list, the live URL, and the honest limits.
- **Acceptance:** the checklist above is fully green on the live site; the user is shown the finished premium site.

## Status log
- Part 1: ✅ DONE (2026-12-02) — premium design system live: Playfair Display + Inter fonts, ink/paper/gold palette, spacing/shadow scale, 3D book-cover spines, gradient hero with eyebrow badge, fade-up + hover-lift animations, focus-visible, reduced-motion support, refined dark mode, sticky header, service-worker cache v2. Live verified: home / reader / EPUB / styles.css all return 200.
- Flipbook: added to the plan (2026-12-02) — real page-flip / page-curl animation for PDF **and** EPUB, with Flipbook / Single-page toggle. Implemented in Part 5 (PDF) and Part 6 (EPUB).
- Direction corrections (2026-12-02): first "ebook reader, not PDF reader" → final "ALL formats — PDF, EPUB, ebook, whatever the user wants". The plan above is the final direction: all formats, all pro features, nothing basic.
- Parts 2–15: not started yet — one by one, in order, after Part 1.
