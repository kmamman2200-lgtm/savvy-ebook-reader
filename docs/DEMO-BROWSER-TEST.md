# SAVVY Ebook Reader — Demo Browser Test Script

**Purpose:** browser-test the four Phase A reader fixes on the live demo site, using
small real sample files made for this test only. Nothing here is a real book.

- **Live site:** https://kmamman2200-lgtm.github.io/savvy-ebook-reader/
- **Test files** (in `../test-books/`):
  - `sample-test-3page.pdf` — 3-page "Vocab Savvy" sample excerpt (the same
    file as the live `vocab-savvy-sample.pdf`). Page 1 cover, page 2 "One quiet
    hour" (English + Bangla), page 3 "A few words to keep". Page 2 is
    numbered, so flipbook spreads are easy to tell apart.
  - `sample-test-2chapter.epub` — 3-chapter sample EPUB, "A Quiet Morning to Begin"
    (English + Bangla; chapter 2 is Bangla, chapter 3 is "Five Words to Keep").
    Labelled "SAVVY Publications · Sample excerpt" on the cover only.
- **Fixes under test:** C1 home upload → open, C2 Smart-view highlight,
  C4 EPUB flipbook leaf, H1 PDF flipbook spread geometry.

## Before you start (setup — do this once)

1. Use a **desktop browser** (Chrome recommended), window wide (at least 1280 px).
   Flipbook spreads show two pages side by side and need a wide window; on a
   narrow/mobile-width window a spread may collapse to one page, which is not a
   failure of H1/C4 — retest wide before calling it a fail.
2. Download/copy the two files in `test-books/` onto the test machine first.
3. Open the live site above. Scroll to **"Upload a PDF or EPUB book (from your
   device)"**. Click **"Clear saved books from this browser"** (red button under
   "Your saved books") so the test starts clean, and confirm if asked.
4. **Do NOT use screenshots / PrintScreen to check results.** The reader blanks
   the page when you press PrintScreen or switch away from the tab (anti-screenshot
   deterrent). Watch the page live with your own eyes, and use the browser's
   Inspect/DevTools (F12 → Elements) only where a step says to.
5. Leave the **"Your name (for the watermark)"** and email boxes blank unless you
   want a watermark name on the test pages — they are optional.
6. Record each step as **PASS / FAIL** with what you actually saw, in the
   checklist at the bottom.

## Test 1 — C1: Home upload opens the book (PDF)

**What it checks:** uploading from the home page saves the book in the browser
(IndexedDB, local only) and redirects to the reader with `?book=<id>` in the URL.

1. On the home page (`index.html`), under "Upload a PDF or EPUB book", click
   **Choose File** (the file box, `#pdfFile`) and pick `sample-test-3page.pdf`.
2. Click **"Save book in this browser & Open Reader"** (`#uploadBtn`).
3. Watch the status line under the button (`#uploadStatus`).

**Expected result:**
- Status first shows "Saving in your browser…", then "Saved in this browser.
  Opening PDF reader…".
- Within a few seconds the browser navigates to `reader.html?book=<some id>`.
  The address bar **must** contain `?book=` followed by an id.
- The reader opens showing **"Sample Test Page One"** and the page indicator
  reads **"Page 1 of 3"**. The book title area shows the file name.

**Counts as a FAILURE if any of these happen:**
- The URL has no `?book=` in it (stays on `index.html`, or opens
  `reader.html` with no query string).
- Status shows "Could not save: …" or nothing happens after clicking the button.
- The reader opens but shows "No book loaded yet" or a blank/error page instead
  of page 1.
- The page indicator says anything other than 3 total pages.

## Test 2 — C2: Smart-view highlight (PDF, same book as Test 1)

**What it checks:** text selected inside Smart Reading can be highlighted, the
highlight is drawn as a `<mark>` on the page, and it is still there after reload
(highlights are stored per book in `localStorage`).

1. You should still be on `reader.html?book=…` from Test 1. If not, go back to
   the home page, find `sample-test-3page.pdf` under "Your saved books" and open
   it (URL must again contain `?book=`).
2. Click **"Smart Reading"** in the mode switch (top toolbar). It is the default
   mode, so it should already be active.
3. On page 1, find the sentence **"the quick brown fox jumps over the lazy dog
   near the old bridge."**
4. With the mouse, **select only part of that one sentence** — e.g. drag across
   **"quick brown fox"**. Important: keep the selection **inside one paragraph**
   (do not drag across a line break into the next paragraph — a highlight
   spanning a paragraph break is a known reader limitation and will not match).
