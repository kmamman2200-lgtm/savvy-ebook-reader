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
function formatBadge(b){const f=b.format||detectFormat({name:b.name||''});return f==='epub'?'EPUB':f==='pdf'?'PDF':'Ebook';}
function esc(s){ return escapeHtml(s); }
// ---- Engagement loop: continue reading (real saved progress only) ----
// The most recently read in-progress book: latest progress `at` wins
// (bookProgress: page/total from this browser's own storage).
// A book never opened has no progress and is never shown here; with no
// in-progress book the honest empty state invites the first read.
async function renderContinue(){
  const el=document.getElementById('continueReading'); if(!el) return;
  try{
    const books=await listBooks();
    var best=null, bestAt=-1, bestText='';
    books.forEach(function(b){
      var p=bookProgress(b);
      if(!p.started) return;
      if(p.at>=bestAt){ bestAt=p.at; best=b; bestText=p.text; }
    });
    if(!best){
      el.innerHTML = books.length
        ? '<p class="muted">No book in progress yet — you have saved books below, but none opened so far. Open one and read a page; this spot will remember it next time.</p><p><a class="btn btn-secondary" href="#library">See my saved books</a></p>'
        : '<p class="muted">Nothing to continue yet. Upload a PDF or EPUB below — or try a free sample — and the book you were reading will wait for you here next time.</p><p><a class="btn btn-secondary" href="#upload">Upload a book to read</a></p>';
      return;
    }
    var b=best;
    el.innerHTML='<div class="continue-book"><div><strong>'+escapeHtml(b.name)+'</strong><br><span class="muted">'+formatBadge(b)+' • '+escapeHtml(bestText)+'</span></div><a class="btn btn-primary" href="'+readerLink(b)+'">Continue reading</a></div>';
  }catch(e){ el.innerHTML='<p class="muted">Browser storage is not available here, so reading progress cannot be shown on this device.</p>'; }
}
// ---- Engagement loop: reading streak (real reading days only) ----
// A day counts only when a page was actually read (recorded on a real
// progress save in reader-shared.js). No recorded days = streak 0 and
// the honest empty state — never an invented number.
function renderStreak(){
  const el=document.getElementById('streakBox'); if(!el) return;
  if(!window.SavvyReader){ el.innerHTML=''; return; }
  var days=SavvyReader.getReadingDays();
  var streak=SavvyReader.currentStreak(days);
  var week=SavvyReader.weekDays(days);
  var weekRead=week.filter(function(d){ return d.read; }).length;
  var dots=week.map(function(d){
    return '<li class="'+(d.read?'is-read':'')+'" title="'+d.label+' '+d.date+(d.read?' — read':' — not read yet')+'"><span aria-hidden="true">'+d.label.slice(0,1)+'</span><span class="sr-only">'+d.label+' '+(d.read?'read':'not read yet')+'</span></li>';
  }).join('');
  el.innerHTML = '<p class="streak-line"><strong>'+streak+' day'+(streak===1?'':'s')+' in a row</strong> <span class="muted">'+(streak>0
    ? 'Nice — read a page today to keep it going.'
    : 'No reading days recorded in this browser yet. Open a book and turn a page — today becomes day one.')+'</span></p>'
    + '<ul class="week-dots" aria-label="Days read this week">'+dots+'</ul>'
    + '<p class="muted">'+(weekRead===0?'Nothing read this week yet.':weekRead+' day'+(weekRead===1?'':'s')+' read this week.')+' <span class="streak-note">Counted from your real reading on this device only.</span></p>';
}
// ---- Engagement loop: collections (reader-made shelves, local only) ----
async function renderCollections(){
  const el=document.getElementById('collectionsList'); if(!el) return;
  if(!window.SavvyReader){ el.innerHTML='<p class="muted">Collections need browser storage, which is not available here.</p>'; return; }
  var cols=SavvyReader.loadCollections();
  if(!cols.length){ el.innerHTML='<p class="muted">No collections yet. Create one above, then save books to it from your saved books below.</p>'; return; }
  var byId={};
  try{ (await listBooks()).forEach(function(b){ byId[b.id]=b; }); }catch(e){}
  el.innerHTML=cols.map(function(c){
    var books=c.books.length
      ? '<ul class="collection-books">'+c.books.map(function(b){
          var saved=byId[b.bookId];
          var open=saved
            ? '<a class="btn btn-ghost btn-sm" href="'+readerLink(saved)+'">Open</a>'
            : '<span class="muted">No longer saved in this browser</span>';
          return '<li><span>'+esc(b.name||b.bookId)+'</span><span class="collection-book-actions">'+open+' <button class="btn btn-ghost btn-sm" type="button" data-remove-book="'+esc(b.bookId)+'" data-collection="'+esc(c.id)+'">Remove</button></span></li>';
        }).join('')+'</ul>'
      : '<p class="muted">Empty shelf — save books here from your saved books below.</p>';
    return '<article class="collection"><h3>'+esc(c.name)+' <span class="muted">('+c.books.length+' book'+(c.books.length===1?'':'s')+')</span></h3>'+books+'<p><button class="btn btn-danger btn-sm" type="button" data-delete-collection="'+esc(c.id)+'">Delete collection</button></p></article>';
  }).join('');
}
// Options for the per-book "Save to collection" select in the saved list.
function collectionSelectHtml(b){
  if(!window.SavvyReader) return '';
  var cols=SavvyReader.loadCollections();
  var opts='<option value="">Save to collection…</option>'+cols.map(function(c){
    var has=c.books.some(function(x){ return x.bookId===b.id; });
    return '<option value="'+esc(c.id)+'"'+(has?' disabled':'')+'>'+esc(c.name)+' ('+c.books.length+')'+(has?' — already saved':'')+'</option>';
  }).join('')+'<option value="__new__">+ New collection…</option>';
  return ' <label class="sr-only" for="colsel-'+esc(b.id)+'">Save '+esc(b.name)+' to a collection</label><select id="colsel-'+esc(b.id)+'" class="collection-select" data-book-id="'+esc(b.id)+'" data-book-name="'+esc(b.name)+'">'+opts+'</select>';
}
// Saved-books library — search, format filter and sort over the books
// stored in this browser. Progress is real stored progress only (see
// bookProgress); a book never opened shows no progress and a plain
// "Read" action. Empty states always offer a next step: try a sample
// book, upload one, or clear the search — never a dead end.
var libState = { q: '', format: 'all', sort: 'recent' };
function escapeHtml(s){ return String(s == null ? '' : s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }
function bookProgress(b){
  var prog = null;
  try { prog = JSON.parse(localStorage.getItem('savvyReader:progress:' + b.id) || 'null'); } catch (e) {}
  if (prog && prog.total && prog.page) {
    var pct = Math.round(prog.page / prog.total * 100);
    return { text: 'Page ' + prog.page + ' of ' + prog.total + ' · ' + pct + '% read', at: prog.at || 0, started: true };
  }
  if (prog && typeof prog.cfi === 'string' && prog.cfi) return { text: 'Started — pick up where you left off', at: prog.at || 0, started: true };
  var legacy = parseInt(localStorage.getItem('savvyLastPage:' + b.id) || '', 10);
  if (!isNaN(legacy) && legacy > 1) return { text: 'Page ' + legacy, at: 0, started: true };
  return { text: '', at: 0, started: false };
}
async function renderList(){
  var el = document.getElementById('savedList'); if (!el) return;
  try {
    var books = await listBooks();
    if (!books.length) {
      el.innerHTML = '<p class="muted">No books saved in this browser yet.</p>'
        + '<p class="btn-row"><a class="btn btn-secondary" href="#library">Try a sample book ↑</a>'
        + ' <a class="btn btn-ghost" href="#upload">Upload a book ↑</a></p>';
      return;
    }
    var q = libState.q.trim().toLowerCase();
    var list = books.filter(function(b){
      var f = b.format || detectFormat({ name: b.name || '' });
      if (libState.format !== 'all' && f !== libState.format) return false;
      if (q && (b.name || '').toLowerCase().indexOf(q) === -1) return false;
      return true;
    });
    if (!list.length) {
      el.innerHTML = '<p class="muted">No saved books match that search or filter.</p>'
        + '<p class="btn-row"><button class="btn btn-secondary" type="button" id="clearSavedSearch">Clear search &amp; filter</button></p>';
      var clr = document.getElementById('clearSavedSearch');
      if (clr) clr.addEventListener('click', function(){
        libState.q = ''; libState.format = 'all';
        var s = document.getElementById('savedSearch'); if (s) s.value = '';
        var f = document.getElementById('savedFormat'); if (f) f.value = 'all';
        renderList();
      });
      return;
    }
    var decorated = list.map(function(b){ return { b: b, p: bookProgress(b) }; });
    if (libState.sort === 'name') decorated.sort(function(x, y){ return (x.b.name || '').localeCompare(y.b.name || ''); });
    else if (libState.sort === 'progress') decorated.sort(function(x, y){
      if (x.p.started !== y.p.started) return x.p.started ? -1 : 1;
      return (y.p.at || 0) - (x.p.at || 0) || String(y.b.savedAt || '').localeCompare(String(x.b.savedAt || ''));
    });
    else decorated.sort(function(x, y){ return String(y.b.savedAt || '').localeCompare(String(x.b.savedAt || '')); });
    el.innerHTML = decorated.map(function(d){
      var b = d.b, p = d.p;
      var meta = formatBadge(b) + ' • ' + (b.size / 1024).toFixed(0) + ' KB, saved ' + new Date(b.savedAt).toLocaleDateString();
      if (p.text) meta += ' • ' + p.text;
      var action = p.started ? 'Continue reading →' : 'Read →';
      return '<article class="saved-book"><div class="saved-book-main"><p class="saved-book-title">' + escapeHtml(b.name) + '</p>'
        + '<p class="muted">' + escapeHtml(meta) + '</p></div>'
        + '<p class="btn-row"><a class="btn btn-secondary btn-sm" href="' + readerLink(b) + '">' + action + '</a></p>'
        + '<p>' + collectionSelectHtml(b) + '</p></article>';
    }).join('');
  } catch (e) {
    el.innerHTML = '<p class="muted">Browser storage is not available here, so books cannot be saved on this device.</p>';
  }
}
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
  // statusEl/btn are optional: the featured sample cards pass their own
  // per-card status line and button; the welcome/sample buttons use the
  // shared #sampleStatus line and disable all three sample buttons.
  async function loadSample(url,name,type,statusEl,btn){
    var st=statusEl || document.getElementById('sampleStatus');
    var btns=btn ? [btn] : [document.getElementById('samplePdfBtn'),document.getElementById('sampleEpubBtn'),document.getElementById('welcomeSampleBtn')];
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
  // Featured sample cards (data-sample="pdf|epub") share this one
  // delegated handler, so cards added later work the same way.
  document.addEventListener('click',function(e){
    var t=e.target && e.target.closest ? e.target.closest('[data-sample]') : null;
    if(!t) return;
    var kind=t.getAttribute('data-sample');
    var isEpub=kind==='epub';
    loadSample(
      isEpub ? 'test-books/sample-test-2chapter.epub' : 'test-books/sample-test-3page.pdf',
      isEpub ? 'sample-test-2chapter.epub' : 'sample-test-3page.pdf',
      isEpub ? 'application/epub+zip' : 'application/pdf',
      document.getElementById(isEpub ? 'sampleStatusEpub' : 'sampleStatusPdf'),
      t
    );
  });
  var pdfBtn=document.getElementById('samplePdfBtn');
  if(pdfBtn) pdfBtn.addEventListener('click',function(){ loadSample('test-books/sample-test-3page.pdf','sample-test-3page.pdf','application/pdf'); });
  var epubBtn=document.getElementById('sampleEpubBtn');
  if(epubBtn) epubBtn.addEventListener('click',function(){ loadSample('test-books/sample-test-2chapter.epub','sample-test-2chapter.epub','application/epub+zip'); });
  var welcomeBtn=document.getElementById('welcomeSampleBtn');
  if(welcomeBtn) welcomeBtn.addEventListener('click',function(){ loadSample('test-books/sample-test-3page.pdf','sample-test-3page.pdf','application/pdf'); });
  const nameEl=document.getElementById('readerName'), emailEl=document.getElementById('readerEmail');
  nameEl.value=localStorage.getItem('savvyReaderName')||''; emailEl.value=localStorage.getItem('savvyReaderEmail')||'';
  renderList();
  // Engagement loops: continue reading + streak + collections (real
  // local data only — see the render functions above).
  renderContinue(); renderStreak(); renderCollections();
  var newColForm=document.getElementById('newCollectionForm');
  if(newColForm) newColForm.addEventListener('submit',function(e){
    e.preventDefault();
    var input=document.getElementById('newCollectionName');
    var msg=document.getElementById('collectionMsg');
    if(!window.SavvyReader||!input) return;
    var col=SavvyReader.createCollection(input.value);
    if(!col){ if(msg) msg.textContent='Give the collection a name — and a different name if one with that name already exists.'; return; }
    input.value='';
    if(msg) msg.textContent='Collection “'+col.name+'” created. Save books to it from your saved books below.';
    renderCollections(); renderList();
  });
  var savedListEl=document.getElementById('savedList');
  if(savedListEl) savedListEl.addEventListener('change',function(e){
    var sel=e.target;
    if(!sel || !sel.classList || !sel.classList.contains('collection-select')) return;
    var v=sel.value;
    if(!v) return;
    if(v==='__new__'){
      var input=document.getElementById('newCollectionName');
      var section=document.getElementById('collectionsSection');
      if(section) section.scrollIntoView({behavior:'smooth',block:'start'});
      if(input) input.focus();
      sel.value='';
      return;
    }
    if(window.SavvyReader){
      var ok=SavvyReader.addBookToCollection(v,{bookId:sel.getAttribute('data-book-id'),name:sel.getAttribute('data-book-name')});
      if(window.SavvyReader.toast) SavvyReader.toast(ok?'Saved to collection.':'Already in that collection.', ok?'success':'info');
    }
    renderCollections(); renderList();
  });
  var collectionsEl=document.getElementById('collectionsList');
  if(collectionsEl) collectionsEl.addEventListener('click',function(e){
    var btn=e.target.closest?e.target.closest('button'):null;
    if(!btn || !window.SavvyReader) return;
    var delCol=btn.getAttribute('data-delete-collection');
    if(delCol){
      var cols=SavvyReader.loadCollections();
      var name=''; cols.forEach(function(c){ if(c.id===delCol) name=c.name; });
      if(confirm('Delete the collection “'+name+'”? The books stay saved — only the shelf is removed.')){
        SavvyReader.deleteCollection(delCol); renderCollections(); renderList();
      }
      return;
    }
    var remBook=btn.getAttribute('data-remove-book');
    var remCol=btn.getAttribute('data-collection');
    if(remBook && remCol){ SavvyReader.removeBookFromCollection(remCol,remBook); renderCollections(); renderList(); }
  });
  // Saved-books library controls (search / format / sort) — live on
  // every keystroke/selection; renderList() reads libState.
  var savedSearch=document.getElementById('savedSearch');
  if(savedSearch) savedSearch.addEventListener('input',function(){ libState.q=savedSearch.value; renderList(); });
  var savedFormat=document.getElementById('savedFormat');
  if(savedFormat) savedFormat.addEventListener('change',function(){ libState.format=savedFormat.value; renderList(); });
  var savedSort=document.getElementById('savedSort');
  if(savedSort) savedSort.addEventListener('change',function(){ libState.sort=savedSort.value; renderList(); });
  const fileEl=document.getElementById('pdfFile'), detectedEl=document.getElementById('formatDetected');
  if(fileEl && detectedEl){
    fileEl.addEventListener('change',()=>{
      const f=fileEl.files[0];
      if(!f){detectedEl.textContent='';return;}
      const fmt=detectFormat(f);
      detectedEl.textContent = fmt==='pdf' ? 'Detected format: PDF — will open in the PDF reader.'
        : fmt==='epub' ? 'Detected format: EPUB — will open in the EPUB reader.'
        : 'This file is not a PDF or EPUB. Please choose a .pdf or .epub file.';
    });
  }
  document.getElementById('uploadBtn').addEventListener('click',async()=>{
    const f=document.getElementById('pdfFile').files[0]; const st=document.getElementById('uploadStatus');
    const btn=document.getElementById('uploadBtn'); const btnLabel=btn.textContent;
    function setLoading(on){ btn.disabled=on; btn.classList.toggle('btn-loading',on); if(on){btn.setAttribute('aria-busy','true');btn.textContent='Saving…';}else{btn.removeAttribute('aria-busy');btn.textContent=btnLabel;} }
    function toast(msg,kind){ if(window.SavvyReader&&SavvyReader.toast) SavvyReader.toast(msg,kind); }
    if(!f){st.textContent='Please choose a PDF or EPUB file first.';return;}
    const fmt=detectFormat(f);
    if(fmt==='other'){st.textContent='Only PDF (.pdf) and EPUB (.epub) books work here — please choose one of those.';return;}
    localStorage.setItem('savvyReaderName',nameEl.value||''); localStorage.setItem('savvyReaderEmail',emailEl.value||'');
    st.textContent='Saving in your browser… (file is not uploaded to any server)';
    setLoading(true);
    try{const saved=await saveBook(f); st.textContent='Saved in this browser. Opening '+(saved.format==='epub'?'EPUB':'PDF')+' reader…'; toast('Saved in this browser — opening reader…','success'); setTimeout(()=>location.href=(saved.format==='epub'?'epub.html':'reader.html')+'?book='+encodeURIComponent(saved.id),600);}catch(e){setLoading(false); st.textContent='Could not save: '+(e&&e.message||e); toast('Could not save that file. Please try again.');}
  });
  document.getElementById('clearBtn').addEventListener('click',async()=>{if(!confirm('Delete all saved books from this browser? Your collections and reading streak on this device will be cleared too.'))return;const db=await openDB();db.transaction(STORE,'readwrite').objectStore(STORE).clear();localStorage.removeItem('savvyLastPage');/* C1/M7: also drop per-book progress/bookmarks/highlights/notes, or they orphan. */Object.keys(localStorage).forEach(function(k){if(k.indexOf('savvyReader:')===0||k.indexOf('savvyLastPage:')===0)localStorage.removeItem(k);});/* Engagement loops: collections + reading days live under their own keys — clear them too, or they point at deleted books. */try{ localStorage.removeItem('savvyReaderCollections.v1'); }catch(e){} renderList(); renderContinue(); renderStreak(); renderCollections(); if(window.SavvyReader&&SavvyReader.toast) SavvyReader.toast('All saved books deleted from this browser.');});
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
