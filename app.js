// SAVVY Publications — home / upload. Local-browser only: IndexedDB, no server.
// Part 2: upload accepts BOTH .pdf and .epub — format is auto-detected from
// the file name / type and stored with the book. PDF opens in reader.html,
// EPUB opens in epub.html (real EPUB reading, Phase 06: Smart / Original /
// Flipbook modes via ePub.js).
const DB='savvy-reader', STORE='books';
function detectFormat(file){
  // Name extension FIRST: it is the ground truth the user sees, and a
  // MIME type must never override it. (Some Android / WebView file
  // pickers report a wrong or guessed MIME type; a file called *.pdf
  // that was sniffed as application/epub+zip used to be stored as
  // 'epub' here — and every home-page label/link then trusted that
  // wrong stored value, sending a PDF to epub.html.)
  const name=(file.name||'').toLowerCase();
  if(name.endsWith('.epub')) return 'epub';
  if(name.endsWith('.pdf')) return 'pdf';
  // No recognised extension: fall back to the MIME type.
  if(file.type==='application/epub+zip') return 'epub';
  if(file.type==='application/pdf') return 'pdf';
  return 'other';
}
// Magic bytes of the stored file itself — the one check that cannot be
// fooled by a wrong name or a wrong stored format field. PDF files
// start "%PDF-", EPUB files are ZIP containers starting "PK\x03\x04"
// (only PDF and EPUB are ever saved here). Returns 'pdf' / 'epub' / null.
function detectFormatFromBytes(data){
  try{
    if(!data || data.byteLength===undefined || data.byteLength<5) return null;
    var bytes=new Uint8Array(data, 0, Math.min(8, data.byteLength));
    if(bytes[0]===0x25 && bytes[1]===0x50 && bytes[2]===0x44 && bytes[3]===0x46) return 'pdf'; // %PDF
    if(bytes[0]===0x50 && bytes[1]===0x4B && bytes[2]===0x03 && bytes[3]===0x04) return 'epub'; // PK\x03\x04
    return null;
  }catch(e){ return null; }
}
// Canonical format of a SAVED book record — the single place every
// label, link and filter must ask. A stored `format` field is only
// trusted when nothing better contradicts it: a record saved wrong
// once (older code, a mis-sniffed MIME type, a stale dedup hit) used to
// poison the home page forever, because readerLink/formatBadge read
// b.format verbatim. Order: stored bytes > file-name extension >
// stored format field. Never guesses 'epub': unknown stays 'other'
// (and readerLink then sends it to the PDF reader, never epub.html).
function trueFormat(b){
  if(!b) return 'other';
  var fromBytes=detectFormatFromBytes(b.data);
  if(fromBytes) return fromBytes;
  var name=(b.name||'').toLowerCase();
  if(name.endsWith('.epub')) return 'epub';
  if(name.endsWith('.pdf')) return 'pdf';
  if(b.format==='epub' || b.format==='pdf') return b.format;
  return 'other';
}
// Repair a stored record whose `format` field disagrees with its real
// format (bytes / name). Fire-and-forget: the home page already shows
// the true format via trueFormat(), this just heals the record so the
// reader pages — which read the stored field — also see the truth, and
// so the bad value stops coming back on the next visit. Only writes
// when the stored value is actually wrong.
function healStoredFormat(b){
  try{
    var real=trueFormat(b);
    if(!b || !b.id || !b.format || b.format===real || (real!=='pdf' && real!=='epub')) return;
    var fixed=Object.assign({}, b, { format: real });
    openDB().then(function(db){
      var tx=db.transaction(STORE,'readwrite');
      tx.objectStore(STORE).put(fixed);
    }).catch(function(){});
  }catch(e){}
}
function openDB(){return new Promise((res,rej)=>{const r=indexedDB.open(DB,1);r.onupgradeneeded=()=>r.result.createObjectStore(STORE,{keyPath:'id'});r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error);});}
async function saveBook(file){
  const buf=await file.arrayBuffer();const format=detectFormat(file);
  // AUDIT FIX 6: dedup is by CONTENT, not just name+size. A re-upload
  // of the same name+size used to return the old stored bytes, so an
  // edited file opened stale forever. The content hash tells them
  // apart: identical bytes re-use the id (progress/bookmarks stay
  // attached); different bytes replace the stored record under the
  // SAME id (version bumped, savedAt refreshed) so the reader opens
  // the new file. Records saved before hashes existed have no hash,
  // so their first re-upload always replaces (self-healing).
  const hash=(window.SavvyReader && SavvyReader.contentHash) ? await SavvyReader.contentHash(buf).catch(function(){ return null; }) : null;
  // C1: one canonical id per file. Re-use the saved id when the same file
  // was already saved, so progress, bookmarks and highlights stay
  // attached to one book instead of splitting across uploads — and
  // return the id so the reader can open it directly.
  const existing=(await listBooks()).find(function(b){return b.name===file.name && b.size===file.size;});
  // Dedup must never resurrect a stale WRONG format: if the record
  // saved earlier says 'epub' but this file is really a PDF (or vice
  // versa), correct the stored record and return the true format —
  // otherwise the home page keeps linking a PDF to epub.html forever.
  if(existing){
    var realFormat=trueFormat({ name: file.name, format: format, data: buf });
    if(hash && existing.hash===hash && existing.format===realFormat){
      return {id:existing.id, format:realFormat};
    }
    // New content (or first hash for an old record, or a wrong stored
    // format): replace the stored bytes under the same id.
    try{
      const db0=await openDB();
      await new Promise(function(res,rej){const tx=db0.transaction(STORE,'readwrite');tx.objectStore(STORE).put(Object.assign({}, existing, { format: realFormat, data: buf, hash: hash, version: (existing.version||1)+1, savedAt: new Date().toISOString() }));tx.oncomplete=function(){res();};tx.onerror=function(){rej(tx.error);};});
    }catch(e){}
    return {id:existing.id, format:realFormat, replaced:true};
  }
  const id='book-'+Date.now();
  const db=await openDB();
  return new Promise((res,rej)=>{const tx=db.transaction(STORE,'readwrite');tx.objectStore(STORE).put({id:id,name:file.name,format:format,size:file.size,data:buf,hash:hash,version:1,savedAt:new Date().toISOString()});tx.oncomplete=()=>res({id:id,format:format});tx.onerror=()=>rej(tx.error);});
}
async function listBooks(){const db=await openDB();return new Promise((res,rej)=>{const r=db.transaction(STORE,'readonly').objectStore(STORE).getAll();r.onsuccess=()=>res(r.result||[]);r.onerror=()=>rej(r.error);});}
// Per-book delete (audit fix #5): remove ONE saved book — its IndexedDB
// record plus every piece of per-book state (saved place, bookmarks,
// highlights, notes, legacy last-page) and its memberships in
// collections (the shelf itself stays). The device-wide reading-days
// streak is NOT per-book, so it is untouched; deleting a book never
// invents or erases other books' days. The caller confirms first.
async function deleteSavedBook(id, name){
  const db=await openDB();
  await new Promise(function(res,rej){const tx=db.transaction(STORE,'readwrite');tx.objectStore(STORE).delete(id);tx.oncomplete=function(){res();};tx.onerror=function(){rej(tx.error);};});
  ['progress','bookmarks','highlights','notes'].forEach(function(kind){
    try{ localStorage.removeItem('savvyReader:'+kind+':'+id); }catch(e){}
    // State saved under the old throwaway id ('local-<filename>') for
    // the same file goes too, or it would orphan under the old key.
    if(name){ try{ localStorage.removeItem('savvyReader:'+kind+':local-'+name); }catch(e){} }
  });
  try{ localStorage.removeItem('savvyLastPage:'+id); }catch(e){}
  if(name){ try{ localStorage.removeItem('savvyLastPage:local-'+name); }catch(e){} }
  if(window.SavvyReader){
    SavvyReader.loadCollections().forEach(function(c){
      if(c.books.some(function(x){ return x.bookId===id; })) SavvyReader.removeBookFromCollection(c.id, id);
    });
  }
  return true;
}
function readerLink(b){return (trueFormat(b)==='epub'?'epub.html':'reader.html')+'?book='+encodeURIComponent(b.id);}
// A stalled fetch or save must never leave a sample button disabled
// forever: withTimeout turns a never-settling step into a plain error,
// which the catch in loadSample below already turns back into an
// enabled button with a message.
function withTimeout(promise, ms, label){
  return new Promise(function(resolve, reject){
    var done=false;
    var timer=setTimeout(function(){ if(done) return; done=true; reject(new Error(label+' timed out after '+Math.round(ms/1000)+' seconds. Please try again.')); }, ms);
    promise.then(function(v){ if(!done){ done=true; clearTimeout(timer); resolve(v); } }, function(e){ if(!done){ done=true; clearTimeout(timer); reject(e); } });
  });
}
function formatBadge(b){const f=trueFormat(b);return f==='epub'?'EPUB':f==='pdf'?'PDF':'Ebook';}
function esc(s){ return escapeHtml(s); }
// ---- Engagement loop: continue reading (real saved progress only) ----
// The most recently read in-progress book: latest progress `at` wins
// (bookProgress: page/total from this browser's own storage).
// A book never opened has no progress and is never shown here; with no
// in-progress book the whole section stays hidden — no empty
// scaffolding on first visit.
async function renderContinue(){
  const el=document.getElementById('continueReading'); if(!el) return;
  const section=document.getElementById('continueSection');
  try{
    const books=await listBooks();
    var best=null, bestAt=-1, bestText='';
    books.forEach(function(b){
      var p=bookProgress(b);
      if(!p.started) return;
      if(p.at>=bestAt){ bestAt=p.at; best=b; bestText=p.text; }
    });
    if(!best){ if(section) section.hidden=true; return; }
    if(section) section.hidden=false;
    var b=best;
    healStoredFormat(b); // a record saved with the wrong format gets repaired, not just relabelled
    el.innerHTML='<div class="continue-book"><div><strong>'+escapeHtml(b.name)+'</strong><br><span class="muted">'+formatBadge(b)+' • '+escapeHtml(bestText)+'</span></div><a class="btn btn-primary" href="'+readerLink(b)+'">Continue reading</a></div>';
  }catch(e){ if(section) section.hidden=true; }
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
    // Empty scaffolding stays hidden: the saved-books library and the
    // collections section only appear once a book is saved in this
    // browser. (On a storage error below, leave them as they are.)
    var savedSection = document.getElementById('saved-library');
    var colSection = document.getElementById('collectionsSection');
    if (savedSection) savedSection.hidden = books.length === 0;
    if (colSection) colSection.hidden = books.length === 0;
    if (!books.length) {
      el.innerHTML = '<p class="muted">No books saved in this browser yet.</p>'
        + '<p class="btn-row"><a class="btn btn-secondary" href="#library">Try a sample book ↑</a>'
        + ' <a class="btn btn-ghost" href="#upload">Upload a book ↑</a></p>';
      return;
    }
    var q = libState.q.trim().toLowerCase();
    var list = books.filter(function(b){
      var f = trueFormat(b);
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
      healStoredFormat(b); // repair a wrongly stored format at the source, not just on screen
      var meta = formatBadge(b) + ' • ' + (b.size / 1024).toFixed(0) + ' KB, saved ' + new Date(b.savedAt).toLocaleDateString();
      if (p.text) meta += ' • ' + p.text;
      var action = p.started ? 'Continue reading →' : 'Read →';
      return '<article class="saved-book"><div class="saved-book-main"><p class="saved-book-title">' + escapeHtml(b.name) + '</p>'
        + '<p class="muted">' + escapeHtml(meta) + '</p></div>'
        + '<p class="btn-row"><a class="btn btn-secondary btn-sm" href="' + readerLink(b) + '">' + action + '</a>'
        + ' <button class="btn btn-danger btn-sm" type="button" data-delete-book="' + escapeHtml(b.id) + '" data-book-name="' + escapeHtml(b.name) + '" aria-label="Delete ' + escapeHtml(b.name) + ' from this browser">Delete</button></p>'
        + '<p>' + collectionSelectHtml(b) + '</p></article>';
    }).join('');
  } catch (e) {
    el.innerHTML = '<p class="muted">Browser storage is not available here, so books cannot be saved on this device.</p>';
  }
}
document.addEventListener('DOMContentLoaded',()=>{
  // ---- Free sample, zero friction ----
  // Fetches one of the reader's own sample files already on this site
  // (test-books/), saves it in this browser only through the same
  // saveBook() path an upload uses, then opens it in the reader.
  // No invented book, no account, no sign-up, nothing sent to a server.
  // statusEl/btn are passed by the caller: the featured sample cards
  // pass their own per-card status line and button.
  async function loadSample(url,name,type,statusEl,btn){
    var st=statusEl || null;
    var btns=btn ? [btn] : [];
    btns.forEach(function(b){ if(b) b.disabled=true; });
    try{
      if(st) st.textContent='Loading the free sample…';
      var res=await withTimeout(fetch(url), 8000, 'Loading the free sample');
      if(!res.ok) throw new Error('Sample file could not be loaded ('+res.status+').');
      var buf=await res.arrayBuffer();
      // Route by the sample file we actually fetched — never by the
      // saved record's format field, which a stale dedup hit could
      // have left wrong (a PDF sample must open reader.html even if
      // an old record for that name says 'epub').
      var sampleFormat=detectFormat({name:name, type:type});
      var saved=await withTimeout(saveBook(new File([buf],name,{type:type})), 5000, 'Saving the sample in this browser');
      if(st) st.textContent='Sample saved in this browser. Opening the reader…';
      setTimeout(function(){ location.href=(sampleFormat==='epub'?'epub.html':'reader.html')+'?book='+encodeURIComponent(saved.id); },600);
    }catch(e){
      if(st) st.textContent='Could not load the sample: '+(e&&e.message||e)+' — you can still upload your own PDF or EPUB below.';
      btns.forEach(function(b){ if(b) b.disabled=false; });
    }
  }
  // The hero "Open the sample" button and the shelf cards share this
  // one delegated handler. The status line is the one beside the
  // clicked button (hero or card), falling back to the card's line.
  document.addEventListener('click',function(e){
    var t=e.target && e.target.closest ? e.target.closest('[data-sample]') : null;
    if(!t) return;
    var kind=t.getAttribute('data-sample');
    var isEpub=kind==='epub';
    var scope=t.closest('.book,.hero-sample');
    var statusEl=scope ? scope.querySelector('.sample-status') : null;
    loadSample(
      isEpub ? 'test-books/vocab-savvy-sample.epub' : 'test-books/vocab-savvy-sample.pdf',
      isEpub ? 'vocab-savvy-sample.epub' : 'vocab-savvy-sample.pdf',
      isEpub ? 'application/epub+zip' : 'application/pdf',
      statusEl || document.getElementById(isEpub ? 'sampleStatusEpub' : 'sampleStatusPdf'),
      t
    );
  });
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
  if(savedListEl) savedListEl.addEventListener('click',async function(e){
    var btn=e.target.closest?e.target.closest('[data-delete-book]'):null;
    if(!btn) return;
    var id=btn.getAttribute('data-delete-book');
    var name=btn.getAttribute('data-book-name')||'this book';
    if(!confirm('Delete "'+name+'" from this browser? Its saved place, bookmarks, highlights and notes go with it.')) return;
    btn.disabled=true;
    try{
      await deleteSavedBook(id, name);
      renderList(); renderContinue(); renderStreak(); renderCollections();
      if(window.SavvyReader&&SavvyReader.toast) SavvyReader.toast('Deleted "'+name+'" from this browser.','success');
    }catch(err){
      btn.disabled=false;
      if(window.SavvyReader&&SavvyReader.toast) SavvyReader.toast('Could not delete that book. Please try again.');
    }
  });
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
    try{const saved=await saveBook(f); st.textContent='Saved in this browser. Opening '+(fmt==='epub'?'EPUB':'PDF')+' reader…'; toast('Saved in this browser — opening reader…','success'); setTimeout(()=>location.href=(fmt==='epub'?'epub.html':'reader.html')+'?book='+encodeURIComponent(saved.id),600);}catch(e){setLoading(false); st.textContent='Could not save: '+(e&&e.message||e); toast('Could not save that file. Please try again.');}
  });
  document.getElementById('clearBtn').addEventListener('click',async()=>{if(!confirm('Delete all saved books from this browser? Your collections and reading streak on this device will be cleared too.'))return;const db=await openDB();db.transaction(STORE,'readwrite').objectStore(STORE).clear();localStorage.removeItem('savvyLastPage');/* C1/M7: also drop per-book progress/bookmarks/highlights/notes, or they orphan. */Object.keys(localStorage).forEach(function(k){if(k.indexOf('savvyReader:')===0||k.indexOf('savvyLastPage:')===0)localStorage.removeItem(k);});/* Engagement loops: collections + reading days live under their own keys — clear them too, or they point at deleted books. */try{ localStorage.removeItem('savvyReaderCollections.v1'); }catch(e){} renderList(); renderContinue(); renderStreak(); renderCollections(); if(window.SavvyReader&&SavvyReader.toast) SavvyReader.toast('All saved books deleted from this browser.');});
});

// (Hero photo parallax removed with the hero photo: the hero now shows
// one real book cover, which does not drift on scroll.)
