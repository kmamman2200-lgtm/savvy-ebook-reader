// SAVVY Publications — home / upload. Local-browser only: IndexedDB, no server.
// Part 2: upload accepts BOTH .pdf and .epub — format is auto-detected from
// the file name / type and stored with the book. PDF opens in reader.html,
// EPUB opens in epub.html (real EPUB reading, Phase 06: Smart / Original /
// Flipbook modes via ePub.js).
const DB='savvy-reader', STORE='books';
function detectFormat(file){
  const name=(file.name||'').toLowerCase();
  if(name.endsWith('.epub') || file.type==='application/epub+zip') return 'epub';
  if(name.endsWith('.pdf') || file.type==='application/pdf') return 'pdf';
  return 'other';
}
function openDB(){return new Promise((res,rej)=>{const r=indexedDB.open(DB,1);r.onupgradeneeded=()=>r.result.createObjectStore(STORE,{keyPath:'id'});r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error);});}
async function saveBook(file){
  const buf=await file.arrayBuffer();const format=detectFormat(file);
  // C1: one canonical id per file. Re-use the saved id when the same file
  // (same name + size) was already saved, so progress, bookmarks and
  // highlights stay attached to one book instead of splitting across
  // uploads — and return the id so the reader can open it directly.
  const existing=(await listBooks()).find(function(b){return b.name===file.name && b.size===file.size;});
  if(existing) return {id:existing.id, format:existing.format||format};
  const id='book-'+Date.now();
  const db=await openDB();
  return new Promise((res,rej)=>{const tx=db.transaction(STORE,'readwrite');tx.objectStore(STORE).put({id:id,name:file.name,format:format,size:file.size,data:buf,savedAt:new Date().toISOString()});tx.oncomplete=()=>res({id:id,format:format});tx.onerror=()=>rej(tx.error);});
}
async function listBooks(){const db=await openDB();return new Promise((res,rej)=>{const r=db.transaction(STORE,'readonly').objectStore(STORE).getAll();r.onsuccess=()=>res(r.result||[]);r.onerror=()=>rej(r.error);});}
function readerLink(b){return (b.format==='epub'?'epub.html':'reader.html')+'?book='+encodeURIComponent(b.id);}
function formatBadge(b){const f=b.format||detectFormat({name:b.name||''});return f==='epub'?'📖 EPUB':f==='pdf'?'📄 PDF':'📚 Ebook';}
async function renderList(){const el=document.getElementById('savedList');if(!el)return;try{const books=await listBooks();if(!books.length){el.innerHTML='<p class="muted">No books saved in this browser yet.</p>';return;}el.innerHTML=books.map(b=>{
  // Real saved progress only: page/total from this browser's own
  // storage. No progress shown when the book was never opened.
  var prog=null; try{prog=JSON.parse(localStorage.getItem('savvyReader:progress:'+b.id)||'null');}catch(e){}
  var progText='';
  if(prog && prog.total && prog.page){var pct=Math.round(prog.page/prog.total*100);progText=' • Page '+prog.page+' of '+prog.total+' ('+pct+'% read) — Continue';}
  else if(prog && typeof prog.cfi==='string' && prog.cfi){progText=' • Started — Continue';}
  return `<p><strong>${b.name}</strong> <span class="muted">${formatBadge(b)} • ${(b.size/1024).toFixed(0)} KB, saved ${new Date(b.savedAt).toLocaleDateString()}${progText}</span> — <a href="${readerLink(b)}">Read →</a></p>`;}).join('');}catch(e){el.innerHTML='<p class="muted">Browser storage is not available in this browser.</p>';}}
