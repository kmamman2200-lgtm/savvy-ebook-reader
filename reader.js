// SAVVY Reader — PDF.js, canvas only, no download link. Bookmark/resume in localStorage.
pdfjsLib.GlobalWorkerOptions.workerSrc='https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
let pdfDoc=null, pageNum=1, scale=1.2, currentBookId='sample', currentBookName='Sample book';
const canvas=document.getElementById('pdfCanvas'), ctx=canvas.getContext('2d');
function watermark(){const n=localStorage.getItem('savvyReaderName')||'',e=localStorage.getItem('savvyReaderEmail')||'';document.getElementById('watermarkText').textContent=[n,e].filter(Boolean).join(' • ')||'SAVVY Publications';}
function savePage(){try{localStorage.setItem('savvyLastPage:'+currentBookId, String(pageNum));}catch(e){}}
function loadPageNum(){return parseInt(localStorage.getItem('savvyLastPage:'+currentBookId)||'1',10)||1;}
async function renderPage(n){const page=await pdfDoc.getPage(n);const vp=page.getViewport({scale});canvas.height=vp.height;canvas.width=vp.width;await page.render({canvasContext:ctx,viewport:vp}).promise;
  // Draw watermark text onto the canvas too, so it is part of the page image.
  ctx.save();ctx.translate(vp.width/2,vp.height/2);ctx.rotate(-0.5);ctx.font='bold 22px sans-serif';ctx.fillStyle='rgba(0,0,0,0.08)';ctx.textAlign='center';ctx.fillText(document.getElementById('watermarkText').textContent,0,0);ctx.restore();
  document.getElementById('pageInfo').textContent=`Page ${n} of ${pdfDoc.numPages}`;document.getElementById('readerStatus').textContent=`Reading: ${currentBookName} — your place is saved automatically.`;savePage();}
async function loadPdf(data,name,id){currentBookName=name;currentBookId=id;document.getElementById('bookTitle').textContent=name;pdfDoc=await pdfjsLib.getDocument({data}).promise;pageNum=Math.min(loadPageNum(),pdfDoc.numPages);await renderPage(pageNum);}
async function loadSavedBook(id){const db=await new Promise((res,rej)=>{const r=indexedDB.open('savvy-reader',1);r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error);});const book=await new Promise((res,rej)=>{const r=db.transaction('books','readonly').objectStore('books').get(id);r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error);});if(book) await loadPdf(book.data,book.name,book.id);}
// Anti-share: block right-click, copy, cut, print shortcuts in the viewer.
document.addEventListener('contextmenu',e=>{if(e.target.closest('#pageWrap'))e.preventDefault();});
document.addEventListener('copy',e=>e.preventDefault());document.addEventListener('cut',e=>e.preventDefault());
document.addEventListener('keydown',e=>{if((e.ctrlKey||e.metaKey)&&(e.key==='p'||e.key==='s'||e.key==='c'))e.preventDefault();});
document.addEventListener('DOMContentLoaded',()=>{
  watermark();
  if(localStorage.getItem('savvyDark')==='1')document.body.classList.add('dark');
  const params=new URLSearchParams(location.search); const bookId=params.get('book');
  if(bookId){loadSavedBook(bookId).catch(()=>{document.getElementById('readerStatus').textContent='That saved book was not found in this browser. Please upload the PDF again on the home page.';});}
  else{document.getElementById('readerStatus').textContent='No book loaded yet. Upload a PDF on the home page, or choose a file below — it stays in your browser.';}
  document.getElementById('pdfFile2').addEventListener('change',async e=>{const f=e.target.files[0];if(!f)return;const buf=await f.arrayBuffer();watermark();await loadPdf(buf,f.name,'local-'+f.name);});
  document.getElementById('prevBtn').onclick=async()=>{if(pdfDoc&&pageNum>1){pageNum--;await renderPage(pageNum);}};
  document.getElementById('nextBtn').onclick=async()=>{if(pdfDoc&&pageNum<pdfDoc.numPages){pageNum++;await renderPage(pageNum);}};
  document.getElementById('zoomIn').onclick=async()=>{if(pdfDoc){scale=Math.min(scale+0.2,3);await renderPage(pageNum);}};
  document.getElementById('zoomOut').onclick=async()=>{if(pdfDoc){scale=Math.max(scale-0.2,0.6);await renderPage(pageNum);}};
  document.getElementById('themeBtn').onclick=()=>{document.body.classList.toggle('dark');localStorage.setItem('savvyDark',document.body.classList.contains('dark')?'1':'0');};
  document.getElementById('bookmarkBtn').onclick=()=>{savePage();alert('Bookmarked page '+pageNum+'. You will resume here next time.');};
});
