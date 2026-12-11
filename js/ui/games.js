import { createLibraryWiki } from './library-wiki.js';
import { createShelfDrag, moveShelfItem, libraryShelfNames, removeLibraryShelf, shelfManagementButton } from './shelf-drag.js';
// A small, synced personal game library. Reuses the existing settings store;
// no new database tables, dependencies or private tokens.
import { h, replace, confirmDialog, promptDialog, toast, libraryCoverButton } from './dom.js';
import { language } from './language.js';
import { uuid } from '../data/util.js';
import {createCoverStorage,isStoredCover} from '../data/media-covers.js';
import { mediaIcon, mediaCollectionToolbar, mediaStarRating } from './media-art.js';
import { createGameBackupPanel } from './game-backup-panel.js';
const KEY='game_library_v1';
const TEXT={en:{title:'Game Library',add:'Add game',empty:'Your shelves are empty. Add a game to begin.',shelf:'Shelf',notes:'Notes',status:'Status',platform:'Platform',cover:'Cover URL (HTTPS)',upload:'Or upload a cover (up to 120 KB)',save:'Save',delete:'Delete',lookup:'Look up cover',grid:'Cover grid',wood:'Bookshelves',edit:'Edit',rating:'Rating (optional)',newShelf:'New shelf',name:'Title',cancel:'Cancel'},es:{title:'Biblioteca de juegos',add:'Agregar juego',empty:'Tus estantes están vacíos. Agrega un juego para empezar.',shelf:'Estante',notes:'Notas',status:'Estado',platform:'Plataforma',cover:'URL de portada (HTTPS)',upload:'O subir portada (máximo 120 KB)',save:'Guardar',delete:'Eliminar',lookup:'Buscar portada',grid:'Cuadrícula',wood:'Estantes',edit:'Editar',rating:'Calificación (opcional)',newShelf:'Nuevo estante',name:'Título',cancel:'Cancelar'}};
const baseShelves=['Favorites','Playing','Backlog','Completed'];
const legacyPlatformLabels=value=>{
 const text=String(value||'').toLowerCase();
 const aliases=[['PS5',['playstation 5','ps5']],['PS4',['playstation 4','ps4']],['PS3',['playstation 3','ps3']],['PS2',['playstation 2','ps2']],['PS Vita',['ps vita','playstation vita']],['PSP',['psp','playstation portable']],['Xbox Series X|S',['xbox series']],['Xbox One',['xbox one']],['Xbox 360',['xbox 360']],['Xbox',['xbox']],['Nintendo Switch 2',['switch 2']],['Nintendo Switch',['nintendo switch','switch']],['Wii U',['wii u']],['Wii',['wii']],['GameCube',['gamecube']],['Nintendo 64',['nintendo 64','n64']],['Game Boy Advance',['game boy advance','gba']],['Nintendo DS',['nintendo ds','nds']],['Nintendo 3DS',['nintendo 3ds','3ds']],['Arcade',['arcade','neo geo']],['PC',['windows','pc','steam']]];
 return aliases.filter(([,terms])=>terms.some(term=>text.includes(term))).map(([label])=>label);
};
const GAME_PLATFORMS=['PC','Steam Deck','Xbox','Xbox 360','Xbox One','Xbox Series X|S','PlayStation','PS2','PS3','PS4','PS5','Nintendo Switch','Nintendo Switch 2','Wii','Wii U','GameCube','Nintendo 64','Game Boy','Game Boy Advance','Nintendo DS','Nintendo 3DS','NES','SNES','Sega Genesis / Mega Drive','Sega Saturn','Dreamcast','PS Vita','PSP','iOS','Android','Arcade'];
export function createGamesView({store,backups=null,client=null}){
 const el=h('div',{class:'view games-view'});let state={games:[],shelves:baseShelves,customShelves:[],mode:'shelf'};let page=null;let dirty=false;let query='',gameFilter='all';
 const L=()=>TEXT[language()];
 const covers=createCoverStorage(store);
 async function compactDownloadedCover(payload){
  if(!payload?.base64||!['image/jpeg','image/png','image/webp'].includes(payload.mime))
   throw Error('Downloaded file is not a supported image.');
  const binary=atob(payload.base64),bytes=new Uint8Array(binary.length);
  for(let i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i);
  const bitmap=await createImageBitmap(new Blob([bytes],{type:payload.mime}));
  try{
   let scale=Math.min(1,1400/Math.max(bitmap.width,bitmap.height));
   for(let attempt=0;attempt<9;attempt++){
    const canvas=document.createElement('canvas');
    canvas.width=Math.max(1,Math.round(bitmap.width*scale));
    canvas.height=Math.max(1,Math.round(bitmap.height*scale));
    const ctx=canvas.getContext('2d');
    if(!ctx)throw Error('Image conversion is unavailable.');
    ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/webp',Math.max(.38,.88-attempt*.07)));
    if(blob&&blob.size<=120*1024){
     return await new Promise((resolve,reject)=>{
      const reader=new FileReader();reader.onload=()=>resolve(String(reader.result||''));
      reader.onerror=reject;reader.readAsDataURL(blob);
     });
    }
    scale*=.82;
   }
   throw Error('Could not compress this cover below 120 KB.');
  }finally{bitmap.close?.();}
 }
 const coverDownloadJobs=new Map();
 const cleanupCover=ref=>covers.cleanup(ref).catch(error=>console.warn('Cover cleanup pending',error));
 async function downloadRemoteCovers(){
  const candidates=state.games.filter(game=>/^https:\/\/[^\s]+$/i.test(game.cover||'')&&/^media_cover:[a-f0-9-]{36}$/i.test(game.coverRef||''));
  const runOne=async game=>{
   if(coverDownloadJobs.has(game.id))return coverDownloadJobs.get(game.id);
   const job=(async()=>{
    try{
     const stored=await store.getSetting(game.coverRef);
     if(!isStoredCover(stored)){
      let downloaded;
      if(client?.functions?.invoke){
       try{
        const result=await client.functions.invoke('cover-import',{body:{url:game.cover}});
        if(result.error)throw result.error;
        if(result.data?.error)throw Error(result.data.error);
        downloaded=await compactDownloadedCover(result.data);
       }catch(serverError){
        console.warn('Server cover import unavailable; trying browser download:',game.title,serverError);
        downloaded=await covers.download(game.cover);
       }
      }else downloaded=await covers.download(game.cover);
      await covers.storeDownloaded(game.coverRef,downloaded);
     }
     const latest=await store.updateSetting(KEY,current=>({
      ...(current||{}),
      games:(Array.isArray(current?.games)?current.games:[]).map(row=>row.id===game.id?{...row,cover:'',coverRef:game.coverRef}:row)
     }),state);
     state=latest;
     return true;
    }catch(error){
     console.warn('Game cover download deferred:',game.title,error);
     return false;
    }finally{coverDownloadJobs.delete(game.id);}
   })();
   coverDownloadJobs.set(game.id,job);
   return job;
  };
  // Keep edge-function traffic small and reliable on both mobile and desktop.
  const results=[];
  for(let offset=0;offset<candidates.length;offset+=3)
   results.push(...await Promise.all(candidates.slice(offset,offset+3).map(runOne)));
  if(!page)render();
  else{
   const selected=state.games.find(row=>row.id===page?.entryId);
   if(selected)detail(selected);
  }
  return {downloaded:results.filter(Boolean).length,failed:results.filter(value=>!value).length,total:candidates.length};
 }
 const clean=(s,n=3000)=>String(s??'').trim().slice(0,n);
 const safeUrl=s=>/^https:\/\/[^\s]+$/i.test(s||'')?s:'';
 async function load(){page=null;const saved=await store.getSetting(KEY);if(saved&&typeof saved==='object')state={...saved,games:Array.isArray(saved.games)?saved.games:[],shelves:Array.isArray(saved.shelves)?saved.shelves:baseShelves,customShelves:Array.isArray(saved.customShelves)?saved.customShelves:[],mode:saved.mode==='grid'?'grid':'shelf'};await covers.prime(state.games);render();void downloadRemoteCovers();}
 async function save(next=state){
  const base=state;
  const saved=await store.updateSetting(KEY,current=>{
   const latest=Array.isArray(current?.games)?current.games:[];
   const before=new Map((base.games||[]).map(game=>[game.id,game]));
   const incoming=new Map((next.games||[]).map(game=>[game.id,game]));
   const removed=new Set([...before.keys()].filter(id=>!incoming.has(id)));
   const games=latest.filter(game=>!removed.has(game.id)).map(game=>{
    const updated=incoming.get(game.id);
    if(!updated)return game;
    const original=before.get(game.id);
    if(!original)return updated;
    const patch={};
    for(const [key,value] of Object.entries(updated)){
     if(JSON.stringify(value)!==JSON.stringify(original[key]))patch[key]=value;
    }
    return {...game,...patch};
   });
   for(const [id,game] of incoming)if(!before.has(id))games.push(game);
   return {
    ...(current||{}),...next,games,
    shelves:[...new Set([...(current?.shelves||base.shelves||baseShelves),...(next.shelves||[])])],
    customShelves:[...new Set([...(current?.customShelves||[]),...(next.customShelves||[])])]
   };
  },base);
  state=saved;render();return saved;
 }
 function cover(game){
  const src=covers.source(game);
  const art=src?h('img',{src,alt:game.title,loading:'lazy',referrerpolicy:'no-referrer'}):h('span',{class:'game-placeholder media-cover-placeholder','aria-hidden':'true'},mediaIcon('games',game.title));
  const labels=Array.isArray(game.platformLabels)?game.platformLabels:legacyPlatformLabels(game.platform);
  return h('div',{class:'game-cover-art',style:'position:relative;width:100%;height:100%;'},
    art,labels.length?h('div',{class:'game-platform-overlay',style:'position:absolute;left:6px;right:6px;bottom:6px;display:flex;flex-wrap:wrap;gap:3px;pointer-events:none;'},labels.map(label=>h('span',{class:'game-platform-tag',style:'background:rgba(12,16,24,.88);color:#fff;border:1px solid rgba(255,255,255,.5);border-radius:3px;padding:2px 5px;font-size:10px;font-weight:700;line-height:1.2;'},label))):null);
 }
 async function closePageFromHistory(){if(dirty&&!await confirmDialog({title:L().cancel,message:language()==='es'?'Se perderán los cambios no guardados.':'Discard unsaved changes?',confirmLabel:language()==='es'?'Descartar':'Discard',danger:true})){history.pushState({...history.state,trackerLibraryPage:'games'},'');return;}dirty=false;page=null;render();}
 window.addEventListener('popstate',event=>{if(page&&event.state?.trackerLibraryPage!=='games')void closePageFromHistory();});
 async function goBack(){if(history.state?.trackerLibraryPage==='games'){history.back();return;}await closePageFromHistory();}
 function showPage(body,title,editing=false){
  if(!page)history.pushState({...history.state,trackerLibraryPage:'games'},'');
  const back=h('button',{class:'btn small',type:'button',onclick:goBack},L().cancel);
  function renderPage(){replace(el,h('div',{class:'game-page-head'},back,h('h2',{},title)),h('section',{class:'game-page-body'},body));}
  page={render:renderPage,editing};renderPage();
 }
 function formatNotes(text){
  const lines=String(text||'').split(/\r?\n/);
  return h('div',{class:'game-notes'},lines.map(line=>{
   const match=line.match(/^(#{1,4})\s+(.+)$/);
   if(match)return h('h3',{},match[2]);
   const task=line.match(/^\s*[-*]\s+\[([ xX])\]\s*(.*)$/);
   if(task)return h('div',{class:'game-task'},h('span',{class:'game-task-mark'},task[1].toLowerCase()==='x'?'[x]':'[ ]'),h('span',{},task[2]));
   return h('p',{},line||' ');
  }));
 }
 function caseArt(game){
  const casing=h('div',{class:'media-case media-case-game','aria-label':'Game case'},
   h('div',{class:'media-case-disc','aria-hidden':'true'}),h('div',{class:'media-case-front'},cover(game)));
  const replay=h('button',{class:'btn small media-replay',type:'button',onclick:()=>{
   const parts=casing.querySelectorAll('.media-case-front,.media-case-disc');
   parts.forEach(node=>node.style.animation='none');
   void casing.offsetWidth;
   parts.forEach(node=>node.style.removeProperty('animation'));
  }},language()==='es'?'Repetir apertura':'Replay reveal');
  return h('div',{class:'media-case-stage'},casing,replay);
 }
 function detail(game){
  if (!game.lastOpened || Date.now()-Date.parse(game.lastOpened)>1500) { const openedAt=new Date().toISOString();game.lastOpened=openedAt;store.updateSetting(KEY,current=>({...current,games:(current?.games||[]).map(row=>row.id===game.id?{...row,lastOpened:openedAt}:row)}),state).then(saved=>{state=saved;}).catch(()=>{}); }
  const edit=h('button',{class:'btn primary',onclick:()=>editor(game)},L().edit);
  const selectedPlatformLabels=new Set(Array.isArray(game.platformLabels)?game.platformLabels:[]);
  const platformChoices=h('div',{class:'game-platform-choices game-platform-detail-choices'});
  replace(platformChoices,...GAME_PLATFORMS.map(name=>h('label',{class:'game-platform-choice',style:'display:flex;align-items:center;gap:7px;padding:6px 8px;border:1px solid var(--border-color,#8885);border-radius:6px;'},
   h('input',{type:'checkbox',checked:selectedPlatformLabels.has(name),onchange:async event=>{
    const enabled=event.currentTarget.checked;
    if(enabled)selectedPlatformLabels.add(name);else selectedPlatformLabels.delete(name);
    event.currentTarget.disabled=true;
    try{
     state=await store.updateSetting(KEY,current=>({...current,games:(current?.games||[]).map(row=>row.id===game.id?{...row,platformLabels:[...selectedPlatformLabels]}:row)}),state);
     const latest=state.games.find(row=>row.id===game.id);
     if(latest)detail(latest);
    }catch(error){
     if(enabled)selectedPlatformLabels.delete(name);else selectedPlatformLabels.add(name);
     event.currentTarget.checked=!enabled;event.currentTarget.disabled=false;
     toast(language()==='es'?'No se pudo guardar la etiqueta.':'Could not save this platform label.');
    }
   }}),h('span',{},name))));
  const platformLabelPanel=h('section',{class:'game-platform-label-panel game-journal'},
   h('h3',{},language()==='es'?'Etiquetas de plataforma':'Platform labels'),
   h('p',{class:'hint'},language()==='es'?'Activa cada plataforma por separado. Todas empiezan desactivadas.':'Turn each platform label on separately. All start switched off.'),
   platformChoices);
  const remove=h('button',{class:'btn small danger',onclick:async()=>{if(backups){try{const attached=await backups.list(game.id);if(attached.length){toast(language()==='es'?'Elimina primero las copias de este juego para no dejar archivos huérfanos en Supabase.':'Delete this game’s saved backups first to avoid orphaned Supabase files.');return;}}catch(err){toast(language()==='es'?'No se pudo verificar las copias; intenta de nuevo.':'Could not verify game backups. Try again before deleting.');return;}}if(!await confirmDialog({title:L().delete,message:`Delete ${game.title}?`,confirmLabel:L().delete,danger:true}))return;const next={...state,games:state.games.filter(g=>g.id!==game.id)};page=null;await save(next);await cleanupCover(game.coverRef);}},L().delete);
  const journalText=h('textarea',{rows:3,maxlength:5000,placeholder:language()==='es'?'Anota tu progreso...':'Record your progress...'});
  const journalEntries=(game.journal||[]).slice().sort((a,b)=>String(b.date).localeCompare(String(a.date)));
  const journalPanel=h('section',{class:'game-journal'},h('h3',{},language()==='es'?'Diario de juego':'Game journal'),
    journalText,h('button',{class:'btn small',onclick:async()=>{if(!journalText.value.trim())return;game.journal=[{id:uuid(),date:new Date().toISOString(),text:journalText.value.trim().slice(0,5000)},...(game.journal||[])];state=await store.updateSetting(KEY,current=>({...current,games:(current?.games||[]).map(row=>row.id===game.id?{...row,journal:game.journal}:row)}),state);detail(state.games.find(row=>row.id===game.id)||game);}},language()==='es'?'Agregar nota':'Add journal note'),
    ...journalEntries.map(x=>h('div',{class:'game-journal-entry'},h('small',{},new Date(x.date).toLocaleDateString()),h('p',{},x.text))));
  showPage(h('section',{class:'media-detail game-detail'},caseArt(game),h('div',{class:'media-detail-info'},h('h2',{},game.title),h('p',{},`${L().platform}: ${game.platform||'—'}`),platformLabelPanel,h('p',{},`${L().status}: ${game.status||'—'}`),h('div',{class:'media-rating-detail'},h('span',{},L().rating),mediaStarRating(game.rating,{label:L().rating}).el),createLibraryWiki({store,kind:'games',row:game,language}),formatNotes(game.notes||'—'),journalPanel,createGameBackupPanel({backups,gameId:game.id}),h('div',{class:'inline-actions'},edit,remove))),game.title);page.entryId=game.id;
 }
 async function editor(existing=null){const title=h('input',{type:'text',maxlength:120,value:existing?.title||'',required:true});
 const selectedPlatforms=new Set(Array.isArray(existing?.platformLabels)?existing.platformLabels:[]);
 const platformChoices=h('div',{class:'game-platform-choices',style:'display:grid;grid-template-columns:repeat(auto-fit,minmax(135px,1fr));gap:6px;'});
 function renderPlatformChoices(){
  replace(platformChoices,...GAME_PLATFORMS.map(name=>h('label',{class:'game-platform-choice',style:'display:flex;align-items:center;gap:7px;padding:5px 7px;border:1px solid var(--border-color,#8885);border-radius:6px;'},h('input',{type:'checkbox',checked:selectedPlatforms.has(name),onchange:e=>{if(e.target.checked)selectedPlatforms.add(name);else selectedPlatforms.delete(name);dirty=true;}}),h('span',{},name))));
 }
 renderPlatformChoices();
 const notes=h('textarea',{rows:6,maxlength:10000},existing?.notes||'');const coverUrl=h('input',{type:'url',placeholder:'https://…',value:existing?.cover?.startsWith('https:')?existing.cover:''});const upload=h('input',{type:'file',accept:'image/png,image/jpeg,image/webp'});const rating=mediaStarRating(existing?.rating,{editable:true,label:L().rating,onChange:()=>{dirty=true;}});const shelf=h('select',{},state.shelves.map(s=>h('option',{value:s,selected:(existing?.shelf||(state.shelves.includes('Backlog')?'Backlog':state.shelves[0]))===s},s)));const status=h('select',{},['Backlog','Playing','Completed','On hold','Dropped'].map(s=>h('option',{value:s,selected:(existing?.status||'Backlog')===s},s)));const feedback=h('p',{class:'hint'});
 const form=h('div',{class:'form game-editor-form'},h('label',{},L().name),title,h('label',{},'Platforms shown on cover (toggle any combination)'),platformChoices,h('label',{},L().shelf),shelf,h('label',{},L().status),status,h('label',{},L().rating),rating.el,h('label',{},L().cover),coverUrl,h('button',{class:'btn small',onclick:async()=>{
  const q=title.value.trim();if(!q){feedback.textContent='Enter a game title first.';return;}
  feedback.textContent='Searching Wikipedia…';try{const url=`https://en.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(q+' video game')}&gsrlimit=5&prop=pageimages&piprop=thumbnail&pithumbsize=400&format=json&origin=*`;const r=await fetch(url);if(!r.ok)throw new Error('Search unavailable');const data=await r.json();const pages=Object.values(data.query?.pages||{}).filter(p=>p.thumbnail?.source);if(!pages.length){feedback.textContent='No cover found. Paste a cover URL or upload one.';return;}const first=pages[0];coverUrl.value=first.thumbnail.source;feedback.textContent=`Found image from Wikipedia: ${first.title}. Check that it is the right cover.`;}catch{feedback.textContent='Cover search unavailable. Paste an HTTPS URL or upload an image.';}
 }},L().lookup),h('label',{},L().upload),upload,h('label',{},L().notes),notes,feedback);
 const saveButton=h('button',{class:'btn primary',type:'button',onclick:async()=>{
 if(!title.value.trim()){feedback.textContent='Title required.';return;}
 let image=existing?.cover||'';
 if(coverUrl.value.trim()){image=safeUrl(coverUrl.value.trim());if(!image){feedback.textContent='Cover URL must start with HTTPS.';return;}}
 if(upload.files?.length){const file=upload.files[0];if(file.size>120*1024||!['image/png','image/jpeg','image/webp'].includes(file.type)){feedback.textContent='Choose a PNG, JPEG or WebP smaller than 120 KB.';return;}
 image=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(file);});}
 const value=rating.getValue();
 if(value!==null&&(!Number.isFinite(value)||value<0||value>10||Math.abs(value*10-Math.round(value*10))>1e-8)){feedback.textContent='Rating must be from 0 to 10 in tenth-point steps.';return;}
 let prepared;
 try{
  prepared=await covers.prepare(existing,image);
  const item={...existing,id:existing?.id||uuid(),title:clean(title.value,120),platform:[...selectedPlatforms].join(', '),platformLabels:[...selectedPlatforms],notes:clean(notes.value,10000),...prepared,shelf:shelf.value,status:status.value,rating:value,journal:existing?.journal||[],lastOpened:existing?.lastOpened||null,showPlatformLabels:false};
  const next={...state,games:[...state.games]};const ix=next.games.findIndex(g=>g.id===item.id);if(ix>=0)next.games[ix]=item;else next.games.push(item);
  await save(next);
  if(existing?.coverRef!==item.coverRef)await cleanupCover(existing?.coverRef);
  dirty=false;detail(state.games.find(game=>game.id===item.id)||item);toast(L().save);
 }catch{if(prepared?.coverRef!==existing?.coverRef)await cleanupCover(prepared?.coverRef);dirty=true;feedback.textContent='Could not save. Try a smaller cover image.';}
 }},L().save);
 form.addEventListener('input',()=>{dirty=true;});
 showPage(h('div',{class:'game-editor-layout'},form,h('div',{class:'game-editor-actions'},saveButton)),existing?`${L().edit}: ${existing.title}`:L().add,true);

 }
 function render(){if(page){page.render();return;}
 const header=mediaCollectionToolbar({
  kind:'games',title:L().title,count:state.games.length,
  viewLabel:state.mode==='grid'?L().wood:L().grid,
  newShelfLabel:L().newShelf,addLabel:L().add,
  onToggle:()=>{state.mode=state.mode==='grid'?'shelf':'grid';void save();},
  onNewShelf:async()=>{
   const name=(await promptDialog({title:L().newShelf,maxLength:60}))?.trim().slice(0,60);
   if(!name||state.shelves.some(s=>s.toLocaleLowerCase()===name.toLocaleLowerCase()))return;
   state=await store.updateSetting(KEY,raw=>{
    const names=libraryShelfNames(raw,'games');
    if(names.some(s=>s.toLocaleLowerCase()===name.toLocaleLowerCase()))return raw;
    return {...raw,shelves:[...names,name],customShelves:[...new Set([...(raw.customShelves||[]),name])],mode:'shelf'};
   },state);render();
  },
  onAdd:()=>editor()
 });
 header.querySelector('.media-collection-actions').prepend(shelfManagementButton({language,kind:'games',getData:()=>state,
  remove:async(name,destination)=>{
   state=await store.updateSetting(KEY,raw=>removeLibraryShelf(raw,'games',name,destination),state);
   if(!page)render();
  }}));
 const results=h('div',{class:'game-filter-results'});
 const drag=createShelfDrag({host:results,language,kind:'games',shelves:()=>libraryShelfNames(state,'games'),
  move:async(id,to,from)=>{
   const next=await store.updateSetting(KEY,raw=>moveShelfItem(raw,'games',id,to,from),state);
   state=next;if(!page)render();
  }});

 function updateResults(){
  const found=state.games.filter(g=>(gameFilter==='all'||g.status===gameFilter)&&(!query||`${g.title} ${g.platform} ${g.notes||''} ${g.shelf}`.toLocaleLowerCase().includes(query.toLocaleLowerCase())));
  const sections=state.shelves.map(name=>{const games=found.filter(g=>g.shelf===name);if(!games.length&&(!state.customShelves?.includes(name)||query||gameFilter!=='all'))return null;return drag.target(h('section',{class:'game-shelf'},h('div',{class:'game-shelf-head'},mediaIcon('games',name),h('h3',{},name),h('small',{},String(games.length))),h('div',{class:'game-cover-grid'},games.length?games.map(g=>drag.cover(libraryCoverButton(cover(g),g.title,()=>detail(g),el),g,name)):h('p',{class:'media-empty-shelf'},language()==='es'?'Estante vacío':'Empty shelf')),h('div',{class:'game-wood'})),name);});
  replace(results,drag.dock,(found.length||(!query&&gameFilter==='all'&&state.customShelves?.length))?h('div',{class:`game-shelves ${state.mode==='grid'?'game-library-grid':''}`},sections):
    h('div',{class:'media-empty-state'},mediaIcon('games'),
      h('h3',{},state.games.length?(language()==='es'?'Sin resultados':'No matching games'):(language()==='es'?'Empieza tu colección':'Start your game collection')),
      h('p',{},state.games.length?(language()==='es'?'Prueba otro filtro.':'Try another filter.'):L().empty),
      state.games.length?null:h('button',{class:'btn primary',type:'button',onclick:()=>editor()},L().add)));
 }
 const search=h('input',{type:'search',placeholder:language()==='es'?'Buscar juegos':'Search games',value:query,'aria-label':'Search games',oninput:e=>{query=e.target.value;updateResults();}});
 const filter=h('select',{'aria-label':'Filter games by status',onchange:e=>{gameFilter=e.target.value;updateResults();}},[['all',language()==='es'?'Todos':'All statuses'],['Backlog',language()==='es'?'Pendientes':'Backlog'],['Playing',language()==='es'?'Jugando':'Playing'],['Completed',language()==='es'?'Terminados':'Completed'],['On hold',language()==='es'?'En pausa':'On hold'],['Dropped',language()==='es'?'Abandonados':'Dropped']].map(([value,title])=>h('option',{value,selected:value===gameFilter},title)));
 const coverRetryStatus=h('small',{class:'hint cover-retry-status',role:'status','aria-live':'polite'});
 const coverRetry=h('button',{class:'btn small ghost',type:'button',onclick:async()=>{
  coverRetry.disabled=true;coverRetryStatus.textContent=language()==='es'?'Descargando portadas…':'Downloading covers…';
  try{
   const result=await downloadRemoteCovers();
   const status=el.querySelector('.cover-retry-status')||coverRetryStatus;
   status.textContent=result.failed
    ?(language()==='es'?result.downloaded+' guardadas; '+result.failed+' pendientes.':result.downloaded+' saved; '+result.failed+' still pending.')
    :(language()==='es'?'Portadas guardadas: '+result.downloaded:'Covers saved: '+result.downloaded);
  }catch(error){console.warn('Cover retry failed',error);const status=el.querySelector('.cover-retry-status')||coverRetryStatus;status.textContent=language()==='es'?'No se pudieron descargar las portadas.':'Cover download failed.';}
  finally{coverRetry.disabled=false;}
 }},language()==='es'?'Descargar portadas':'Download missing covers');
 updateResults();replace(el,header,h('div',{class:'media-search-filters'},search,filter,coverRetry,coverRetryStatus),results);
 }
 window.addEventListener('tracker-quick-capture-saved',async e=>{if(e.detail?.kind!=='game')return;const saved=await store.getSetting(KEY);if(!saved)return;const known=new Set(state.games.map(x=>x.id));state.games=[...state.games,...(Array.isArray(saved.games)?saved.games:[]).filter(x=>!known.has(x.id))];if(Array.isArray(saved.shelves))state.shelves=[...saved.shelves];if(Array.isArray(saved.customShelves))state.customShelves=[...saved.customShelves];if(!page)render();});
 async function refreshCovers(){
  if(dirty)return;
  const changed=await covers.prime(state.games);
  if(!changed||dirty)return;
  const selected=state.games.find(row=>row.id===page?.entryId);
  if(selected)detail(selected);else if(!page)render();
  void downloadRemoteCovers();
 }
 store.subscribe(event=>{if(event.type==='change'&&event.source==='sync'&&event.tables?.includes('settings'))void refreshCovers().catch(console.warn);});
 return {el,mount:load,show:()=>{if(!dirty)render();void refreshCovers().catch(console.warn);void downloadRemoteCovers();},hide:()=>{},
   async canNavigate(){if(!dirty)return true;const discard=await confirmDialog({title:L().cancel,message:language()==='es'?'Se perderán los cambios no guardados.':'Discard unsaved game changes?',confirmLabel:language()==='es'?'Descartar':'Discard',danger:true});if(discard){dirty=false;page=null;render();}return discard;},
  openById(id){
   const game=state.games.find(x=>x.id===id);
   if(!game)return false;
   page=null;dirty=false;query='';gameFilter='all';
   detail(game);
   return true;
  }};
}
