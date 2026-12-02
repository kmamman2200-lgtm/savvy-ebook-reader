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
async function renderList(){const el=document.getElementById('savedList');if(!el)return;try{const books=await listBooks();if(!books.length){el.innerHTML='<p class="muted">No books saved in this browser yet.</p>';return;}el.innerHTML=books.map(b=>`<p><strong>${b.name}</strong> <span class="muted">${formatBadge(b)} • ${(b.size/1024).toFixed(0)} KB, saved ${new Date(b.savedAt).toLocaleDateString()}</span> — <a href="${readerLink(b)}">Read →</a></p>`).join('');}catch(e){el.innerHTML='<p class="muted">Browser storage is not available in this browser.</p>';}}
document.addEventListener('DOMContentLoaded',()=>{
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
