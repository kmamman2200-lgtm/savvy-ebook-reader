// SAVVY Publications — home / upload. Local-browser only: IndexedDB, no server.
const DB='savvy-reader', STORE='books';
function openDB(){return new Promise((res,rej)=>{const r=indexedDB.open(DB,1);r.onupgradeneeded=()=>r.result.createObjectStore(STORE,{keyPath:'id'});r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error);});}
async function saveBook(file){const buf=await file.arrayBuffer();const db=await openDB();return new Promise((res,rej)=>{const tx=db.transaction(STORE,'readwrite');tx.objectStore(STORE).put({id:'book-'+Date.now(),name:file.name,size:file.size,data:buf,savedAt:new Date().toISOString()});tx.oncomplete=()=>res();tx.onerror=()=>rej(tx.error);});}
async function listBooks(){const db=await openDB();return new Promise((res,rej)=>{const r=db.transaction(STORE,'readonly').objectStore(STORE).getAll();r.onsuccess=()=>res(r.result||[]);r.onerror=()=>rej(r.error);});}
async function renderList(){const el=document.getElementById('savedList');if(!el)return;try{const books=await listBooks();if(!books.length){el.innerHTML='<p class="muted">No books saved in this browser yet.</p>';return;}el.innerHTML=books.map(b=>`<p><strong>${b.name}</strong> <span class="muted">(${(b.size/1024).toFixed(0)} KB, saved ${new Date(b.savedAt).toLocaleDateString()})</span> — <a href="reader.html?book=${encodeURIComponent(b.id)}">Read →</a></p>`).join('');}catch(e){el.innerHTML='<p class="muted">Browser storage is not available in this browser.</p>';}}
document.addEventListener('DOMContentLoaded',()=>{
  const nameEl=document.getElementById('readerName'), emailEl=document.getElementById('readerEmail');
  nameEl.value=localStorage.getItem('savvyReaderName')||''; emailEl.value=localStorage.getItem('savvyReaderEmail')||'';
  renderList();
  document.getElementById('uploadBtn').addEventListener('click',async()=>{
    const f=document.getElementById('pdfFile').files[0]; const st=document.getElementById('uploadStatus');
    if(!f){st.textContent='Please choose a PDF file first.';return;}
    localStorage.setItem('savvyReaderName',nameEl.value||''); localStorage.setItem('savvyReaderEmail',emailEl.value||'');
    st.textContent='Saving in your browser… (file is not uploaded to any server)';
    try{await saveBook(f); st.textContent='Saved in this browser. Opening reader…'; setTimeout(()=>location.href='reader.html',600);}catch(e){st.textContent='Could not save: '+(e&&e.message||e);}
  });
  document.getElementById('clearBtn').addEventListener('click',async()=>{if(!confirm('Delete all saved books from this browser?'))return;const db=await openDB();db.transaction(STORE,'readwrite').objectStore(STORE).clear();localStorage.removeItem('savvyLastPage');renderList();});
});
