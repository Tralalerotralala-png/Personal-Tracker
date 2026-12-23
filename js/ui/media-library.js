import { createLibraryWiki } from './library-wiki.js';
import { fetchAndSaveLibraryWiki } from '../data/library-wiki-fetch.js';
import { createShelfDrag, createShelfOrder, shelfHeader, reorderShelfItem, moveShelfItem, libraryShelfNames, reorderLibraryShelf, removeLibraryShelf, shelfManagementButton } from './shelf-drag.js';
// One library with four shelves. Game records stay under game_library_v1,
// preserving existing entries and widgets; other media share a compact generic editor.
import { h, replace, openSheet, confirmDialog, promptDialog, toast, libraryCoverButton } from './dom.js';
import { language } from './language.js';
import { uuid } from '../data/util.js';
import {createCoverStorage,repairLibraryCovers,createArtworkCache,listCoverRepairs,saveLibraryCover,findCoverCandidates} from '../data/media-covers.js';
import { createGamesView, GAME_STATUSES, GAME_STATUS_ES } from './games.js';
import { openLibraryBulkEditor } from './library-bulk.js';
import { createItemTagger } from './item-tags.js';
import { mediaIcon, mediaAccent, mediaCollectionToolbar, mediaCollectionFilters, sortMediaCollection, mediaDetailLayout, mediaEditorField, mediaEditorForm, mediaEntryTracking, mediaPageHeader, mediaStarRating } from './media-art.js';
import { parseSongbridgeCsv, planSongbridgeImport, exportSongbridgeCsv, SONG_CSV_LIMIT } from './songbridge-import.js';
import { createLibraryInsightsPanel } from './library-insights.js';
const KEY='other_media_library_v1';
const KINDS=['books','films','albums'];
const LIBRARY_TABS=['games',...KINDS];
const LAST_LIBRARY_TAB='tracker:library-tab';
function lastLibraryTab(){
 try{
  const saved=sessionStorage.getItem(LAST_LIBRARY_TAB);
  if(LIBRARY_TABS.includes(saved))return saved;
 }catch{}
 return 'games';
}
const LABELS={en:{games:'Games',books:'Books',films:'Films & TV',albums:'Albums',library:'Media Library',add:'Add',name:'Title',creator:'Author / Director / Artist',status:'Status',notes:'Notes',cover:'Cover URL (HTTPS)',save:'Save',cancel:'Back',edit:'Edit',delete:'Delete',journal:'Personal journal',entry:'Add note',shelf:'Shelf',view:'Toggle shelf/grid',rating:'Rating',grid:'Grid view',shelves:'Bookshelves',replay:'Replay reveal',empty:'Build your collection',noResults:'No matching entries',items:'titles',newShelf:'New shelf'},es:{games:'Juegos',books:'Libros',films:'Películas y TV',albums:'Álbumes',library:'Biblioteca multimedia',add:'Agregar',name:'Título',creator:'Autor / Director / Artista',status:'Estado',notes:'Notas',cover:'URL de portada (HTTPS)',save:'Guardar',cancel:'Volver',edit:'Editar',delete:'Eliminar',journal:'Diario personal',entry:'Agregar nota',shelf:'Estante',view:'Cambiar estantes/cuadrícula',rating:'Calificación',grid:'Vista de cuadrícula',shelves:'Estantes',replay:'Repetir apertura',empty:'Crea tu colección',noResults:'Sin resultados',items:'títulos',newShelf:'Nuevo estante'}};
const names={books:{en:['To read','Reading','Finished'],es:['Por leer','Leyendo','Terminado']},films:{en:['To watch','Watching','Watched'],es:['Por ver','Viendo','Vista']},albums:{en:['To listen','Listening','Listened'],es:['Por escuchar','Escuchando','Escuchado']}};
const clamp=(x,max)=>String(x??'').slice(0,max);
export function encodeInteriorCanvas(canvas,maxLength=520000){
 let src=canvas.toDataURL('image/webp',.76);
 if(!src.startsWith('data:image/webp'))src=canvas.toDataURL('image/jpeg',.78);
 if(src.length>maxLength){
  let best=src;
  for(const quality of [.68,.58,.48]){
   const candidate=canvas.toDataURL('image/jpeg',quality);
   if(candidate.startsWith('data:image/jpeg')&&candidate.length<best.length)best=candidate;
   if(best.length<=maxLength)break;
  }
  src=best;
 }
 if(src.length>maxLength)throw Error('Image is too detailed; please use a smaller image.');
 return src;
}
export function createMediaLibraryView({store,backups=null,music=null,audioPlayer=null,client=null}) {
 const el=h('div',{class:'view media-library-view'});
 const games=createGamesView({store,backups,coverButton});
 const L=()=>LABELS[language()];
 const covers=createCoverStorage(store);
 const artworkLookups=createArtworkCache(store);
 const itemTagger=createItemTagger({language,save:async(row,color)=>{
  await commit(draft=>{const item=draft[active]?.find(entry=>entry.id===row.id);if(item)item.tagColor=color||null;});
 },saveRepair:async(row,enabled)=>{
  await commit(draft=>{const item=draft[active]?.find(entry=>entry.id===row.id);if(item)item.coverRepair=enabled||null;});
 }});
 const cleanupCover=ref=>covers.cleanup(ref).catch(error=>console.warn('Cover cleanup pending',error));
 const allRows=collection=>KINDS.flatMap(kind=>collection[kind]||[]);
 const COVER_LIMIT=120*1024;
 async function compactCover(payload){
  if(!payload?.base64||!['image/jpeg','image/png','image/webp'].includes(payload.mime))throw Error('Downloaded file is not a supported image.');
  const binary=atob(payload.base64),bytes=new Uint8Array(binary.length);
  for(let i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i);
  const bitmap=await createImageBitmap(new Blob([bytes],{type:payload.mime}));
  try{
   if(bitmap.width<32||bitmap.height<32)throw Error('Cover image is blank.');
   let scale=Math.min(1,1400/Math.max(bitmap.width,bitmap.height));
   for(let attempt=0;attempt<9;attempt++){
    const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
    const ctx=canvas.getContext('2d');if(!ctx)throw Error('Image conversion is unavailable.');
    ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/webp',Math.max(.38,.88-attempt*.07)));
    if(blob&&blob.size<=COVER_LIMIT)return await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(blob);});
    scale*=.82;
   }
   throw Error('Could not compress this cover below 120 KB.');
  }finally{bitmap.close?.();}
 }
 let coverImportRunning=false;
 let wikiImportRunning=false;
 function coverButton(){
  const es=language()==='es';
  return h('button',{class:'btn small',type:'button',onclick:()=>{
   if(coverImportRunning){toast(es?'Ya se está reparando una portada.':'Cover repair is already running.');return;}
   const kinds=['games',...KINDS];
   let entries=[],closed=false,stopped=false;
   const status=h('p',{role:'status',class:'hint'});
   const queueStatus=h('p',{role:'status',class:'hint'});
   const error=h('p',{role:'alert',class:'form-error'});
   const fields=h('fieldset',{class:'form',hidden:true,style:'min-inline-size:0'});
   const entry=h('select',{onchange:choose});
   const search=h('a',{target:'_blank',rel:'noopener noreferrer'},es?'Buscar imágenes':'Search for artwork');
   const file=h('input',{type:'file',accept:'image/png,image/jpeg,image/webp,image/avif,image/gif'});
   const url=h('input',{type:'url',placeholder:'https://…'});
   const stop=h('button',{class:'btn ghost',type:'button',disabled:true,onclick:()=>{stopped=true;stop.disabled=true;status.textContent=es?'Deteniendo…':'Stopping…';}},es?'Detener':'Stop');
   const auto=h('button',{class:'btn',type:'button',disabled:true,onclick:run},es?'Buscar automáticamente':'Search automatically');
   const save=h('button',{class:'btn primary',type:'button',onclick:saveManual},es?'Guardar portada':'Save cover');
   const candidates=h('div',{class:'library-cover-options'});
   const candidateStatus=h('p',{role:'status',class:'hint'});
   const lookup=h('button',{class:'btn small',type:'button',onclick:findOptions},es?'Buscar opciones para este título':'Find covers for this title');
   function choose(){
    file.value='';url.value='';error.textContent='';
    replace(candidates);candidateStatus.textContent='';
    lookup.textContent=es?'Buscar opciones para este título':'Find covers for this title';
    const selected=entries[entry.selectedIndex];
    if(selected){
     const term={games:'video game cover',books:'book cover',films:'poster',albums:'album cover'}[selected.kind];
     search.href='https://www.google.com/search?'+new URLSearchParams({tbm:'isch',q:[selected.row.title,selected.row.creator,term].filter(Boolean).join(' ')});
    }
   }
   async function findOptions(){
    const selected=entries[entry.selectedIndex];
    if(!selected||coverImportRunning)return;
    coverImportRunning=fields.disabled=auto.disabled=true;
    replace(candidates);
    candidateStatus.textContent=es?'Buscando portadas…':'Looking for covers…';
    try{
     const {urls,failed}=await findCoverCandidates(selected.row,selected.kind,{artworkCache:artworkLookups,stopped:()=>closed});
     if(closed)return;
     candidateStatus.textContent=urls.length?(es?'Elige una opción y guarda la portada.':'Choose an option, then save the cover.'):
      failed?(es?'Falló una fuente de portadas. Reintenta o sube una imagen.':'A cover source failed. Retry or upload an image.'):
       (es?'Sin coincidencias. Puedes subir una imagen.':'No matching covers. You can upload an image instead.');
     replace(candidates,...urls.map((src,i)=>{
      const label=(es?'Opción ':'Option ')+(i+1);
      const img=h('img',{src,alt:'',referrerpolicy:'no-referrer',onerror:e=>{e.currentTarget.hidden=true;}});
      return h('button',{class:'btn small',type:'button','aria-pressed':'false',onclick:e=>{
       file.value='';url.value=src;
       for(const option of candidates.children)option.setAttribute('aria-pressed',String(option===e.currentTarget));
       candidateStatus.textContent=label+(es?' seleccionada.':' selected.');
      }},img,label);
     }));
    }catch{
     candidateStatus.textContent=es?'No se pudo buscar. Reintenta.':'Search failed. Try again.';
    }finally{
     coverImportRunning=fields.disabled=auto.disabled=false;
     lookup.textContent=es?'Volver a buscar este título':'Retry this title';
    }
   }
   async function refreshQueue(){
    entries=await listCoverRepairs(store,covers,kinds);
    replace(entry,entries.map(({kind,row})=>h('option',{},L()[kind]+' · '+row.title)));
    fields.hidden=!entries.length;
    choose();
    queueStatus.textContent=entries.length?(es?'Portadas pendientes: ':'Covers to fix: ')+entries.length:
     (es?'No hay portadas pendientes.':'No covers need repair.');
   }
   async function reloadCovers(){
    await games.reloadArtwork();
    if(await refreshCollection()&&active!=='games'&&!page)render();
   }
   async function saveManual(){
    const selected=entries[entry.selectedIndex];
    if(!selected||coverImportRunning)return;
    const imageFile=file.files?.[0],imageUrl=url.value.trim();
    if((!imageFile&&!imageUrl)||(imageFile&&imageUrl)){
     error.textContent=es?'Elige un archivo o una URL de imagen.':'Choose either an image file or an image URL.';return;
    }
    if(!imageFile&&!/^https:\/\/[^\s]+$/i.test(imageUrl)){
     error.textContent=es?'Usa una URL de imagen HTTPS.':'Use an HTTPS image URL.';return;
    }
    coverImportRunning=fields.disabled=auto.disabled=true;
    error.textContent='';
    let image,completed=false;
    try{
     try{image=imageFile?await covers.encodeCoverFile(imageFile):await downloadArtwork(imageUrl);}
     catch(e){
      console.warn('Could not read replacement cover',e);
      error.textContent=imageFile?(es?'Usa una imagen válida de hasta 12 MB y al menos 32 × 32 píxeles.':'Use a valid image up to 12 MB and at least 32 × 32 pixels.'):
       (es?'No se pudo descargar la imagen. Prueba con un archivo.':'Could not download the image. Try uploading a file.');return;
     }
     if(!await saveLibraryCover({store,covers,...selected,image,stopped:()=>closed}))return;
     status.textContent=(es?'Portada guardada: ':'Cover saved: ')+selected.row.title;
     await refreshQueue();
     await reloadCovers();
     completed=true;
    }catch(e){
     console.warn('Manual cover save failed',e);
     error.textContent=es?'No se pudo completar la reparación. Vuelve a abrir la lista para actualizarla.':
      'Could not finish the repair. Reopen the list to refresh it.';
    }finally{
     coverImportRunning=fields.disabled=auto.disabled=false;
     if(completed&&!closed)(fields.hidden?auto:entry).focus();
    }
   }
   async function run(){
    if(coverImportRunning)return;
    coverImportRunning=fields.disabled=auto.disabled=true;
    stopped=false;stop.disabled=false;
    try{
     let saved=0,skipped=0,pending=0;
     for(const kind of kinds){
      if(closed||stopped)break;
      const result=await migrateCovers(kind,status,()=>closed||stopped);
      saved+=result.saved;skipped+=result.skipped;
      pending+=result.pending.length;
     }
     await reloadCovers();
     if(closed)return;
     await refreshQueue();
     status.textContent=(stopped?(es?'Detenido. Guardadas: ':'Stopped. Saved: '):(es?'Guardadas: ':'Saved: '))+saved+(es?'. Ya guardadas: ':'. Already saved: ')+skipped+'.';
     if(pending)status.textContent+=(es?' La búsqueda no resolvió: ':' Search could not fix: ')+pending+'.';
    }catch(error){status.textContent=String(error.message||error);}
    finally{coverImportRunning=fields.disabled=auto.disabled=false;stop.disabled=true;}
   }
   fields.append(h('legend',{},es?'Reparar manualmente':'Repair manually'),
    h('label',{},es?'Título':'Title',entry),lookup,candidateStatus,candidates,search,
    h('label',{},es?'Archivo de imagen':'Image file',file),
    h('label',{},es?'O pega una URL de imagen (HTTPS)':'Or paste an image URL (HTTPS)',url),save,error);
   const body=h('div',{class:'form'},
    h('p',{class:'hint'},es?'Elige una portada para reemplazarla o busca automáticamente. Las portadas marcadas aparecen primero.':
     'Choose a cover to replace it yourself, or search automatically. Marked covers appear first.'),
    queueStatus,fields,h('div',{class:'inline-actions'},auto,stop),status,
    h('p',{class:'hint'},es?'Portadas de series: ':'TV artwork: ',h('a',{href:'https://www.tvmaze.com/',target:'_blank',rel:'noopener noreferrer'},'TVmaze'),' · ',h('a',{href:'https://creativecommons.org/licenses/by-sa/4.0/',target:'_blank',rel:'noopener noreferrer'},'CC BY-SA')),
   );
   openSheet({title:es?'Reparar portadas de toda la biblioteca':'Download missing covers across the library',body,size:'small',onClose:()=>{closed=true;}});
   queueStatus.textContent=es?'Cargando…':'Loading…';
   void refreshQueue().then(()=>{auto.disabled=false;}).catch(e=>{
    console.warn('Could not list cover repairs',e);
    queueStatus.textContent=es?'No se pudo cargar la lista de portadas.':'Could not load the cover list.';
   });
  }},es?'Reparar portadas':'Repair covers');
 }
 async function downloadArtwork(url){
  if(client?.functions?.invoke)try{
   const result=await client.functions.invoke('cover-import',{body:{url}});
   if(!result.error)return await compactCover(result.data);
  }catch{}
  return covers.download(url);
 }
 async function migrateCovers(kind,status,stopped=()=>false){
  const looking=language()==='es'?'Buscando ':'Looking up ';
  return repairLibraryCovers({store,covers,kind,download:downloadArtwork,fetcher:fetch,artworkCache:artworkLookups,stopped,
   onProgress(row,lookup){status.textContent=L()[kind]+' · '+(lookup?looking:'')+row.title;}
  });
 }
 async function migrateWiki(status,es){
  if(wikiImportRunning)return {saved:0,skipped:0};
  wikiImportRunning=true;
  let saved=0,skipped=0;
  try{
   const gamesSetting=await store.getSetting('game_library_v1',{}),mediaSetting=await store.getSetting(KEY,{});
   const groups=[['games',gamesSetting?.games||[]],...KINDS.map(kind=>[kind,mediaSetting?.[kind]||[]])];
   for(const [kind,rows] of groups)for(const row of rows){
    status.textContent=(es?'Buscando ficha: ':'Looking up wiki info: ')+row.title;
    try{
     const sheet=await fetchAndSaveLibraryWiki(store,kind,row,{force:true});
     if(!sheet){skipped++;continue;}
     saved++;
    }catch(error){skipped++;console.warn('Wiki lookup failed for '+row.title,error);}
   }
  }finally{wikiImportRunning=false;}
  return {saved,skipped};
 }
 function wikiButton(){
  const es=language()==='es';
  return h('button',{class:'btn small ghost',type:'button',onclick:()=>{
   const status=h('p',{class:'hint',role:'status','aria-live':'polite'});
   const run=h('button',{class:'btn',type:'button',onclick:async()=>{
    run.disabled=true;
    try{const result=await migrateWiki(status,es);status.textContent=(es?'Fichas guardadas: ':'Wiki sheets saved: ')+result.saved+(es?'. Omitidas: ':'. Skipped: ')+result.skipped+'.';}
    catch(error){status.textContent=String(error.message||error);}
    finally{run.disabled=false;}
   }},es?'Actualizar fichas wiki':'Update wiki info');
   openSheet({title:es?'Información wiki de toda la biblioteca':'Wiki info for the entire library',body:h('div',{class:'form'},h('p',{class:'hint'},es?'Busca una ficha de Wikipedia para cada juego, libro, película y álbum.':'Find a Wikipedia reference sheet for every game, book, film, and album.'),run,status),size:'small'});
  }},es?'Wiki':'Wiki info');
 }
 let active=lastLibraryTab(),data={books:[],films:[],albums:[],shelvesByKind:{books:[],films:[],albums:[]}},shelfMode=true,page=null,dirty=false,query='',statusFilter='all',sortBy='default',pendingSearch=null;
 function activate(kind){
  active=kind;
  try{sessionStorage.setItem(LAST_LIBRARY_TAB,kind);}catch{}
 }
  const categoryUi=Object.fromEntries(KINDS.map(kind=>[kind,{page:null,query:'',statusFilter:'all',shelfMode:true,sortBy:'default'}]));
  const bookSpreads=new Map(),interiorDownloadJobs=new Map();
 // Retain actual DOM nodes and decoded image resources when changing categories.
 const cachedViews=new Map(),warmedCovers=new Map();
 let mountedKind=null,headerNode=null;
 function warmArtwork(){
  if(typeof Image==='undefined')return;
  for(const kind of KINDS)for(const row of list(kind).slice(0,10)){
   const src=[covers.source(row),...(Array.isArray(row.coverAlternates)?row.coverAlternates:[])]
    .find(value=>typeof value==='string'&&/^(https:\/\/|data:image\/)/i.test(value));
   if(!src||warmedCovers.has(src))continue;
   const img=new Image();img.decoding='async';img.src=src;
   if(typeof img.decode==='function')void img.decode().catch(()=>{});
   warmedCovers.set(src,img);
   if(warmedCovers.size>30)warmedCovers.delete(warmedCovers.keys().next().value);
  }
 }
 window.addEventListener('tracker-search-open',event=>{
  if((event.detail?.target==='library'||event.detail?.target==='games')&&['game','books','films','albums'].includes(event.detail.kind))
   pendingSearch={kind:event.detail.kind,id:event.detail.id};
 });
 const list=kind=>data[kind]||[];
 function normalizeData(val){
  const next=val&&typeof val==='object'?{...val}:{};
  next.deletedItems={...val?.deletedItems};
  for(const kind of KINDS){
   next.deletedItems[kind]=Array.isArray(val?.deletedItems?.[kind])
    ?[...new Set(val.deletedItems[kind].filter(id=>typeof id==='string'&&id.trim()))]:[];
   const deleted=new Set(next.deletedItems[kind]);
   next[kind]=(Array.isArray(val?.[kind])?val[kind]:[]).filter(row=>!deleted.has(row?.id));
  }
  next.shelvesByKind={...val?.shelvesByKind};
  for(const kind of KINDS)
   next.shelvesByKind[kind]=Array.isArray(val?.shelvesByKind?.[kind])
    ?[...new Set(val.shelvesByKind[kind].filter(x=>typeof x==='string'&&x.trim()).map(x=>x.trim().slice(0,60)))]:[];
  return next;
 }
 async function refreshCollection(){
  const next=normalizeData(await store.getSetting(KEY));
  const coverChanged=await covers.prime(allRows(next));
  if(JSON.stringify(next)===JSON.stringify(data)&&!coverChanged)return false;
  data=next;cachedViews.clear();warmArtwork();return true;
 }
 const jthmMigrationKey='media-migration:jthm-replacement-v1';
 const jthmTitle=title=>String(title||'').toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
 async function migrateJohnnyHomicidalManiac(){
  if(await store.meta.get(jthmMigrationKey))return false;
  const current=normalizeData(await store.getSetting(KEY));
  const matches=current.books.filter(row=>['johnny the homicidal maniac','jthm'].includes(jthmTitle(row.title)));
  if(matches.length!==1)return false;
  const original=matches[0],replacementId=uuid();
  const oldCloudKey=syncedPagesKey(original.id),newCloudKey=syncedPagesKey(replacementId);
  const oldLocalKey=localPagesKey(original.id),newLocalKey=localPagesKey(replacementId);
  const cloudPages=await store.getSetting(oldCloudKey,null);
  const localPages=await store.meta.get(oldLocalKey);
  let committed=false;
  try{
   if(cloudPages!==null)await store.setSetting(newCloudKey,cloudPages);
   if(localPages!==undefined)await store.meta.set(newLocalKey,localPages);
   await store.updateSetting(KEY,raw=>{
    const draft=normalizeData(raw),index=draft.books.findIndex(row=>row.id===original.id);
    if(index<0)throw Error('The original JTHM record changed before migration.');
    draft.books[index]={...draft.books[index],id:replacementId};
    return draft;
   });
   committed=true;
   await store.meta.set(jthmMigrationKey,{originalId:original.id,replacementId,migratedAt:new Date().toISOString()});
   await store.remove('settings',oldCloudKey);
   await store.meta.delete(oldLocalKey);
   return true;
  }catch(error){
   if(!committed){
    if(cloudPages!==null)await store.remove('settings',newCloudKey).catch(()=>{});
    if(localPages!==undefined)await store.meta.delete(newLocalKey).catch(()=>{});
   }
   throw error;
  }
 }
 const shelfNames=kind=>libraryShelfNames(data,kind);
 async function load(){
  await refreshCollection();
  if(await migrateJohnnyHomicidalManiac())await refreshCollection();
  await games.mount();render();
 }
 // Read and update the latest settings value INSIDE the store's serialized write.
 // This prevents an old screen snapshot overwriting a fresh rating, journal or shelf.
 async function commit(mutator){
  const next=await store.updateSetting(KEY,raw=>{
   const draft=normalizeData(raw);
   mutator(draft);
   return draft;
  },{books:[],films:[],albums:[]});
  data=normalizeData(next);
  await covers.prime(allRows(data));
  cachedViews.clear();warmArtwork();
  return data;
 }
 const localPagesKey=id=>'media-inner-pages:v1:'+id;
 const syncedPagesKey=id=>'media-inner-pages:cloud:v1:'+id;
 const validPage=page=>page&&typeof page.src==='string'&&(
  (/^data:image\/(?:webp|png|jpeg);base64,/.test(page.src)&&page.src.length<=520000)||
  (/^https:\/\//i.test(page.src)&&page.src.length<=2048)
 );
 async function compactInteriorPayload(payload){
  if(!payload?.base64||!['image/jpeg','image/png','image/webp'].includes(payload.mime))
   throw Error('Downloaded interior image is not a supported format.');
  const binary=atob(payload.base64),bytes=new Uint8Array(binary.length);
  for(let i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i);
  const bitmap=await createImageBitmap(new Blob([bytes],{type:payload.mime}));
  try{
   let scale=Math.min(1,1100/Math.max(bitmap.width,bitmap.height));
   for(let attempt=0;attempt<10;attempt++){
    const canvas=document.createElement('canvas');
    canvas.width=Math.max(1,Math.round(bitmap.width*scale));
    canvas.height=Math.max(1,Math.round(bitmap.height*scale));
    const ctx=canvas.getContext('2d');if(!ctx)throw Error('Image conversion is unavailable.');
    ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/webp',Math.max(.38,.8-attempt*.045)));
    if(blob&&blob.size<=380*1024){
     return await new Promise((resolve,reject)=>{
      const reader=new FileReader();reader.onload=()=>resolve(String(reader.result||''));
      reader.onerror=reject;reader.readAsDataURL(blob);
     });
    }
    scale*=.84;
   }
   throw Error('Interior image could not be compressed below the sync limit.');
  }finally{bitmap.close?.();}
 }
 const pagesFor=async (id,maxPages=8,onPreview=null)=>{
  if(!id)return [];
  const [synced,local]=await Promise.all([
   store.getSetting(syncedPagesKey(id),[]),store.meta.get(localPagesKey(id))
  ]);
  let cloudPages=Array.isArray(synced)?synced.filter(validPage).map(page=>({...page,cloud:true})):[];
  const merged=cloud=>[...cloud,...(Array.isArray(local)?local.filter(validPage).map(page=>({...page,cloud:false})):[])].slice(0,maxPages);
  if(cloudPages.some(page=>/^https:\/\//i.test(page.src)))onPreview?.(merged(cloudPages));
  if(client?.functions?.invoke){
   cloudPages=await Promise.all(cloudPages.map(async page=>{
    if(!/^https:\/\//i.test(page.src))return page;
    const jobKey=JSON.stringify([id,page.id,page.src]);
    if(interiorDownloadJobs.has(jobKey))return interiorDownloadJobs.get(jobKey);
    const job=(async()=>{
     try{
      const result=await client.functions.invoke('cover-import',{body:{url:page.src}});
      if(result.error)throw result.error;
      if(result.data?.error)throw Error(result.data.error);
      const src=await compactInteriorPayload(result.data);
      await store.updateSetting(syncedPagesKey(id),current=>
       (Array.isArray(current)?current:[]).map(item=>item.id===page.id&&item.src===page.src?{...item,src}:item),[]);
      return {...page,src};
     }catch(error){console.warn('Interior page download deferred:',page.id,error);return page;}
     finally{interiorDownloadJobs.delete(jobKey);}
    })();
    interiorDownloadJobs.set(jobKey,job);
    return job;
   }));
  }
  return merged(cloudPages);
 };
 async function convertInteriorImage(file){
  if(!['image/jpeg','image/png','image/webp'].includes(file?.type)||file.size>8*1024*1024)
   throw Error(language()==='es'?'Usa PNG, JPG o WebP de menos de 8 MB.':'Use PNG, JPG or WebP under 8 MB.');
  return new Promise((resolve,reject)=>{
   const blob=URL.createObjectURL(file),img=new Image();
   const release=()=>URL.revokeObjectURL(blob);
   img.onerror=()=>{release();reject(Error('Cannot read this image.'));};
   img.onload=()=>{
    try{
     const scale=Math.min(1,1100/Math.max(img.naturalWidth||1,img.naturalHeight||1));
     const canvas=document.createElement('canvas');
     canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));
     canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));
     const ctx=canvas.getContext('2d');
     if(!ctx)throw Error('Image conversion unavailable.');
     ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);
     ctx.drawImage(img,0,0,canvas.width,canvas.height);
     const src=encodeInteriorCanvas(canvas);
     resolve({id:uuid(),src,caption:''});
    }catch(e){reject(e);}finally{release();}
   };
   img.src=blob;
  });
 }
 function cover(row,{eager=false}={}){
  const kind=active==='books'?(row.mediaType==='comic'?'comic':'books'):active==='films'?(row.mediaType==='series'?'series':'films'):'albums';
  const fallback=()=>h('span',{class:'game-placeholder media-cover-placeholder','aria-hidden':'true'},
   mediaIcon(kind,row.title),h('span',{class:'media-cover-caption'},row.title));
  const sources=[covers.source(row),...(Array.isArray(row.coverAlternates)?row.coverAlternates:[])]
   .filter(url=>typeof url==='string'&&/^(https:\/\/|data:image\/)/i.test(url));
  if(!sources.length)return fallback();
  let index=0;
  return h('img',{src:sources[0],alt:row.title,loading:eager?'eager':'lazy',decoding:eager?'sync':'async',referrerpolicy:'no-referrer',
   onerror:e=>{
    index++;
    if(index<sources.length)e.currentTarget.src=sources[index];
    else e.currentTarget.replaceWith(fallback());
   }});
 }
 async function closePageFromHistory(){if(dirty&&!await confirmDialog({title:language()==='es'?'¿Descartar cambios?':'Discard changes?',message:language()==='es'?'Los cambios no guardados se perderán.':'Unsaved changes will be lost.',confirmLabel:language()==='es'?'Descartar':'Discard',danger:true})){history.pushState({...history.state,trackerLibraryPage:'media'},'');return;}dirty=false;page=null;render();}
 window.addEventListener('popstate',event=>{if(page&&event.state?.trackerLibraryPage!=='media')void closePageFromHistory();});
 async function back(){if(history.state?.trackerLibraryPage==='media'){history.back();return;}await closePageFromHistory();}
 function show(entry=null,editing=false){if(!page)history.pushState({...history.state,trackerLibraryPage:'media'},'');page={entry,editing};render();}
 function edit(entry){if(!page)history.pushState({...history.state,trackerLibraryPage:'media'},'');page={entry,editing:true};render();}
 function caseArt(row){
  const book=active==='books',vinyl=active==='albums',comic=book&&row.mediaType==='comic';
  const media=book?h('div',{class:'media-book-pages',role:'group','aria-label':row.title+' interior preview'},
    h('span',{class:'media-page-flip'}),
    h('span',{class:'media-page-flip second'},h('span',{class:'media-mini-left'})),
    comic?h('span',{class:'media-comic-panel'}):null,
    h('span',{class:'media-mini-right'})):
   vinyl?h('div',{class:'media-vinyl-record','aria-hidden':'true'},
    h('span',{class:'media-vinyl-label'},mediaIcon('albums',row.title))):
   h('div',{class:'media-case-disc','aria-hidden':'true'});
  const casing=h('div',{class:`media-case media-case-${active} ${comic?'media-case-comic':''}`,
    style:`--media-art-accent:${mediaAccent(row.title)}`},
    book?h('span',{class:'media-book-spine','aria-hidden':'true'}):null,
    media,h('div',{class:'media-case-front'},cover(row,{eager:true})));
  const replay=h('button',{class:'btn small media-replay',type:'button',onclick:()=>{
    const parts=casing.querySelectorAll('.media-case-front,.media-page-flip,.media-comic-panel,.media-vinyl-record,.media-case-disc');
    parts.forEach(node=>{node.style.animation='none';});
    void casing.offsetWidth;
    parts.forEach(node=>node.style.removeProperty('animation'));
   }},L().replay);
  return h('div',{class:'media-case-stage'},casing,replay);
 }
 function albumSongPanel(album){
  const panel=h('section',{class:'album-song-panel game-journal'});
  const status=h('p',{class:'hint',role:'status','aria-live':'polite'});
  const entries=h('div',{class:'album-song-list'}),available=h('div',{class:'album-song-link'});
  if(!music){replace(panel,h('h3',{},language()==='es'?'Canciones del álbum':'Album songs'),h('p',{class:'hint'},language()==='es'?'Inicia sesión para subir y escuchar canciones privadas desde la nube.':'Sign in to upload and stream private songs from your cloud account.'));return panel;}
  const chooser=h('input',{type:'file',multiple:true,accept:'audio/*,.mp3,.m4a,.aac,.ogg,.opus,.wav,.flac,.webm'});
  const upload=h('button',{class:'btn primary small',type:'button'},language()==='es'?'Subir al álbum':'Upload to album');
  async function refresh(){
   try{
    const songs=await music.list();
    if(active!=='albums'||page?.entry?.id!==album.id)return;
    const linked=songs.filter(song=>song.albumId===album.id),unlinked=songs.filter(song=>!song.albumId&&!song.deletionPending);
    const songRows=linked.length?linked.map(song=>h('div',{class:'album-song-row'},
       h('button',{class:'btn small ghost',type:'button',onclick:()=>audioPlayer?.playCloud(song)},'▶ '+song.name),
       h('button',{class:'btn small ghost',type:'button',onclick:async()=>{try{await music.assignAlbum(song,null);await refresh();void audioPlayer?.refreshCloud();}catch(error){status.textContent=error.message;}}},language()==='es'?'Desvincular':'Unlink'))):[
       h('p',{class:'hint'},language()==='es'?'Aún no hay canciones en este álbum.':'No songs attached to this album yet.')];
    replace(entries,...songRows);
    replace(available,...(unlinked.length?[h('select',{'aria-label':language()==='es'?'Canción existente':'Existing cloud song'},unlinked.map(song=>h('option',{value:song.id},song.name))),h('button',{class:'btn small',type:'button',onclick:async()=>{
      const select=available.querySelector('select'),song=unlinked.find(entry=>entry.id===select?.value);
      if(!song)return;
      try{await music.assignAlbum(song,album.id);await refresh();void audioPlayer?.refreshCloud();}catch(error){status.textContent=error.message;}
     }},language()==='es'?'Vincular canción':'Link song')]:[]));
   }catch(error){status.textContent=error.message||'Could not load cloud songs.';}
  }
  upload.onclick=async()=>{
   const files=[...chooser.files||[]];if(!files.length){status.textContent=language()==='es'?'Elige canciones primero.':'Choose songs first.';return;}
   upload.disabled=true;let added=0;
   try{for(const file of files){status.textContent=(language()==='es'?'Subiendo ':'Uploading ')+file.name;await music.upload(file,{albumId:album.id});added++;}
    chooser.value='';status.textContent=(language()==='es'?'Canciones subidas: ':'Songs uploaded: ')+added;
   }catch(error){status.textContent=(added?added+' saved. ':'')+(error.message||'Upload failed.');}
   finally{upload.disabled=false;await refresh();void audioPlayer?.refreshCloud();}
  };
  replace(panel,h('h3',{},language()==='es'?'Canciones del álbum':'Album songs'),h('p',{class:'hint'},language()==='es'?'Archivos privados en Supabase, disponibles en tus dispositivos con sesión iniciada. Hasta 25 MB por canción.':'Private Supabase files playable on your signed-in devices. 25 MB per song.'),h('div',{class:'inline-actions'},chooser,upload),status,entries,available);
  void refresh();return panel;
 }
 function albumTracklistPanel(row){
  const panel=h('section',{class:'album-tracklist game-journal'});
  const tracks=Array.isArray(row.tracklist)?row.tracklist:[];
  const progress=h('p',{class:'album-tracklist-progress',role:'status','aria-live':'polite'});
  const list=h('ol',{class:'album-tracklist-list'});
  const drawProgress=()=>{
   const done=tracks.filter(track=>track.completed).length;
   progress.textContent=(language()==='es'?'Escuchadas: ':'Listened: ')+done+' / '+tracks.length;
  };
  const persist=async(mutator)=>{
   try{
    await commit(draft=>{
     const saved=draft.albums.find(item=>item.id===row.id);
     if(!saved)throw Error('Album was removed on another screen.');
     if(!Array.isArray(saved.tracklist))saved.tracklist=[];
     mutator(saved.tracklist);
    });
    const saved=data.albums.find(item=>item.id===row.id);
    if(saved){row.tracklist=saved.tracklist;page.entry=saved;}
    drawProgress();
   }catch(error){
    console.error('Could not save track progress',error);
    toast(language()==='es'?'No se pudo guardar el progreso.':'Could not save track progress.');
   }
  };
  replace(list,...tracks.map((track,index)=>{
   const trackId=track.id||String(index);
   let trackRow;
   const check=h('input',{type:'checkbox',checked:!!track.completed,'aria-label':
    (language()==='es'?'Escuchada: ':'Listened: ')+track.title,
    onchange:async event=>{
     const completed=event.currentTarget.checked;
     track.completed=completed;
     trackRow?.classList.toggle('is-complete',completed);
     await persist(rows=>{
      const target=rows.find(item=>item.id===trackId)||rows[index];
      if(target)target.completed=completed;
     });
    }});
   const rating=mediaStarRating(track.rating,{editable:true,
    label:(language()==='es'?'Calificación de ':'Rating for ')+track.title});
   const save=h('button',{class:'btn small album-track-rating-save',type:'button',
    onclick:async()=>{
     const value=rating.getValue();
     if(value!==null&&(!Number.isFinite(value)||value<0||value>10||
       Math.abs(value*10-Math.round(value*10))>1e-8)){
      toast(language()==='es'?'Usa de 0 a 10 en pasos de 0,1.':'Use 0–10 in 0.1 steps.');
      return;
     }
     save.disabled=true;
     await persist(rows=>{
      const target=rows.find(item=>item.id===trackId)||rows[index];
      if(target)target.rating=value;
     });
     track.rating=value;
     save.disabled=false;
    }},language()==='es'?'Guardar':'Save');
   trackRow=h('li',{class:'album-track-row'+(track.completed?' is-complete':'')},
    h('label',{class:'album-track-check'},check,h('span',{class:'album-track-title'},track.title)),
    h('div',{class:'album-track-rating'},rating.el,save));
   return trackRow;
  }));
  drawProgress();
  replace(panel,h('div',{class:'album-tracklist-head'},h('h3',{},language()==='es'?'Lista de canciones':'Tracklist'),progress),
   tracks.length?list:h('p',{class:'hint'},language()==='es'?'No hay canciones añadidas todavía.':'No tracks added yet.'));
  return panel;
 }
 function renderDetail(row){
  const kind=active,stage=caseArt(row);
  const journal=h('textarea',{rows:3,maxlength:5000,placeholder:language()==='es'?'Una nota de hoy...':'A note from today...'});
  const journalPanel=h('div',{class:'game-journal'},h('h3',{},L().journal),journal,
   h('button',{class:'btn small',type:'button',onclick:async()=>{
    const note=journal.value.trim();if(!note)return;
    try{
     await commit(draft=>{
      const saved=draft[kind].find(x=>x.id===row.id);
      if(!saved)throw Error('Media entry was deleted on another screen.');
      saved.journal=[{id:uuid(),date:new Date().toISOString(),text:clamp(note,5000)},...(saved.journal||[])];
     });
     show(data[kind].find(x=>x.id===row.id));
    }catch(error){console.warn('Could not save media journal',error);toast(language()==='es'?'No se pudo guardar la nota.':'Could not save note.');}
   }},L().entry),
   ...(row.journal||[]).map(e=>h('p',{class:'game-journal-entry'},h('small',{},new Date(e.date).toLocaleDateString()),' ',e.text)));
  const interiorGrid=kind==='books'?h('div',{class:'media-inner-gallery'}):null;
  const interiorGallery=kind==='books'?h('section',{class:'media-interiors'},
   h('h3',{},language()==='es'?'Páginas interiores':'Interior pages'),
   h('p',{class:'media-inner-privacy'},language()==='es'?'Dos imágenes independientes, guardadas y sincronizadas con tu biblioteca.':'Two independent interior images, saved and synced with your library.'),
   interiorGrid):null;
  if(kind==='books'){
   const casing=stage.querySelector('.media-case-books');
   const left=casing.querySelector('.media-mini-left'),right=casing.querySelector('.media-mini-right');
   const previous=h('button',{class:'btn small',type:'button'},language()==='es'?'Anterior':'Previous');
   const next=h('button',{class:'btn small',type:'button'},language()==='es'?'Siguiente':'Next');
   const counter=h('small',{class:'media-inner-counter'});
   const controls=h('div',{class:'media-interior-controls media-mini-controls'},previous,counter,next);
   stage.append(controls);
   let pages=[],index=bookSpreads.get(row.id)||0;
   const draw=()=>{
    index=Math.max(0,Math.min(index,Math.max(0,pages.length-1)));
    bookSpreads.set(row.id,index);
    const visible=pages.slice(index,index+2);
    casing.classList.toggle('has-interior-art',visible.length>0);
    const miniImage=(item,n)=>item?h('img',{
     src:item.src,alt:item.caption||`${row.title}, interior page ${index+n+1}`,
     title:item.caption||`${row.title}, page ${index+n+1}`,loading:'eager'}):null;
    replace(left,miniImage(visible[0],0));
    replace(right,miniImage(visible[1],1));
    previous.disabled=index===0;next.disabled=index+2>=pages.length;
    counter.textContent=pages.length?`${index+1}–${Math.min(index+2,pages.length)} / ${pages.length}`:'0 / 0';
    controls.hidden=pages.length<=2;
   };
   previous.addEventListener('click',()=>{index=Math.max(0,index-2);draw();});
   next.addEventListener('click',()=>{index=Math.min(Math.max(0,pages.length-1),index+2);draw();});
   draw();
   const displayPages=saved=>{
    const current=active==='books'&&page?.entry?.id===row.id&&stage.isConnected;
    const preserved=cachedViews.get('books')?.contains(stage)&&categoryUi.books?.page?.entry?.id===row.id;
    if(!current&&!preserved)return;
    pages=saved;draw();
    replace(interiorGrid,...(saved.length?saved.map((item,n)=>h('figure',{class:`media-inner-page-card media-inner-page-card-${n+1}`},
     h('img',{src:item.src,alt:item.caption||`${row.title}, interior image ${n+1}`,loading:'lazy',decoding:'async'}),
     h('figcaption',{},item.caption||`${language()==='es'?'Imagen interior':'Interior image'} ${n+1}`))):[
      h('p',{class:'media-inner-empty'},language()==='es'?'Aún no hay imágenes interiores. Agrega hasta dos desde Editar.':'No interior images yet. Add up to two from Edit.') ]));
   };
   pagesFor(row.id,['comic','manga'].includes(row.mediaType)?2:8,displayPages).then(displayPages)
    .catch(error=>console.warn('Could not load private book images',error));
  }
  const actions=[
   h('button',{class:'btn primary',type:'button',onclick:()=>edit(row)},L().edit),
   h('button',{class:'btn danger',type:'button',onclick:async()=>{
    if(!await confirmDialog({title:L().delete,message:row.title,confirmLabel:L().delete,danger:true}))return;
    try{
     // Keep audio available if the album is removed; unlink, never auto-delete songs.
     if(kind==='albums'&&music){const linked=(await music.list()).filter(song=>song.albumId===row.id);
      for(const song of linked)await music.assignAlbum(song,null);
      void audioPlayer?.refreshCloud();
     }
     await commit(draft=>{
      draft[kind]=draft[kind].filter(x=>x.id!==row.id);
      draft.deletedItems??={};
      draft.deletedItems[kind]=[...new Set([...(draft.deletedItems[kind]||[]),row.id])];
     });
     await cleanupCover(row.coverRef);
     if(kind==='books'){
      await store.meta.delete(localPagesKey(row.id));
      await store.remove('settings',syncedPagesKey(row.id));
     }
     dirty=false;page=null;render();
    }catch(error){console.error('Could not delete media entry',error);toast(language()==='es'?'No se pudo eliminar.':'Could not delete entry.');}
   }},L().delete)];
  const tracking=mediaEntryTracking({row,language,statusLabel:L().status,ratingLabel:L().rating,
   statusOptions:names[kind].en.map((value,index)=>[value,names[kind][language()][index]]),
   save:async(field,value)=>{
    const id=row.id;
    await commit(draft=>{
     const existing=draft[kind].find(item=>item.id===id);
     if(!existing)throw Error('Media entry no longer exists');
     existing[field]=value;
    });
    row=data[kind].find(item=>item.id===id);
    if(active===kind&&page?.entry?.id===id&&!page.editing)page.entry=row;
    return row;
   }});
  return mediaDetailLayout({
   stage,title:row.title,byline:row.creator||'—',tracking:tracking.el,
   wiki:createLibraryWiki({store,kind,row,language}),
   notes:h('p',{class:'media-notes'},row.notes||''),journal:journalPanel,actions,
   extras:kind==='albums'?[albumTracklistPanel(row),albumSongPanel(row)]:[interiorGallery],
  });
 }
 function renderEditor(row){
  const kind=active,draftId=row?.id||uuid(),es=language()==='es';
  const field=mediaEditorField;
  const title=h('input',{type:'text',maxlength:120,value:row?.title||''});
  const creator=h('input',{type:'text',maxlength:150,value:row?.creator||''});
  const genre=h('input',{type:'text',maxlength:120,value:row?.genre||'',placeholder:es?'Drama, ciencia ficción…':'Drama, science fiction…'});
  const releaseYear=h('input',{type:'number',min:1800,max:2100,step:1,value:row?.releaseYear||'',placeholder:'YYYY'});
  const notes=h('textarea',{rows:4,maxlength:10000},row?.notes||'');
  const coverUrl=h('input',{type:'url',value:row?.cover?.startsWith('https:')?row.cover:'',placeholder:'https://'});
  const upload=h('input',{type:'file',accept:'image/png,image/jpeg,image/webp'});
  const rating=mediaStarRating(row?.rating,{editable:true,label:L().rating,onChange:()=>{dirty=true;}});
  const status=h('select',{},names[kind].en.map((name,i)=>
   h('option',{value:name,selected:(row?.status||names[kind].en[0])===name},names[kind][language()][i])));
  const shelf=h('input',{type:'text',maxlength:60,value:row?.shelf||shelfNames(kind).at(-1)||'Collection'});
  const choices=kind==='books'?[['book','Book','Libro'],['comic','Comic book','Cómic'],['manga','Manga','Manga']]:
   kind==='films'?[['film','Film','Película'],['series','TV series','Serie de TV'],['anime','Anime','Anime']]:
   [['vinyl','Vinyl record','Disco de vinilo'],['digital','Digital album','Álbum digital']];
  const mediaType=h('select',{},choices.map(([value,en,es])=>
   h('option',{value,selected:(row?.mediaType||choices[0][0])===value},language()==='es'?es:en)));
  const error=h('p',{class:'form-error library-editor-error',role:'alert'});
  const main=[field(L().name,title),field(L().creator,creator),field(es?'Género':'Genre',genre),field(es?'Año de lanzamiento':'Release year',releaseYear),
   h('div',{class:'library-editor-pair'},field(L().status,status),field(es?'Formato':'Format',mediaType)),
   field(L().shelf,shelf),h('div',{class:'media-field'},h('span',{},L().rating),rating.el)];
  const side=[field(L().notes,notes),field(L().cover,coverUrl),field(es?'Subir portada':'Upload cover',upload)];
  let interiorUpload;
  let interiorPages=[],originalSyncedPages=[];
  const maxInteriorPages=()=>['comic','manga'].includes(mediaType.value)?2:8;
  const ready=kind==='books'?pagesFor(row?.id,maxInteriorPages()).then(saved=>{
   interiorPages=saved;originalSyncedPages=saved.filter(item=>item.cloud).map(({cloud,...page})=>page);
   drawPages();
  }):Promise.resolve();
  const preview=h('div',{class:'media-interior-edit-grid'});
  function drawPages(){
   replace(preview,...interiorPages.map((item,index)=>
    h('div',{class:'media-interior-edit-item'},
     h('img',{src:item.src,alt:item.caption||`Page ${index+1}`}),
     item.cloud?h('small',{class:'hint'},language()==='es'?'Sincronizada':'Synced'):null,
     h('input',{type:'text',maxlength:100,value:item.caption||'',
      placeholder:language()==='es'?'Descripción':'Caption','aria-label':`Page ${index+1} caption`,
      oninput:event=>{item.caption=clamp(event.target.value,100);dirty=true;}}),
     h('button',{class:'btn small',type:'button',onclick:()=>{
      interiorPages.splice(index,1);dirty=true;drawPages();
     }},language()==='es'?'Quitar':'Remove'))));
  }
  if(kind==='books'){
   const interiorHint=h('p',{class:'media-inner-privacy'});
   function printInteriorLimit(){
    interiorHint.textContent=es?('Hasta '+maxInteriorPages()+' imágenes. Las páginas nuevas se sincronizan al guardar.'):
     ('Up to '+maxInteriorPages()+' images. New pages sync to your library when you save.');
   }
   printInteriorLimit();
   mediaType.addEventListener('change',printInteriorLimit);
   interiorUpload=h('input',{type:'file',accept:'image/png,image/jpeg,image/webp',multiple:true,
    'aria-label':language()==='es'?'Añadir páginas interiores':'Add interior pages',
    onchange:async event=>{
     // currentTarget is cleared after the first await; keep the input reference.
     const chooser=event.currentTarget,chosen=[...chooser.files];
     if(!chosen.length)return;
     error.textContent='';
     chooser.disabled=true;saveButton.disabled=true;
     try{
      await ready;
      if(interiorPages.length+chosen.length>maxInteriorPages())
       throw Error(language()==='es'?`Máximo ${maxInteriorPages()} imágenes.`:`Maximum ${maxInteriorPages()} interior images.`);
      const images=await Promise.all(chosen.map(convertInteriorImage));
      interiorPages.push(...images);dirty=true;drawPages();
     }catch(e){error.textContent=e.message||'Could not add pages.';}
     finally{chooser.value='';chooser.disabled=false;saveButton.disabled=false;}
    }});
   side.push(h('details',{class:'library-editor-options'},
    h('summary',{},es?'Páginas interiores':'Interior pages'),
    h('div',{class:'media-interior-editor'},interiorHint,interiorUpload,preview)));
  }
  const form=mediaEditorForm({className:'media-editor',onInput:()=>{dirty=true;},main,side});
  const saveButton=h('button',{class:'btn primary',type:'button',onclick:async()=>{
   error.textContent='';
   if(!title.value.trim()){error.textContent=es?'Escribe un título.':'Enter a title.';title.focus();return;}
   const parsed=rating.getValue();
   if(parsed!==null&&(!Number.isFinite(parsed)||parsed<0||parsed>10||
       Math.abs(parsed*10-Math.round(parsed*10))>1e-8)){
    error.textContent=language()==='es'?'Usa una calificación entre 0 y 10, en pasos de 0,1.':
      'Enter a rating from 0 to 10 in steps of 0.1.';return;
   }
   let image=coverUrl.value.trim()||row?.cover||'';
   if(image&&!/^https:\/\//.test(image)&&!image.startsWith('data:image/')){
    error.textContent='HTTPS required';return;
   }
   saveButton.disabled=true;
   if(interiorUpload)interiorUpload.disabled=true;
   let prepared;
   try{
    await ready;
    if(upload.files?.length){
     const file=upload.files[0];
     if(file.size>120*1024||!['image/png','image/jpeg','image/webp'].includes(file.type))
      throw Error('PNG/JPEG/WebP, 120 KB max');
     image=await new Promise((resolve,reject)=>{
      const reader=new FileReader();
      reader.onload=()=>resolve(reader.result);reader.onerror=reject;
      reader.readAsDataURL(file);
     });
    }
    prepared=await covers.prepare(row,image);
    const input={id:draftId,title:clamp(title.value,120).trim(),
     creator:clamp(creator.value,150).trim(),genre:clamp(genre.value,120).trim(),releaseYear:releaseYear.value?Math.max(1800,Math.min(2100,Number(releaseYear.value)||0)):null,status:status.value,mediaType:mediaType.value,
     shelf:shelf.value.trim()||'Collection',rating:parsed,...prepared,
     notes:clamp(notes.value,10000)};
    await commit(draft=>{
     const records=draft[kind],index=records.findIndex(item=>item.id===draftId);
     if(index>=0)records[index]={...records[index],...input};
     else records.push({...row,...input,journal:row?.journal||[]});
     if(!draft.shelvesByKind[kind].includes(input.shelf))
      draft.shelvesByKind[kind].push(input.shelf);
    });
    if(row?.coverRef!==input.coverRef)await cleanupCover(row?.coverRef);
    if(kind==='books'){
     const pageLimit=['comic','manga'].includes(mediaType.value)?2:8;
     interiorPages=interiorPages.slice(0,pageLimit);
     const synced=interiorPages.map(({cloud,...image})=>image);
     if(JSON.stringify(synced)!==JSON.stringify(originalSyncedPages))
      await store.setSetting(syncedPagesKey(draftId),synced);
     await store.meta.delete(localPagesKey(draftId));
    }
    // Check what is actually persisted, rather than trusting an old UI object.
    const saved=normalizeData(await store.getSetting(KEY))[kind].find(item=>item.id===draftId);
    if(!saved||saved.rating!==parsed||saved.status!==input.status||
       saved.title!==input.title)throw Error('Saved entry could not be verified.');
    dirty=false;page={entry:saved,editing:false};render();toast(L().save);
   }catch(e){
    if(prepared?.coverRef!==row?.coverRef)await cleanupCover(prepared?.coverRef);
    console.error('Could not persist media edits',e);
    error.textContent=(language()==='es'?'No se guardó. ':'Not saved. ')+(e.message||'Try again.');
   }finally{saveButton.disabled=false;if(interiorUpload)interiorUpload.disabled=false;}
  }},L().save);
  return {form,saveButton,error};
 }
 function songCsvControls(){
  const es=language()==='es';
  const file=h('input',{type:'file',accept:'.csv,text/csv',hidden:true,
   'aria-label':es?'Elegir CSV de canciones':'Choose song CSV',
   onchange:async()=>{
    const selected=file.files?.[0];file.value='';
    if(!selected)return;
    try{
     if(selected.size>SONG_CSV_LIMIT)throw Error(es?'Máximo 1 MB.':'Maximum 1 MB.');
     const parsed=parseSongbridgeCsv(await selected.text());
     const current=normalizeData(await store.getSetting(KEY));
     const plan=planSongbridgeImport(current.albums,parsed,uuid),c=plan.counts;
     const summary=(es?'Canciones: ':'Songs: ')+c.songs+
      (es?' · Agregadas: ':' · Added: ')+c.added+
      (es?' · Álbumes nuevos: ':' · New albums: ')+c.newAlbums+
      (es?' · Actualizados: ':' · Updated: ')+c.updatedAlbums+
      (es?' · Duplicadas: ':' · Duplicates: ')+c.duplicates+
      (es?' · Sin álbum: ':' · Without album: ')+c.withoutAlbum;
     let sheet;
     const detail=h('div',{class:'form'},h('p',{},summary),
      c.invalid?h('p',{class:'hint'},String(c.invalid)+(es?' filas de canciones inválidas omitidas.':' invalid song rows skipped.')):null,
      h('p',{class:'hint'},es?
       'Solo se importan metadatos. No se conectan cuentas ni se sube audio. Se respetan las calificaciones, notas y estantes existentes.':
       'Track metadata only. No account connections or audio uploads. Existing ratings, notes and shelves are preserved.'),
      h('ul',{},plan.preview.map(text=>h('li',{},text))));
     const cancel=h('button',{class:'btn ghost',type:'button',onclick:()=>sheet.close()},
      es?'Cancelar':'Cancel');
     const confirm=h('button',{class:'btn primary',type:'button',disabled:!c.added,
      onclick:async()=>{
       confirm.disabled=true;
       try{
        let result;
        await commit(draft=>{
         result=planSongbridgeImport(draft.albums,parsed,uuid);
         draft.albums=result.albums;
         if(result.counts.newAlbums&&!draft.shelvesByKind.albums.includes('Imported music'))
          draft.shelvesByKind.albums.push('Imported music');
        });
        sheet.close();page=null;render();
        toast((es?'Canciones importadas: ':'Tracks imported: ')+result.counts.added);
       }catch(error){
        console.warn('Album CSV import failed',error);
        toast((es?'No se pudo importar: ':'Import failed: ')+(error.message||'Unknown error'));
        confirm.disabled=false;
       }
      }},es?'Importar metadatos':'Import metadata');
     sheet=openSheet({title:es?'Revisar CSV de canciones':'Review song CSV import',
      body:detail,footer:[cancel,confirm]});
    }catch(error){toast((es?'CSV rechazado: ':'CSV rejected: ')+error.message);}
   }});
  return h('div',{class:'inline-actions media-song-import'},
   h('button',{class:'btn small ghost',type:'button',onclick:()=>file.click()},
    es?'Importar CSV de canciones':'Import song CSV'),file,
   h('button',{class:'btn small ghost',type:'button',onclick:()=>{
    const {csv,tracks}=exportSongbridgeCsv(list('albums'));
    if(!tracks){toast(es?'No hay canciones importadas para exportar.':'No imported tracks to export.');return;}
    const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8;'}));
    const a=h('a',{href:url,download:'tracker-album-tracks.csv'});
    document.body.append(a);a.click();a.remove();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
   }},es?'Exportar canciones a CSV':'Export song CSV'),
   h('small',{class:'hint'},es?'Compatible con Songbridge; no conecta cuentas.':
    'Songbridge-compatible metadata; no account connections.'));
 }
 async function openInsightEntry(kind,id){
  if(dirty){toast(language()==='es'?'Guarda o descarta los cambios antes de abrir otro título.':'Save or discard the editor before opening another title.');return;}
  if(kind==='game'){
   if(active!=='games'&&!await games.canNavigate())return;
   if(active!=='games')categoryUi[active]={page,query,statusFilter,shelfMode,sortBy};
   activate('games');page=null;render();await games.mount();games.openById(id);return;
  }
  if(active!=='games')categoryUi[active]={page,query,statusFilter,shelfMode,sortBy};
  const latest=await store.getSetting(KEY);
  if(latest)data=normalizeData(latest);
  const row=list(kind).find(item=>item.id===id);
  if(!row)return;
  activate(kind);page={entry:row,editing:false};query='';statusFilter='all';render();
 }
 function insightsButton(){
  return h('button',{class:'btn small',type:'button',onclick:async()=>{
   if(dirty){toast(language()==='es'?'Guarda o descarta los cambios primero.':'Save or discard your edits first.');return;}
   try{
    let insightsSheet=null;
    const panel=await createLibraryInsightsPanel({store,openEntry:async(kind,id)=>{
     await openInsightEntry(kind,id);
     insightsSheet?.close();
    }});
    insightsSheet=openSheet({title:language()==='es'?'Explorar biblioteca':'Explore library',body:panel,size:'large'});
   }catch(error){toast((language()==='es'?'No se pudieron cargar las herramientas: ':'Could not load library tools: ')+(error.message||error));}
  }},language()==='es'?'Explorar':'Explore');
 }
 function bulkButton(){
  const es=language()==='es';
  return h('button',{class:'btn small',type:'button',onclick:async()=>{
   if(dirty){toast(es?'Guarda o descarta tus cambios primero.':'Save or discard your edits first.');return;}
   if(active==='games'&&!await games.canNavigate())return;
   const statuses=Object.fromEntries(KINDS.map(kind=>[kind,names[kind].en.map((name,i)=>[name,names[kind][language()][i]])]));
   statuses.games=GAME_STATUSES.map((name,i)=>[name,es?GAME_STATUS_ES[i]:name]);
   openLibraryBulkEditor({store,kind:active,labels:L(),statuses,es,onChange:async()=>{
    await games.reloadArtwork();
    if(await refreshCollection()&&active!=='games'&&!page)render();
   }});
  }},es?'Editar en lote':'Bulk edit');
 }
 function render({reuse=false}={}){
   if(mountedKind!==null&&mountedKind!==active){
    const fragment=document.createDocumentFragment();
    for(const node of [...el.childNodes])if(node!==headerNode)fragment.append(node);
    cachedViews.set(mountedKind,fragment);
   }
   const tabs=h('div',{class:'hub-tabs media-category-tabs','aria-label':L().library},
    LIBRARY_TABS.map(k=>h('button',{class:'btn small '+(active===k?'primary':''),type:'button',
     'aria-pressed':String(active===k),onclick:async()=>{
       if(k===active)return;
       if(active==='games'&&!await games.canNavigate())return;
       if(dirty&&!await confirmDialog({title:language()==='es'?'¿Descartar cambios?':'Discard changes?',message:language()==='es'?'Los cambios no guardados se perderán.':'Unsaved changes will be lost.',confirmLabel:language()==='es'?'Descartar':'Discard',danger:true}))return;
       if(active!=='games')categoryUi[active]={page:dirty?null:page,query,statusFilter,shelfMode,sortBy};
       dirty=false;activate(k);
       const saved=categoryUi[k];page=saved?.page||null;query=saved?.query||'';statusFilter=saved?.statusFilter||'all';shelfMode=saved?.shelfMode??true;sortBy=saved?.sortBy||'default';
       render({reuse:true});
       if(k!=='games'){
        try {const changed=await refreshCollection();if(active===k&&changed){
         if(page?.entry?.id){const latest=list(k).find(row=>row.id===page.entry.id);page=latest?{...page,entry:latest}:null;}
         render();
        }}catch(error){console.warn('Could not refresh media library',error);}
       }
     }},mediaIcon(k),h('span',{},L()[k]))));
   const top=h('div',{class:'panel-head media-library-header'},h('h2',{},L().library),tabs,h('div',{class:'inline-actions'},insightsButton(),coverButton(),wikiButton(),bulkButton()));
   games.el.hidden=active!=='games';
   if(reuse&&mountedKind===active&&headerNode?.parentNode===el){
    headerNode.replaceWith(top);headerNode=top;return;
   }
   if(reuse&&cachedViews.has(active)){
    const fragment=cachedViews.get(active);
    cachedViews.delete(active);
    replace(el,top,...[...fragment.childNodes]);headerNode=top;mountedKind=active;return;
   }
   headerNode=top;mountedKind=active;
   if(active==='games'){replace(el,top,games.el);return;}
   if(page){
    const entry=page.entry;
    const editor=page.editing?renderEditor(entry):null;
    const header=mediaPageHeader({
     title:entry?(editor?L().edit+': '+entry.title:entry.title):L().add+' '+L()[active],
     backLabel:editor?(language()==='es'?'Cancelar':'Cancel'):L().cancel,onBack:back,
     save:editor?.saveButton,error:editor?.error,
    });
    replace(el,top,header,h('div',{class:'game-page-body'},editor?.form||renderDetail(entry)));
    return;
   }
   const rows=list(active).filter(x=>(statusFilter==='all'||x.status===statusFilter)&&(!query||`${x.title} ${x.creator} ${x.notes||''} ${x.shelf||''}`.toLocaleLowerCase().includes(query.toLocaleLowerCase())));
   const shelves=[...new Set(rows.map(x=>x.shelf||'Collection'))];
   const header=mediaCollectionToolbar({
    kind:active,title:L()[active],count:list(active).length,
    viewLabel:shelfMode?L().grid:L().shelves,
    newShelfLabel:L().newShelf,addLabel:(language()==='es'?({books:'Agregar libro',films:'Agregar título',albums:'Agregar álbum'}[active]):({books:'Add book',films:'Add title',albums:'Add album'}[active])),
    onToggle:()=>{shelfMode=!shelfMode;render();},
    onNewShelf:async()=>{
     const kind=active,name=(await promptDialog({title:L().newShelf,maxLength:60}))?.trim().slice(0,60);
     if(!name||shelfNames(kind).some(x=>x.toLocaleLowerCase()===name.toLocaleLowerCase()))return;
     query='';statusFilter='all';shelfMode=true;
     try{
      await commit(draft=>{
       if(!draft.shelvesByKind[kind].includes(name))draft.shelvesByKind[kind].push(name);
      });
      if(active===kind&&!page)render();
     }catch(error){console.error('Could not save new media shelf',error);toast(language()==='es'?'No se pudo guardar el estante.':'Could not save shelf.');}
    },
    onAdd:()=>show(null,true)
   });
   const results=h('div',{class:'media-filter-results'});
   const dragKind=active;
   const reorderShelf=async(name,target)=>{
    await commit(draft=>Object.assign(draft,reorderLibraryShelf(draft,dragKind,name,target)));
    if(active===dragKind&&!page)updateResults();
   };
   const shelfOrder=createShelfOrder({host:results,focusRoot:el,language,reorder:reorderShelf});
   header.querySelector('.media-collection-actions').prepend(shelfManagementButton({language,kind:dragKind,getData:()=>data,
    reorder:reorderShelf,
    remove:async(name,destination)=>{
     await commit(draft=>Object.assign(draft,removeLibraryShelf(draft,dragKind,name,destination)));
     if(active===dragKind&&!page)render();
    }}),coverButton());
   const drag=createShelfDrag({host:results,language,kind:dragKind,shelves:()=>shelfNames(dragKind),
    reorder:async(id,target,shelf)=>{
     await commit(draft=>Object.assign(draft,reorderShelfItem(draft,dragKind,id,target,shelf)));
     if(active===dragKind&&!page){sortBy='default';render();}
    },
    move:async(id,to,from)=>{
     await commit(draft=>{Object.assign(draft,moveShelfItem(draft,dragKind,id,to,from));});
     if(active===dragKind&&!page)render();
    }});

   function updateResults(){
     const base=list(active).filter(x=>(statusFilter==='all'||x.status===statusFilter)&&(!query||`${x.title} ${x.creator} ${x.genre||''} ${x.notes||''} ${x.shelf||''}`.toLocaleLowerCase().includes(query.toLocaleLowerCase())));
     const filtered=sortMediaCollection(base,sortBy);
     const visibleShelves=new Set(filtered.map(x=>x.shelf||'Collection'));
     const names=shelfNames(active).filter(name=>(!query&&statusFilter==='all'&&shelfMode)||visibleShelves.has(name));
     replace(results,drag.dock,(filtered.length||(!query&&statusFilter==='all'&&shelfMode&&names.length))?h('div',{class:'game-shelves '+(!shelfMode?'game-library-grid':'')},
      names.map(name=>{
       const contents=filtered.filter(x=>(x.shelf||'Collection')===name);
       const count=list(active).filter(x=>(x.shelf||'Collection')===name).length;
       const section=h('section',{class:'game-shelf'},
        shelfHeader({icon:mediaIcon(active,name),name,kind:active,count,visible:contents.length,language,
         handle:shelfOrder.handle(name,{inline:true,disabled:names.length<2})}),
        h('div',{class:'game-cover-grid'},contents.length?contents.map(x=>{
         const button=libraryCoverButton(cover(x),x.title,()=>show(x),el,{transition:false});
         button.classList.add('media-kind-'+active);
         itemTagger.attach(button,x);
         return drag.cover(button,x,name);
        }):h('p',{class:'media-empty-shelf'},language()==='es'?'Estante vacío':'Empty shelf')),shelfMode?h('div',{class:'game-wood','aria-hidden':'true'}):null);
       return drag.target(shelfOrder.target(section,name),name);
      })):
     h('div',{class:'media-empty-state'},mediaIcon(active),h('h3',{},list(active).length?L().noResults:L().empty),
       h('p',{},list(active).length?(language()==='es'?'Prueba otro filtro.':'Try changing the search or status filter.'):
         (language()==='es'?'Añade tu primer título para empezar.':'Add a title to start your shelf.')),
       list(active).length?null:h('button',{class:'btn primary',type:'button',onclick:()=>show(null,true)},`${L().add} ${L()[active]}`)));
   }
   const es=language()==='es',statuses=names[active];
   const filters=mediaCollectionFilters({es,query,status:statusFilter,sort:sortBy,items:list(active),
    statuses:statuses.en.map((value,i)=>[value,statuses[language()][i]]),inProgress:statuses.en[1],finished:statuses.en[2],
    onQuery:value=>{query=value;updateResults();},onStatus:value=>{statusFilter=value;updateResults();},
    onSort:value=>{sortBy=value;updateResults();},creatorSort:true,extras:active==='albums'?songCsvControls():null});
   updateResults();replace(el,top,header,filters,results);
 }
 window.addEventListener('tracker-quick-capture-saved',async e=>{if(!['book','film','album'].includes(e.detail?.kind))return;const saved=await store.getSetting(KEY);if(!saved)return;for(const k of KINDS){const existing=new Set((data[k]||[]).map(x=>x.id));data[k]=[...(data[k]||[]),...(Array.isArray(saved[k])?saved[k]:[]).filter(x=>!existing.has(x.id))];}cachedViews.clear();warmArtwork();if(active!=='games'&&!page&&!el.hidden)render();});
 store.subscribe(event=>{
  if(event.type!=='change'||event.source!=='sync'||!event.tables?.includes('settings')||dirty||el.hidden||active==='games')return;
  const kind=active;
  void refreshCollection().then(changed=>{
   if(!changed||dirty||el.hidden||kind!==active)return;
   if(page?.entry?.id){const latest=list(kind).find(row=>row.id===page.entry.id);page=latest?{...page,entry:latest}:null;}
   render();
  }).catch(console.warn);
 });
 return {el,mount:load,show:async()=>{
   if(pendingSearch&&dirty){pendingSearch=null;toast(language()==='es'?'Guarda o descarta el editor antes de abrir otro elemento.':'Save or discard your edits before opening another item.');return;}
   if(pendingSearch){
    if(active==='games'&&!await games.canNavigate()){pendingSearch=null;return;}
    const {kind,id}=pendingSearch;pendingSearch=null;
    if(active!=='games')categoryUi[active]={page,query,statusFilter,shelfMode,sortBy};
    dirty=false;query='';statusFilter='all';page=null;
    if(kind==='game'){
     // This view may already be mounted when another device adds a game.
     // Reload authoritative account-scoped settings before resolving its ID.
     await games.mount();
     activate('games');render();
     games.openById(id);
     return;
    }
    const latest=await store.getSetting(KEY);
    if(latest&&typeof latest==='object'){
     data=normalizeData(latest);await covers.prime(allRows(data));cachedViews.clear();warmArtwork();
    }
    const row=data[kind]?.find(item=>item.id===id);
    if(row){activate(kind);page={entry:row,editing:false};render();return;}
   }
   // Keep an in-progress editor mounted when returning from another route.
   if(dirty&&page?.editing)return;
   const changed=await refreshCollection();
   if(changed&&page?.entry?.id){const latest=list(active).find(row=>row.id===page.entry.id);page=latest?{...page,entry:latest}:null;}
   render({reuse:!changed});
  },hide:()=>{}};
}