5. Click **"Bookmarks"** in the toolbar (`#notesBtn`) to open the side panel.
6. In the panel, under **Highlights**, click **"Highlight selected text"**
   (`#highlightBtn`). Leave the highlight colour as it is.
7. Look at the page text.

**Expected result:**
- The status/panel reports the highlight was saved ("Highlighted and saved.").
- The words **"quick brown fox"** on page 1 are now visibly highlighted
  (yellow by default) **in the page text itself**, not only listed in the panel.
- Under **Highlights** in the panel there is now one entry reading
  "quick brown fox (p. 1)".
- (Optional DevTools check) Inspect the Smart view (`#smartView`): the selected
  words are wrapped in a `<mark>` element.

**Now check it persists:**
8. Press **F5 / reload** the reader page (same `?book=` URL — do not re-upload).
9. Still on page 1 in Smart Reading, look at the same sentence.

**Expected result after reload:**
- "quick brown fox" is **still highlighted** on the page, and the Highlights
  panel still lists it. (If it is gone after reload, the save/render step failed.)

**Counts as a FAILURE if any of these happen:**
- You cannot select text at all in Smart Reading (dragging selects nothing).
- Clicking "Highlight selected text" says "Select some text in Smart Reading
  first" even though text is visibly selected, or does nothing.
- The panel lists the highlight but the words on the page show **no** highlight
  colour / no `<mark>` in DevTools.
- The highlight is there before reload but **gone after reload**.
- The highlight appears on the wrong words or the wrong page.

## Test 3 — H1: PDF flipbook spread geometry (PDF, same book)

**What it checks:** a real book has page 1 alone on the RIGHT; spreads are
(1), then (2, 3), then (4, 5)… — page 1 must never sit on the left next to
page 2.

1. On `reader.html?book=…` (the same 3-page PDF), click **"Flipbook"** in the
   mode switch (top toolbar).
2. Look at the open spread (`#flipLeft` / `#flipRight`).

**Expected result — first spread:**
- **Left page is blank/empty; right page shows page 1** ("Sample Test Page One",
  big number **1**). Page 1 sits alone on the right, as a book cover page does.

3. Turn the page forward once: click the **right-hand page edge**, or press
   **→ (Right Arrow)** once. Wait for the leaf animation to finish.

**Expected result — second spread:**
- **Left page shows page 2** (Bangla page, "Sample Test Page Two - Bangla", big
  number **2**); **right page shows page 3** ("Sample Test Page Three", big
  number **3**). This is the (2, 3) spread.

4. Press **← (Left Arrow)** once to go back.

**Expected result:** back to page 1 alone on the right, left page blank.

**Counts as a FAILURE if any of these happen:**
- First spread shows pages **1 and 2 side by side** (page 1 on the left).
- First spread shows page 1 on the **left** with a blank right page.
- After one forward turn you see pages (1, 2), (3 alone), or any pairing other
  than (2, 3).
- A page number repeats, a page is skipped (e.g. jumping 1 → 3 alone), or the
  flipbook shows a blank spread with no page content at all.
- Note: if the window is narrow the reader may show a single page instead of a
  spread — widen the window to desktop width and retest before calling it a fail.

## Test 4 — C1 again + C4: EPUB upload and flipbook leaf (EPUB)

**What it checks:** (a) C1 for EPUB — home upload redirects to
`epub.html?book=<id>`; (b) C4 — when a page turns in the EPUB flipbook, the
turning leaf shows a snapshot of the real page content, not a blank leaf.

### 4a — Upload the EPUB

1. Go back to the home page (**← Library** or the home URL) and click
   **"Clear saved books from this browser"** again (optional but keeps the test
   clean), or just upload alongside the PDF.
2. Under "Upload a PDF or EPUB book", click **Choose File** and pick
   `sample-test-2chapter.epub` (local test file — the "A Quiet Morning to Begin" excerpt).
3. Click **"Save book in this browser & Open Reader"**.

**Expected result:**
- Status shows "Saved in this browser. Opening EPUB reader…".
- The browser navigates to **`epub.html?book=<some id>`** — note `epub.html`,
  not `reader.html`. The address bar **must** contain `?book=`.
- The EPUB reader opens in Smart Reading showing **Chapter 1 — English sample
  chapter** ("This is chapter one of a two-chapter sample EPUB…").

