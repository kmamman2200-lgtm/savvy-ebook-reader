# SAVVY Publications — Premium Ebook Reader: 15-Part Plan

Goal: take the free GitHub Pages ebook reader from "basic" to **fully premium, Amazon/Kindle-level feel** — free only, no paid service, no invented books, no fake payments, no fake DRM claims.

- Live site: https://kmamman2200-lgtm.github.io/savvy-ebook-reader/
- Repo: https://github.com/kmamman2200-lgtm/savvy-ebook-reader (public, GitHub Pages)
- Local folder: `~/workspace/ebook-reader-site/`
- Honest limits (stay true in every part): no server, no real DRM, no OS-level screenshot block on the web, uploads are local-browser only (IndexedDB), EPUB/payment/accounts are local-only until a server exists.

Work order: **one part at a time, in order.** Each part is finished, pushed live, and verified (live URL returns 200) before the next part starts.

## Part 1 — Premium design system ✅ (DOING NOW)
Fonts (Playfair Display for headings + Inter for UI, system fallbacks so it works offline), premium colour palette (deep ink, warm paper, gold accent), spacing/radius/shadow scale, refined buttons/cards/book covers (3D spine effect), hero with gradient + pattern, fade-up + hover-lift animations, focus-visible states, `prefers-reduced-motion` respect, refined dark mode. Applied to `styles.css`, `index.html`, `reader.html`, `epub.html`. Service-worker cache bumped (v2) so the new design reaches readers.

## Part 2 — Home page redesign
New hero (headline, eyebrow badge, trust stats — only true ones: "Free • Offline • No account"), featured-books row, categories row, "How it works" 3 steps, "Protection" section, "Reader reviews coming soon" placeholder (NO invented testimonials). Keep the upload section and its honest local-only note.

## Part 3 — Library + search / filter / sort
Search box, filter by format (PDF / EPUB) and by saved vs sample, sort by title / newest / size. Works on the local saved-books list and the sample cards. Empty-state message when nothing matches.

## Part 4 — Book detail pages
One detail page per book (query `?book=`): big cover, description, format, size, price (only if the publisher sets one — otherwise "Free to read"), "Read now" + "Save for offline" buttons, bookmark/progress summary. Sample books keep placeholder text only.

## Part 5 — Premium PDF reader upgrade
Table of contents (PDF outline), page thumbnails strip, highlights/annotations saved locally, reading progress bar + % read, night / sepia / paper reading modes, go-to-page box, keyboard shortcuts (← → to turn pages).
**Flipbook mode (user requirement, 2026-12-02):** a real page-flip animation like a physical book — page curl / flip effect when turning pages, with a "Flipbook / Single page" toggle. Implemented in this part, in the premium PDF reader.

## Part 6 — EPUB reader (real implementation)
Real EPUB reading with ePub.js (free CDN): upload an EPUB, open it in the reader, TOC, themes (light / sepia / dark), font size control, progress, resume. Same watermark + no-download approach as PDF. The "coming soon" page is replaced by the real reader.

## Part 7 — Offline-first upgrade (PWA)
Full service-worker caching, install-as-app prompt, app icon + manifest, offline page, "You are offline — your saved books still work" banner. Books in IndexedDB keep working offline.

## Part 8 — Anti-share premium upgrade
Keep everything already built (tiled watermark, focus-loss blank, screenshot-key blank, print/copy block) and upgrade it: watermark with reader name + date/time on every page, blur-on-blur for the whole reader, screenshot-attempt counter (local only), stronger print CSS. Keep the honest note: no website can fully block OS screenshots.

## Part 9 — Upload + publisher dashboard (local)
Publisher dashboard page (local only): add / edit / delete books, cover image upload, title, author (only real ones the publisher types), description, price in BDT, format. Saved in the browser's IndexedDB. Clear note: this dashboard is on this device/browser only until a server exists.

## Part 10 — Reader accounts (local only)
Local reader profile: name, email, "My books", bookmarks list, reading history, continue-reading row. Stored in the browser only. Clear note: NOT a real server account — no password, no sync between devices.

## Part 11 — Payments placeholder
Info pages for bKash / Nagad / SSLCommerz (how payment will work later), price display in BDT, "Buy" button that explains payment is not live yet. NO real payment integration, NO fake checkout, NO fake "payment successful" screen.

## Part 12 — Reviews & ratings (local only)
Star rating + short review per book, stored in the browser only, shown on the book detail page. Clear note: reviews are local to this browser for now. No invented reviews.

## Part 13 — SEO + speed + accessibility
Meta descriptions, Open Graph tags, sitemap.xml + robots.txt for the real live URL, fast load (fonts with display=swap, deferred scripts), keyboard navigation, aria labels, colour contrast check, mobile layout check.

## Part 14 — Admin / content pages
About, Contact (publisher email placeholder — publisher to fill in), Privacy Policy, Terms of Use, FAQ. All honest about the free local-only setup: what data is stored (browser only), what is not collected.

## Part 15 — Final polish + live deploy check
Full pass: every page checked on mobile + desktop widths, every link checked, no broken images, no placeholder domain/email left, all 15 parts re-verified live, final live check (home, reader, EPUB, sitemap all return 200), README updated.

## Status log
- Part 1: DONE (2026-12-02) — premium design system live: Playfair Display + Inter fonts, ink/paper/gold palette, spacing/shadow scale, 3D book-cover spines, gradient hero with eyebrow badge, fade-up + hover-lift animations, focus-visible, reduced-motion support, refined dark mode, sticky header, service-worker cache v2.
- Part 5 note: flipbook mode (real page-flip / page-curl animation, with Flipbook / Single-page toggle) added to the plan — to be implemented in Part 5.
- Parts 2–15: not started yet — one by one after Part 1 is live.