document.addEventListener('DOMContentLoaded',()=>{
  // ---- First-visit onboarding (2026-12-02): dismissible welcome ----
  // In-flow banner only — never a modal/overlay, never blocks the page.
  // Dismissal is remembered in localStorage; "Show the welcome message
  // again" (in the free-sample section) clears it.
  var banner=document.getElementById('welcomeBanner');
  try{ if(banner && localStorage.getItem('savvyReaderWelcomeDismissed')) banner.hidden=true; }catch(e){}
  var dismissBtn=document.getElementById('welcomeDismissBtn');
  if(dismissBtn) dismissBtn.addEventListener('click',function(){
    try{ localStorage.setItem('savvyReaderWelcomeDismissed','1'); }catch(e){}
    if(banner) banner.hidden=true;
  });
  var againBtn=document.getElementById('welcomeAgainBtn');
  if(againBtn) againBtn.addEventListener('click',function(){
    try{ localStorage.removeItem('savvyReaderWelcomeDismissed'); }catch(e){}
    if(banner){ banner.hidden=false; banner.scrollIntoView({behavior:'smooth',block:'start'}); }
  });
  // ---- Free sample, zero friction ----
  // Fetches one of the reader's own sample files already on this site
  // (test-books/), saves it in this browser only through the same
  // saveBook() path an upload uses, then opens it in the reader.
  // No invented book, no account, no sign-up, nothing sent to a server.
  async function loadSample(url,name,type){
    var st=document.getElementById('sampleStatus');
    var btns=[document.getElementById('samplePdfBtn'),document.getElementById('sampleEpubBtn'),document.getElementById('welcomeSampleBtn')];
    btns.forEach(function(b){ if(b) b.disabled=true; });
    try{
      if(st) st.textContent='Loading the free sample…';
      var res=await fetch(url);
      if(!res.ok) throw new Error('Sample file could not be loaded ('+res.status+').');
      var buf=await res.arrayBuffer();
      var saved=await saveBook(new File([buf],name,{type:type}));
      if(st) st.textContent='Sample saved in this browser. Opening the reader…';
      setTimeout(function(){ location.href=(saved.format==='epub'?'epub.html':'reader.html')+'?book='+encodeURIComponent(saved.id); },600);
    }catch(e){
      if(st) st.textContent='Could not load the sample: '+(e&&e.message||e)+' — you can still upload your own PDF or EPUB below.';
      btns.forEach(function(b){ if(b) b.disabled=false; });
    }
  }
  var pdfBtn=document.getElementById('samplePdfBtn');
  if(pdfBtn) pdfBtn.addEventListener('click',function(){ loadSample('test-books/sample-test-3page.pdf','sample-test-3page.pdf','application/pdf'); });
  var epubBtn=document.getElementById('sampleEpubBtn');
  if(epubBtn) epubBtn.addEventListener('click',function(){ loadSample('test-books/sample-test-2chapter.epub','sample-test-2chapter.epub','application/epub+zip'); });
  var welcomeBtn=document.getElementById('welcomeSampleBtn');
  if(welcomeBtn) welcomeBtn.addEventListener('click',function(){ loadSample('test-books/sample-test-3page.pdf','sample-test-3page.pdf','application/pdf'); });
  const nameEl=document.getElementById('readerName'), emailEl=document.getElementById('readerEmail');
  nameEl.value=localStorage.getItem('savvyReaderName')||''; emailEl.value=localStorage.getItem('savvyReaderEmail')||'';
  renderList();
  const fileEl=document.getElementById('pdfFile'), detectedEl=document.getElementById('formatDetected');
  if(fileEl && detectedEl){
    fileEl.addEventListener('change',()=>{
      const f=fileEl.files[0];
      if(!f){detectedEl.textContent='';return;}
      const fmt=detectFormat(f);
      detectedEl.textContent = fmt==='pdf' ? 'Detected format: 📄 PDF — will open in the PDF reader.'
        : fmt==='epub' ? 'Detected format: 📖 EPUB — will open in the EPUB reader.'
        : 'This file is not a PDF or EPUB. Please choose a .pdf or .epub file.';
    });
  }
  document.getElementById('uploadBtn').addEventListener('click',async()=>{
    const f=document.getElementById('pdfFile').files[0]; const st=document.getElementById('uploadStatus');
    if(!f){st.textContent='Please choose a PDF or EPUB file first.';return;}
    const fmt=detectFormat(f);
    if(fmt==='other'){st.textContent='Only PDF (.pdf) and EPUB (.epub) books are supported. Please choose one of those.';return;}
    localStorage.setItem('savvyReaderName',nameEl.value||''); localStorage.setItem('savvyReaderEmail',emailEl.value||'');
    st.textContent='Saving in your browser… (file is not uploaded to any server)';
    try{const saved=await saveBook(f); st.textContent='Saved in this browser. Opening '+(saved.format==='epub'?'EPUB':'PDF')+' reader…'; setTimeout(()=>location.href=(saved.format==='epub'?'epub.html':'reader.html')+'?book='+encodeURIComponent(saved.id),600);}catch(e){st.textContent='Could not save: '+(e&&e.message||e);}
  });
  document.getElementById('clearBtn').addEventListener('click',async()=>{if(!confirm('Delete all saved books from this browser?'))return;const db=await openDB();db.transaction(STORE,'readwrite').objectStore(STORE).clear();localStorage.removeItem('savvyLastPage');/* C1/M7: also drop per-book progress/bookmarks/highlights/notes, or they orphan. */Object.keys(localStorage).forEach(function(k){if(k.indexOf('savvyReader:')===0||k.indexOf('savvyLastPage:')===0)localStorage.removeItem(k);});renderList();});
});

// HERO EXPERIENCE (2026-12-02): gentle scroll parallax for the home hero
// photo panel only — the photo drifts up to ±10px with scroll (transform
// only, per DESIGN-V2-HUMAN-NATURE.md §4.1). The copy panel never moves.
// Skipped under prefers-reduced-motion, on touch devices, while the tab
// is hidden, and while the hero is off-screen; rAF-throttled. No-ops on
// reader/epub pages (no .hero on those pages).
(function heroParallax(){
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  if (window.matchMedia('(pointer: coarse)').matches) return;
  var photo = document.querySelector('.hero-photo');
  var hero = document.querySelector('.hero');
  if (!photo || !hero) return;
  var visible = true, ticking = false;
  function update(){
    ticking = false;
    if (!visible || document.hidden) return;
    var rect = hero.getBoundingClientRect();
    var progress = Math.min(1, Math.max(0, -rect.top / window.innerHeight));
    photo.style.transform = 'translateY(' + ((progress - 0.5) * 20).toFixed(1) + 'px)';
  }
  function onScroll(){ if (!ticking) { ticking = true; requestAnimationFrame(update); } }
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(function(entries){
      visible = entries[0].isIntersecting;
      if (visible) update();
    }, { threshold: 0 }).observe(hero);
  }
  window.addEventListener('scroll', onScroll, { passive: true });
  document.addEventListener('visibilitychange', function(){ if (!document.hidden) update(); });
  update();
})();
