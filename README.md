# SAVVY Publications — Free Ebook Reader

Free static ebook PDF reader, hosted free on GitHub Pages. No server, no payment, no account.

Live site: https://kmamman2200-lgtm.github.io/savvy-ebook-reader/

## What works
- Home page with SAVVY branding, library grid (Sample Book 1 / Sample Book 2 placeholders — replace with real books).
- Upload a PDF in your browser: the file is read locally (FileReader) and saved in the browser's IndexedDB. **Nothing is uploaded to any server.**
- PDF reader (PDF.js from CDN): page-by-page canvas rendering, next/prev, zoom, page number, dark/light mode, bookmark/resume (last page saved in localStorage).
- Offline: service worker caches the app shell. Books saved in IndexedDB can be read offline on the same device/browser.
- EPUB: **coming soon** — see `epub.html`. Not faked.

## Honest protection limits
Best-effort only on a free static site: no download button, canvas pages (not a file link), right-click save blocked, copy/print disabled in the viewer, name/email watermark on each page. This deters casual sharing. **It does not stop screenshots or screen recording.** Real DRM needs a paid server — not included here.

## For the publisher — how to add a real book
1. Open the live site, go to Upload, type your name/email for the watermark, choose the book PDF, and click "Save book in this browser & Open Reader".
2. That saves the book only in *your* browser on *that* device. Each reader must upload the PDF on their own device for now — there is no central book store on this free static site.
3. To replace the sample cards on the home page, edit `index.html` (the two "Sample Book" cards) with the real book title and a link, and ask Muse to deploy the change.
4. Do not put a real book PDF file in this public repo — anyone could download it. Keep book files off the public site.
