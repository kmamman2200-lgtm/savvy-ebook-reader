# Reader Deep Audit — Demo Site Summary (2026-12-02, audit only)

Full audit: `~/workspace/savvy-publications/docs/READER-DEEP-AUDIT.md` (14 sections).
**No code was modified and nothing was deployed in this pass.**

## Demo reader verdicts
- **PDF Smart — Partially implemented:** genuinely reflowable real text (PDF.js `getTextContent()`), lazy scroll. Highlights stored but never rendered; selection is blocked by `anti-screenshot.js`, so Highlight is unusable (Critical).
- **PDF Original Page — Fully implemented (core):** PDF.js canvas, fit/zoom, thumbnails. No render cancellation — rapid navigation can land a stale page.
- **PDF Flipbook — Partially implemented:** real CSS-3D leaf over real page images, but page 1 sits on the left and an odd page count duplicates the last page on the final spread.
- **EPUB Smart — Partially implemented:** genuinely reflowable ePub.js rendition; margins slider and zoom controls are dead outside Smart mode.
- **EPUB Original Page — Partially implemented:** same rendition as Smart with spread on — not a distinct original-page renderer.
- **EPUB Flipbook — Not implemented as a flipbook:** the turning leaf is empty (never populated); the mode is a delayed `next()/prev()` with a blank overlay.

## Critical demo issues
1. **Home upload flow broken end-to-end** (`app.js`): `saveBook()` discards the generated book id; redirect carries no `?book=` param, so the reader shows "No book loaded yet" and progress splits across two ID namespaces.
2. **PDF Highlight unusable** — `selectstart` is blocked everywhere, so no text can be selected in Smart view.
3. **Live `styles.css` is stale** — deployed CSS fails WCAG AA contrast (`#777B75`, 3.92:1), lacks `:focus-visible` and 44px tap targets; the fixes exist only locally.
4. **Offline claim doesn't hold** — the service worker caches only shell files; PDF.js/ePub.js/JSZip/fonts are not cached, so offline reading fails on a fresh/cleared browser.
5. **UI overstates protection** — visible text says "Screenshots are disabled", while the fine print correctly says no website can fully block OS screenshots. Watermark stamps the reader's plaintext name/email (entered at upload, no warning) on every page; Smart view has no watermark at all.

## Phased plan (after audit)
- **Phase A (Critical):** fix upload flow, highlight/selection conflict, deploy fixed stylesheet, populate EPUB flipbook leaf (or relabel honestly), fix offline claim.
- **Phase B (High):** fix flipbook geometry, unify book IDs, add render cancellation, run the Bangla test corpus in all three modes.
- **Phase C (Medium):** dead EPUB controls, highlight rendering/deletion, search precision, accessibility pass, SRI hashes.
- **Phase D (Verification):** large-book + slow-network + real-device tests before any production claim.
