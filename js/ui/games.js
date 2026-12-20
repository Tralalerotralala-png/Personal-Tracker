import { createLibraryWiki } from './library-wiki.js';
import { createShelfDrag, createShelfOrder, shelfHeader, reorderShelfItem, moveShelfItem, libraryShelfNames, reorderLibraryShelf, removeLibraryShelf, shelfManagementButton } from './shelf-drag.js';
// A small, synced personal game library. Reuses the existing settings store;
// no new database tables, dependencies or private tokens.
import { h, replace, confirmDialog, promptDialog, toast, libraryCoverButton } from './dom.js';
import { language } from './language.js';
import { uuid } from '../data/util.js';
import { sameJson } from '../data/library-sync.js';
import {createCoverStorage} from '../data/media-covers.js';
import { createItemTagger } from './item-tags.js';
import { mediaIcon, mediaCollectionToolbar, mediaDetailLayout, mediaEditorField, mediaEditorForm, mediaEntryTracking, mediaPageHeader, mediaStarRating } from './media-art.js';
import { createGameBackupPanel } from './game-backup-panel.js';
const KEY='game_library_v1';
const TEXT={en:{title:'Game Library',add:'Add game',empty:'Your shelves are empty. Add a game to begin.',shelf:'Shelf',notes:'Notes',status:'Status',platform:'Platform',cover:'Cover URL (HTTPS)',upload:'Or upload a cover (up to 120 KB)',save:'Save',delete:'Delete',lookup:'Look up cover',grid:'Grid view',wood:'Bookshelves',edit:'Edit',rating:'Rating (optional)',newShelf:'New shelf',name:'Title',cancel:'Cancel'},es:{title:'Biblioteca de juegos',add:'Agregar juego',empty:'Tus estantes están vacíos. Agrega un juego para empezar.',shelf:'Estante',notes:'Notas',status:'Estado',platform:'Plataforma',cover:'URL de portada (HTTPS)',upload:'O subir portada (máximo 120 KB)',save:'Guardar',delete:'Eliminar',lookup:'Buscar portada',grid:'Vista de cuadrícula',wood:'Estantes',edit:'Editar',rating:'Calificación (opcional)',newShelf:'Nuevo estante',name:'Título',cancel:'Cancelar'}};
const baseShelves=['Favorites','Playing','Backlog','Completed'];
const GAME_STATUSES=['Backlog','Playing','Completed','On hold','Dropped'];
const GAME_STATUS_ES=['Pendientes','Jugando','Completados','En pausa','Abandonados'];
const legacyPlatformLabels=value=>{
 const text=String(value||'').toLowerCase();
 const aliases=[['PS5',['playstation 5','ps5']],['PS4',['playstation 4','ps4']],['PS3',['playstation 3','ps3']],['PS2',['playstation 2','ps2']],['PS Vita',['ps vita','playstation vita']],['PSP',['psp','playstation portable']],['Xbox Series X|S',['xbox series']],['Xbox One',['xbox one']],['Xbox 360',['xbox 360']],['Xbox',['xbox']],['Nintendo Switch 2',['switch 2']],['Nintendo Switch',['nintendo switch','switch']],['Wii U',['wii u']],['Wii',['wii']],['GameCube',['gamecube']],['Nintendo 64',['nintendo 64','n64']],['Game Boy Advance',['game boy advance','gba']],['Nintendo DS',['nintendo ds','nds']],['Nintendo 3DS',['nintendo 3ds','3ds']],['Arcade',['arcade','neo geo']],['PC',['windows','pc','steam']]];
 return aliases.filter(([,terms])=>terms.some(term=>text.includes(term))).map(([label])=>label);
};
const GAME_PLATFORMS=['PC','Steam Deck','Xbox','Xbox 360','Xbox One','Xbox Series X|S','PlayStation','PS2','PS3','PS4','PS5','Nintendo Switch','Nintendo Switch 2','Wii','Wii U','GameCube','Nintendo 64','Game Boy','Game Boy Advance','Nintendo DS','Nintendo 3DS','NES','SNES','Sega Genesis / Mega Drive','Sega Saturn','Dreamcast','PS Vita','PSP','iOS','Android','Arcade'];
function togglePlatformChoice(event){
 const checkbox=event.currentTarget.control;
 if(event.target===checkbox)return;
 // Forward a click on the label text or padding exactly once.
 event.preventDefault();
 checkbox.focus({preventScroll:true});
 checkbox.click();
}
export function createGamesView({store,backups=null,coverButton}){
 const el=h('div',{class:'view games-view'});let state={games:[],shelves:baseShelves,customShelves:[],mode:'shelf'};let page=null;let dirty=false;let query='',gameFilter='all',gameSort='default';
 const L=()=>TEXT[language()];
 const covers=createCoverStorage(store);
 const itemTagger=createItemTagger({language,save:async(row,color)=>{
  state=await store.updateSetting(KEY,current=>({...current,games:(current?.games||[]).map(item=>item.id===row.id?{...item,tagColor:color||null}:item)}),state);
 },saveRepair:async(row,enabled)=>{
  state=await store.updateSetting(KEY,current=>({...current,games:(current?.games||[]).map(item=>item.id===row.id?{...item,coverRepair:enabled||null}:item)}),state);
 }});
 const cleanupCover=ref=>covers.cleanup(ref).catch(error=>console.warn('Cover cleanup pending',error));
 const clean=(s,n=3000)=>String(s??'').trim().slice(0,n);
 const safeUrl=s=>/^https:\/\/[^\s]+$/i.test(s||'')?s:'';
 async function load(){page=null;const saved=await store.getSetting(KEY);if(saved&&typeof saved==='object')state={...saved,games:Array.isArray(saved.games)?saved.games:[],shelves:Array.isArray(saved.shelves)?saved.shelves:baseShelves,customShelves:Array.isArray(saved.customShelves)?saved.customShelves:[],mode:saved.mode==='grid'?'grid':'shelf'};await covers.prime(state.games);render();}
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
  const surface=h('div',{class:'game-cover-art'},h('div',{class:'game-platform-overlay'}));
  updateCover(surface,game);
  return surface;
 }
 function updateCover(surface,game){
  const sources=[covers.source(game),...(Array.isArray(game.coverAlternates)?game.coverAlternates:[])]
   .filter(url=>typeof url==='string'&&/^(https:\/\/|data:image\/)/i.test(url));
  const src=sources[0]||'';
  const overlay=surface.lastElementChild;
  const current=overlay.previousElementSibling;
  if(!current||(current.getAttribute('src')||'')!==src){
   const art=src?h('img',{src,alt:game.title,loading:'lazy',referrerpolicy:'no-referrer','data-cover-index':'0',onerror:event=>{
    const img=event.currentTarget;
    const index=Number(img.dataset.coverIndex||0)+1;
    if(sources[index]){img.dataset.coverIndex=String(index);img.src=sources[index];}
    else img.replaceWith(h('span',{class:'game-placeholder media-cover-placeholder','aria-hidden':'true'},mediaIcon('games',game.title)));
   }}):
    h('span',{class:'game-placeholder media-cover-placeholder','aria-hidden':'true'},mediaIcon('games',game.title));
   if(current)current.replaceWith(art);else overlay.before(art);
  }
  const labels=Array.isArray(game.platformLabels)?game.platformLabels:[];
  overlay.hidden=!labels.length;
  if(!sameJson([...overlay.children].map(chip=>chip.textContent),labels))
   replace(overlay,labels.map(label=>h('span',{class:'game-platform-tag'},label)));
 }
 async function closePageFromHistory(){if(dirty&&!await confirmDialog({title:L().cancel,message:language()==='es'?'Se perderán los cambios no guardados.':'Discard unsaved changes?',confirmLabel:language()==='es'?'Descartar':'Discard',danger:true})){history.pushState({...history.state,trackerLibraryPage:'games'},'');return;}dirty=false;page=null;render();}
 window.addEventListener('popstate',event=>{if(page&&event.state?.trackerLibraryPage!=='games')void closePageFromHistory();});
 async function goBack(){if(history.state?.trackerLibraryPage==='games'){history.back();return;}await closePageFromHistory();}
 function showPage(body,title,{save,error}={}){
  if(!page)history.pushState({...history.state,trackerLibraryPage:'games'},'');
  const editing=Boolean(save);
  const backLabel=editing?L().cancel:language()==='es'?'Volver':'Back';
  const head=mediaPageHeader({title,backLabel,onBack:goBack,save,error});
  const content=h('div',{class:'game-page-body'},body);
  function renderPage(){if(head.parentNode!==el)replace(el,head,content);}
  page={render:renderPage,editing};renderPage();
 }
 function formatNotes(text){
  const lines=String(text||'').split(/\r?\n/);
  return h('div',{class:'game-notes media-notes'},lines.map(line=>{
   const match=line.match(/^(#{1,4})\s+(.+)$/);
   if(match)return h('h3',{},match[2]);
   const task=line.match(/^\s*[-*]\s+\[([ xX])\]\s*(.*)$/);
   if(task)return h('div',{class:'game-task'},h('span',{class:'game-task-mark'},task[1].toLowerCase()==='x'?'[x]':'[ ]'),h('span',{},task[2]));
   return h('p',{},line||' ');
  }));
 }
 function caseArt(game,reveal){
  const art=cover(game);
  const casing=h('div',{class:'media-case media-case-game'+(reveal?'':' media-case-resting'),
   'aria-label':language()==='es'?'Estuche del juego':'Game case'},
   h('div',{class:'media-case-disc','aria-hidden':'true'}),h('div',{class:'media-case-front'},art));
  const replay=h('button',{class:'btn small media-replay',type:'button',onclick:()=>{
   const parts=casing.querySelectorAll('.media-case-front,.media-case-disc');
   parts.forEach(node=>node.style.animation='none');
   casing.classList.remove('media-case-resting');
   void casing.offsetWidth;
   parts.forEach(node=>node.style.removeProperty('animation'));
  }},language()==='es'?'Repetir apertura':'Replay reveal');
  return {stage:h('div',{class:'media-case-stage'},casing,replay),update:next=>updateCover(art,next)};
 }
 function detail(game,{reveal=true,journalDraft=''}={}){
  const id=game.id;
  if (reveal&&(!game.lastOpened||Date.now()-Date.parse(game.lastOpened)>1500)) {
   const openedAt=new Date().toISOString();
   store.updateSetting(KEY,current=>({...current,games:(current?.games||[]).map(row=>row.id===id?{...row,lastOpened:openedAt}:row)}),state)
    .then(saved=>{state=saved;}).catch(()=>{});
  }
  const es=language()==='es';
  const artwork=caseArt(game,reveal);
  const edit=h('button',{class:'btn primary',type:'button',onclick:()=>editor(game)},L().edit);
  const selectedPlatformLabels=new Set(Array.isArray(game.platformLabels)?game.platformLabels:[]);
  const platformInputs=new Map(),pendingLabels=new Map();
  const labelsHeading=es?'Etiquetas de plataforma':'Platform labels';
  const platformChoices=h('div',{class:'game-platform-choices game-platform-detail-choices',
   role:'group','aria-label':labelsHeading});
  async function saveLabel(name,enabled){
    const change=Symbol(name);
    pendingLabels.set(name,change);
    try{
     state=await store.updateSetting(KEY,current=>({...current,games:(current?.games||[]).map(row=>{
      if(row.id!==id)return row;
      const selectedPlatformLabels=new Set(Array.isArray(row.platformLabels)?row.platformLabels:[]);
      if(enabled)selectedPlatformLabels.add(name);else selectedPlatformLabels.delete(name);
      return {...row,platformLabels:[...selectedPlatformLabels]};
     })}),state);
    }catch(error){
     console.warn('Platform label save failed',error);
     toast(es?'No se pudo guardar la etiqueta.':'Could not save this platform label.');
    }finally{
     if(pendingLabels.get(name)===change)pendingLabels.delete(name);
     const latest=state.games.find(row=>row.id===id);
     if(latest&&page?.entryId===id)page.refresh(latest);
    }
  }
  replace(platformChoices,GAME_PLATFORMS.map(name=>{
   const input=h('input',{type:'checkbox',checked:selectedPlatformLabels.has(name),
    onchange:event=>void saveLabel(name,event.currentTarget.checked)});
   platformInputs.set(name,input);
   return h('label',{class:'game-platform-choice',onclick:togglePlatformChoice,onmousedown:event=>{
    // Keep the menu open until the label click moves focus to its checkbox.
    if(event.button===0&&event.target!==input)event.preventDefault();
   }},input,h('span',{},name));
  }));
  const platformTrigger=h('summary',{class:'btn small'},labelsHeading);
  const platformMenu=h('details',{class:'game-platform-dropdown',
   ontoggle:()=>{
    if(!platformMenu.open)return;
    const ordered=[...platformInputs.values()].sort((a,b)=>Number(b.checked)-Number(a.checked));
    platformChoices.append(...ordered.map(input=>input.parentElement));
    platformChoices.scrollTop=0;
   },
   onkeydown:event=>{
    if(event.key!=='Escape'||!platformMenu.open)return;
    event.preventDefault();
    event.stopPropagation();
    platformMenu.open=false;
    platformTrigger.focus();
   },
   onfocusout:event=>{
    if(event.relatedTarget&&!platformMenu.contains(event.relatedTarget))platformMenu.open=false;
   }},platformTrigger,platformChoices);
  const remove=h('button',{class:'btn danger',type:'button',onclick:async()=>{
   if(backups){
    try{
     const attached=await backups.list(game.id);
     if(attached.length){
      toast(es?'Elimina primero las copias de este juego para no dejar archivos huérfanos en Supabase.':
       'Delete this game’s saved backups first to avoid orphaned Supabase files.');
      return;
     }
    }catch(error){
     console.warn('Could not check game backups',error);
     toast(es?'No se pudo verificar las copias; intenta de nuevo.':'Could not verify game backups. Try again before deleting.');
     return;
    }
   }
   if(!await confirmDialog({title:L().delete,message:game.title,confirmLabel:L().delete,danger:true}))return;
   try{
    await save({...state,games:state.games.filter(row=>row.id!==id)});
    if(page?.entryId===id){page=null;render();}
    await cleanupCover(game.coverRef);
   }catch(error){
    console.warn('Could not delete game',error);
    toast(es?'No se pudo eliminar.':'Could not delete entry.');
   }
  }},L().delete);
  const journalText=h('textarea',{rows:3,maxlength:5000,placeholder:es?'Una nota de hoy...':'A note from today...'},journalDraft);
  const journalList=h('div');
  function drawJournal(entries=[]){
   const ordered=[...entries].sort((a,b)=>String(b.date).localeCompare(String(a.date)));
   replace(journalList,ordered.map(entry=>h('p',{class:'game-journal-entry'},
    h('small',{},new Date(entry.date).toLocaleDateString()),' ',entry.text)));
  }
  drawJournal(game.journal);
  const addNote=h('button',{class:'btn small',type:'button',onclick:async()=>{
   const draft=journalText.value,text=draft.trim().slice(0,5000);
   if(!text)return;
   const entry={id:uuid(),date:new Date().toISOString(),text};
   addNote.disabled=true;
   try{
    state=await store.updateSetting(KEY,current=>({...current,games:(current?.games||[]).map(row=>
     row.id===id?{...row,journal:[entry,...(row.journal||[])]}:row)}),state);
    if(journalText.value===draft)journalText.value='';
    const latest=state.games.find(row=>row.id===id);
    if(latest&&page?.entryId===id)page.refresh(latest);
   }catch(error){
    console.warn('Could not save game journal',error);
    toast(es?'No se pudo guardar la nota.':'Could not save note.');
   }finally{addNote.disabled=false;}
  }},es?'Agregar nota':'Add note');
  const journal=h('div',{class:'game-journal'},h('h3',{},es?'Diario personal':'Personal journal'),journalText,addNote,journalList);
  const tracking=mediaEntryTracking({row:game,language,statusLabel:L().status,ratingLabel:es?'Calificación':'Rating',
   statusOptions:GAME_STATUSES.map((name,index)=>[name,es?GAME_STATUS_ES[index]:name]),
   save:async(field,value)=>{
    state=await store.updateSetting(KEY,current=>{
     if(!current?.games?.some(row=>row.id===id))throw Error('Game no longer exists');
     return {...current,games:current.games.map(row=>row.id===id?{...row,[field]:value}:row)};
    },state);
    const saved=state.games.find(row=>row.id===id);
    if(page?.entryId===id)page.refresh(saved);
    return saved;
   }});
  const layout=mediaDetailLayout({
   stage:artwork.stage,title:game.title,byline:`${L().platform}: ${game.platform||'—'}`,
   bylineControl:platformMenu,
   tracking:tracking.el,
   wiki:createLibraryWiki({store,kind:'games',row:game,language}),
   notes:formatNotes(game.notes||''),journal,actions:[edit,remove],
   extras:[createGameBackupPanel({backups,gameId:id})],
  });
  layout.addEventListener('pointerdown',event=>{
   if(platformMenu.open&&!platformMenu.contains(event.target))platformMenu.open=false;
  });
  function refresh(next){
   const summary=row=>[row.title,row.platform,row.notes,row.wikiUrl];
   if(!sameJson(summary(game),summary(next))){
    detail(next,{reveal:false,journalDraft:journalText.value});
    return;
   }
   if(!sameJson(game.journal,next.journal))drawJournal(next.journal);
   game=next;
   tracking.refresh(game);
   artwork.update(game);
   const labels=new Set(Array.isArray(game.platformLabels)?game.platformLabels:[]);
   for(const [name,input] of platformInputs)if(!pendingLabels.has(name))input.checked=labels.has(name);
  }
  showPage(layout,game.title);
  page.entryId=id;
  page.refresh=refresh;
 }
 function editor(existing=null){
  const es=language()==='es';
  const field=mediaEditorField;
  const title=h('input',{type:'text',maxlength:120,value:existing?.title||'',required:true});
  const notes=h('textarea',{rows:4,maxlength:10000},existing?.notes||'');
  const genre=h('input',{type:'text',maxlength:120,value:existing?.genre||'',placeholder:es?'Acción, terror…':'Action, horror…'});
  const releaseYear=h('input',{type:'number',min:1800,max:2100,step:1,value:existing?.releaseYear||'',placeholder:'YYYY'});
  const coverUrl=h('input',{type:'url',placeholder:'https://…',value:existing?.cover?.startsWith('https:')?existing.cover:''});
  const upload=h('input',{type:'file',accept:'image/png,image/jpeg,image/webp'});
  const rating=mediaStarRating(existing?.rating,{editable:true,label:L().rating,onChange:()=>{dirty=true;}});
  const selectedShelf=existing?.shelf||(state.shelves.includes('Backlog')?'Backlog':state.shelves[0]);
  const shelf=h('select',{},state.shelves.map(name=>h('option',{value:name,selected:selectedShelf===name},name)));
  const status=h('select',{},GAME_STATUSES.map(name=>
   h('option',{value:name,selected:(existing?.status||'Backlog')===name},name)));
  const error=h('p',{class:'form-error library-editor-error',role:'alert'});
  const lookupStatus=h('p',{class:'hint library-editor-lookup-status',role:'status'});

  const selectedPlatforms=new Set(Array.isArray(existing?.platformLabels)?existing.platformLabels:[]);
  const platformCount=h('small');
  function updatePlatformCount(){
   platformCount.textContent=selectedPlatforms.size?selectedPlatforms.size+(es?' seleccionadas':' selected'):'';
  }
  updatePlatformCount();
  const platformOptions=h('details',{class:'library-editor-options'},
   h('summary',{},es?'Etiquetas de plataforma':'Platform labels',platformCount),
   h('div',{class:'game-platform-choices game-editor-platform-choices'},
    GAME_PLATFORMS.map(name=>h('label',{class:'game-platform-choice',onclick:togglePlatformChoice},
     h('input',{type:'checkbox',checked:selectedPlatforms.has(name),onchange:event=>{
      if(event.target.checked)selectedPlatforms.add(name);else selectedPlatforms.delete(name);
      updatePlatformCount();dirty=true;
     }}),h('span',{},name)))));
  const lookup=h('button',{class:'btn small',type:'button',onclick:async()=>{
   const q=title.value.trim();
   if(!q){lookupStatus.textContent=es?'Escribe primero el título.':'Enter a game title first.';return;}
   lookupStatus.textContent=es?'Buscando en Wikipedia…':'Searching Wikipedia…';
   try{
    const url='https://en.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch='+encodeURIComponent(q+' video game')+
     '&gsrlimit=5&prop=pageimages&piprop=thumbnail&pithumbsize=400&format=json&origin=*';
    const response=await fetch(url);
    if(!response.ok)throw Error('Search unavailable');
    const data=await response.json();
    const match=Object.values(data.query?.pages||{}).find(candidate=>candidate.thumbnail?.source);
    if(!match){lookupStatus.textContent=es?'No se encontró una portada.':'No cover found.';return;}
    if(!lookup.isConnected)return;
    coverUrl.value=match.thumbnail.source;
    dirty=true;
    lookupStatus.textContent=(es?'Verifica esta portada: ':'Check this cover: ')+match.title;
   }catch{lookupStatus.textContent=es?'No se pudo buscar una portada.':'Cover search unavailable.';}
  }},L().lookup);
  const form=mediaEditorForm({className:'game-editor-form',onInput:()=>{dirty=true;},
   main:[field(L().name,title),field(es?'Género':'Genre',genre),field(es?'Año de lanzamiento':'Release year',releaseYear),h('div',{class:'library-editor-pair'},field(L().shelf,shelf),field(L().status,status)),
    h('div',{class:'media-field'},h('span',{},L().rating),rating.el),field(L().notes,notes)],
   side:[h('div',{class:'library-editor-cover'},field(L().cover,coverUrl),lookup),
    lookupStatus,field(L().upload,upload),platformOptions]});
  const saveButton=h('button',{class:'btn primary',type:'button',onclick:async()=>{
   error.textContent='';
   if(!title.value.trim()){
    error.textContent=es?'Escribe un título.':'Enter a title.';
    title.focus();return;
   }
   const coverAddress=coverUrl.value.trim();
   if(coverAddress&&!safeUrl(coverAddress)){
    error.textContent=es?'La URL de portada debe comenzar con HTTPS.':'Cover URL must start with HTTPS.';
    return;
   }
   const value=rating.getValue();
   if(value!==null&&(!Number.isFinite(value)||value<0||value>10||Math.abs(value*10-Math.round(value*10))>1e-8)){
    error.textContent=es?'Usa una calificación de 0 a 10, en pasos de 0,1.':'Enter a rating from 0 to 10 in steps of 0.1.';
    return;
   }
   const file=upload.files?.[0];
   if(file&&(file.size>120*1024||!['image/png','image/jpeg','image/webp'].includes(file.type))){
    error.textContent=es?'Usa un PNG, JPEG o WebP de hasta 120 KB.':'Upload a PNG, JPEG or WebP up to 120 KB.';
    return;
   }
   saveButton.disabled=true;
   let prepared;
   try{
    let image=coverAddress||existing?.cover||'';
    if(file)image=await new Promise((resolve,reject)=>{
     const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(file);
    });
    prepared=await covers.prepare(existing,image);
    const platformLabels=[...selectedPlatforms];
    const platform=existing&&sameJson(platformLabels,existing.platformLabels||[])?existing.platform:platformLabels.join(', ');
    const item={...existing,id:existing?.id||uuid(),title:clean(title.value,120),genre:clean(genre.value,120),releaseYear:releaseYear.value?Math.max(1800,Math.min(2100,Number(releaseYear.value)||0)):null,platform,platformLabels,
     notes:clean(notes.value,10000),...prepared,shelf:shelf.value,status:status.value,rating:value,
     journal:existing?.journal||[],lastOpened:existing?.lastOpened||null,showPlatformLabels:false};
    const next={...state,games:[...state.games]};
    const index=next.games.findIndex(game=>game.id===item.id);
    if(index>=0)next.games[index]=item;else next.games.push(item);
    await save(next);
    if(existing?.coverRef!==item.coverRef)await cleanupCover(existing?.coverRef);
    dirty=false;detail(state.games.find(game=>game.id===item.id)||item,{reveal:!existing});toast(L().save);
   }catch(errorCause){
    if(prepared?.coverRef!==existing?.coverRef)await cleanupCover(prepared?.coverRef);
    console.warn('Could not save game',errorCause);
    dirty=true;error.textContent=es?'No se pudo guardar el juego.':'Could not save the game.';
   }finally{saveButton.disabled=false;}
  }},L().save);
  showPage(form,existing?L().edit+': '+existing.title:L().add,{save:saveButton,error});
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
 const reorderShelf=async(name,target)=>{
   state=await store.updateSetting(KEY,raw=>reorderLibraryShelf(raw,'games',name,target),state);
   if(!page)updateResults();
 };
 header.querySelector('.media-collection-actions').prepend(shelfManagementButton({language,kind:'games',getData:()=>state,
  reorder:reorderShelf,
  remove:async(name,destination)=>{
   state=await store.updateSetting(KEY,raw=>removeLibraryShelf(raw,'games',name,destination),state);
   if(!page)render();
  }}),coverButton());
 const results=h('div',{class:'game-filter-results'});
 const shelfOrder=createShelfOrder({host:results,focusRoot:el,language,reorder:reorderShelf});
 const drag=createShelfDrag({host:results,language,kind:'games',shelves:()=>libraryShelfNames(state,'games'),
  reorder:async(id,target,shelf)=>{
   state=await store.updateSetting(KEY,raw=>reorderShelfItem(raw,'games',id,target,shelf),state);
   if(!page)render();
  },
  move:async(id,to,from)=>{
   const next=await store.updateSetting(KEY,raw=>moveShelfItem(raw,'games',id,to,from),state);
   state=next;if(!page)render();
  }});

 function updateResults(){
  const found=state.games.filter(g=>(gameFilter==='all'||g.status===gameFilter)&&(!query||`${g.title} ${g.platform} ${(Array.isArray(g.platformLabels)?g.platformLabels.join(' '):'')} ${g.genre||''} ${g.notes||''} ${g.shelf}`.toLocaleLowerCase().includes(query.toLocaleLowerCase()))).sort((a,b)=>{const year=x=>Number(x.releaseYear)||Number(String(x.title||'').match(/\b(18|19|20)\d{2}\b/)?.[0])||0;const alpha=(x,y)=>String(x.title||'').localeCompare(String(y.title||''),undefined,{sensitivity:'base'});if(gameSort==='title')return alpha(a,b);if(gameSort==='year-new')return year(b)-year(a)||alpha(a,b);if(gameSort==='year-old')return year(a)-year(b)||alpha(a,b);if(gameSort==='genre')return String(a.genre||'').localeCompare(String(b.genre||''),undefined,{sensitivity:'base'})||alpha(a,b);if(gameSort==='rating')return (Number(b.rating)||-1)-(Number(a.rating)||-1)||alpha(a,b);if(gameSort==='favorites')return Number(/favou?rites?/i.test(b.shelf||''))-Number(/favou?rites?/i.test(a.shelf||''))||alpha(a,b);return 0;});
  const visible=state.shelves.map(name=>({name,games:found.filter(g=>g.shelf===name)}))
   .filter(({name,games})=>games.length||(!query&&gameFilter==='all'&&state.customShelves?.includes(name)));
  const sections=visible.map(({name,games})=>{
   const count=state.games.filter(g=>g.shelf===name).length;
   const section=h('section',{class:'game-shelf'},
    shelfHeader({icon:mediaIcon('games',name),name,kind:'games',count,visible:games.length,language,
     handle:shelfOrder.handle(name,{inline:true,disabled:visible.length<2})}),
    h('div',{class:'game-cover-grid'},games.length?games.map(g=>{
     const card=libraryCoverButton(cover(g),g.title,()=>detail(g),el);
     const labels=Array.isArray(g.platformLabels)?g.platformLabels.filter(Boolean):[];
     const platforms=labels.length?labels.join(', '):String(g.platform||'').trim();
     const title=card.querySelector(':scope > span');
     title?.classList.add('game-book-title');
     if(platforms)card.append(h('span',{class:'game-platform-caption'},platforms));
     itemTagger.attach(card,g);
     return drag.cover(card,g,name);
    }):
     h('p',{class:'media-empty-shelf'},language()==='es'?'Estante vacío':'Empty shelf')),
    h('div',{class:'game-wood'}));
   return drag.target(shelfOrder.target(section,name),name);
  });
  replace(results,drag.dock,(found.length||(!query&&gameFilter==='all'&&state.customShelves?.length))?h('div',{class:`game-shelves ${state.mode==='grid'?'game-library-grid':''}`},sections):
    h('div',{class:'media-empty-state'},mediaIcon('games'),
      h('h3',{},state.games.length?(language()==='es'?'Sin resultados':'No matching games'):(language()==='es'?'Empieza tu colección':'Start your game collection')),
      h('p',{},state.games.length?(language()==='es'?'Prueba otro filtro.':'Try another filter.'):L().empty),
      state.games.length?null:h('button',{class:'btn primary',type:'button',onclick:()=>editor()},L().add)));
 }
 const search=h('input',{type:'search',placeholder:language()==='es'?'Buscar juegos':'Search games',value:query,'aria-label':'Search games',oninput:e=>{query=e.target.value;updateResults();}});
 const filter=h('select',{'aria-label':'Filter games by status',onchange:e=>{gameFilter=e.target.value;updateResults();}},[['all',language()==='es'?'Todos':'All statuses'],['Backlog',language()==='es'?'Pendientes':'Backlog'],['Playing',language()==='es'?'Jugando':'Playing'],['Completed',language()==='es'?'Terminados':'Completed'],['On hold',language()==='es'?'En pausa':'On hold'],['Dropped',language()==='es'?'Abandonados':'Dropped']].map(([value,title])=>h('option',{value,selected:value===gameFilter},title)));
 const sorter=h('select',{'aria-label':language()==='es'?'Ordenar':'Sort',onchange:e=>{gameSort=e.target.value;updateResults();}},[['default',language()==='es'?'Orden original':'Default order'],['title',language()==='es'?'Título A–Z':'Title A–Z'],['year-new',language()==='es'?'Año: más reciente':'Release year: newest'],['year-old',language()==='es'?'Año: más antiguo':'Release year: oldest'],['genre',language()==='es'?'Género A–Z':'Genre A–Z'],['rating',language()==='es'?'Mejor calificados':'Highest rated'],['favorites',language()==='es'?'Favoritos primero':'Favorites first']].map(([value,label])=>h('option',{value,selected:value===gameSort},label)));
 updateResults();replace(el,header,h('div',{class:'media-search-filters'},search,filter,sorter),results);
 }
 window.addEventListener('tracker-quick-capture-saved',async e=>{if(e.detail?.kind!=='game')return;const saved=await store.getSetting(KEY);if(!saved)return;const known=new Set(state.games.map(x=>x.id));state.games=[...state.games,...(Array.isArray(saved.games)?saved.games:[]).filter(x=>!known.has(x.id))];if(Array.isArray(saved.shelves))state.shelves=[...saved.shelves];if(Array.isArray(saved.customShelves))state.customShelves=[...saved.customShelves];if(!page)render();});
 async function refreshCovers(){
  if(dirty)return;
  const changed=await covers.prime(state.games);
  if(!changed||dirty)return;
  const selected=state.games.find(row=>row.id===page?.entryId);
  if(selected)page.refresh(selected);else if(!page)render();
 }
 async function refreshFromCloud(){
  const saved=await store.getSetting(KEY);
  if(!saved)return;
  state={...state,...saved};
  await covers.prime(state.games);
  if(dirty)return;
  const selected=state.games.find(row=>row.id===page?.entryId);
  if(selected)page.refresh(selected);
  else if(!page||page.entryId){page=null;render();}
 }
 store.subscribe(event=>{
  if(event.type!=='change'||event.source!=='sync'||!event.tables?.includes('settings'))return;
  if(!event.ids||event.ids.includes(KEY))void refreshFromCloud().catch(console.warn);
  else if(state.games.some(row=>event.ids.includes(row.coverRef)))void refreshCovers().catch(console.warn);
 });
 return {el,mount:load,async reloadArtwork(){state={...state,...await store.getSetting(KEY)};await covers.prime(state.games);if(!page)render();},show:()=>{if(!dirty)render();void refreshCovers().catch(console.warn);},hide:()=>{},
   async canNavigate(){if(!dirty)return true;const discard=await confirmDialog({title:L().cancel,message:language()==='es'?'Se perderán los cambios no guardados.':'Discard unsaved game changes?',confirmLabel:language()==='es'?'Descartar':'Discard',danger:true});if(discard){dirty=false;page=null;render();}return discard;},
  openById(id){
   const game=state.games.find(x=>x.id===id);
   if(!game)return false;
   page=null;dirty=false;query='';gameFilter='all';
   detail(game);
   return true;
  }};
}