**Counts as a FAILURE if:** no `?book=` in the URL; it opens `reader.html`
instead of `epub.html`; status shows "Could not save"; or the reader shows no
chapter text / an error.

### 4b — EPUB flipbook leaf

4. In the EPUB reader, click **"Flipbook"** in the mode switch.
5. Wait until the flipbook spread is fully drawn (chapter text visible).
6. Turn the page forward once: click the **right-hand page edge**, or press
   **→ (Right Arrow)** once — and **watch the turning leaf closely while it is
   moving** (do not look away; the animation is short).

**Expected result:**
- While the leaf is turning (mid-animation), the moving leaf itself shows
  **real page content** — readable words/lines from the chapter (e.g. the fox
  sentence or chapter text) — on its front face (`#flipLeafFront`) and/or back
  face (`#flipLeafBack`). It must **not** be a blank/white/empty leaf.
- After the turn settles, the new spread shows the next chunk of the chapter
  (chapter text continues; eventually Chapter 2 Bangla appears).

7. Turn back once with **← (Left Arrow)** and watch the leaf again.

**Expected result:** the leaf again shows real page content while turning, and
you land back on the earlier spread.

**Counts as a FAILURE if any of these happen:**
- The turning leaf is **blank/white/empty** while it moves (the old C4 bug).
- Pages change with **no leaf animation at all** — the reader falls back to a
  plain jump when it cannot snapshot the page, so a missing animation is also
  a C4 failure, not a pass. Record it as "no leaf animation (fallback)".
- The flipbook shows blank spreads, or the EPUB text never renders in
  Flipbook mode (even though Smart Reading showed it fine).
- Turning forward/backward lands on the same spread repeatedly or skips a
  whole chapter.

## Also check while you are here (quick, no extra files)

- **Bangla rendering:** in Test 3, spread (2, 3), page 2 must show readable
  Bangla ("আমি বই পড়ি।" etc.), not boxes/tofu (▯▯▯) or broken Latin letters.
  In Test 4b, Chapter 2 must likewise show readable Bangla. Boxes = fail,
  and note which file/mode it happened in.
  Known test-file limitation: the PDF's Bangla was drawn without full
  OpenType shaping, so joined letters (যুক্তাক্ষর) on the PDF's Bangla page
  may look slightly separated even when correct. Readable-but-unjoined Bangla
  on the PDF page is acceptable; boxes or missing text is not. The EPUB's
  Bangla is plain UTF-8 text shaped by the browser, so it should look fully
  joined — judge the EPUB strictly, the PDF leniently on joining only.

## Result checklist

Copy this table and fill it in:

| # | Test | Result (PASS/FAIL) | What you actually saw |
|---|------|--------------------|-----------------------|
| 1 | C1 PDF upload → `reader.html?book=` | | |
| 2 | C2 Smart highlight + `<mark>` + persists after reload | | |
| 3 | H1 PDF spreads (1) then (2, 3) | | |
| 4a | C1 EPUB upload → `epub.html?book=` | | |
| 4b | C4 EPUB flipbook leaf shows real content | | |
| — | Bangla readable (PDF p.2 + EPUB ch.2, no boxes) | | |

**Browser used for the test:** (name + version, e.g. Chrome 142 on Windows)
**Window width:** (e.g. 1440 px)
**Date/time of test:** (Asia/Dhaka)

## If something fails

- Write down the exact step number, what you clicked, what you expected, and
  what actually happened (quote any on-screen error text exactly).
- If the site itself does not load at all, that is a deployment problem, not a
  reader-fix failure — note the exact error/URL and stop.
- Do not re-upload the same file and call it a new test: re-uploading creates a
  new book id, so highlights saved under the old id will not carry over. For
  the C2 reload check (Test 2, steps 8–9) always reload the same `?book=` URL.
- Clean up afterwards if you like: home page → "Clear saved books from this
  browser". The test files themselves stay in `test-books/` for the next run.

## Files used

- `../test-books/sample-test-3page.pdf` — the live "Vocab Savvy" sample
  excerpt (identical to `vocab-savvy-sample.pdf`), built with WeasyPrint 70.0.
  Verified: 3 pages, text extractable on all pages including Bangla (p. 2).
- `../test-books/sample-test-2chapter.epub` — the "A Quiet Morning to Begin"
  sample excerpt (3 chapters, English + Bangla), built with Python stdlib
  `zipfile` only (EPUB 3, `mimetype` first and stored, valid XML throughout).
  Verified: opens as a valid EPUB, all three chapters present, Bangla in ch. 2.
