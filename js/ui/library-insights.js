import { h, replace } from './dom.js';

const backlog = new Set(['To read','To watch','To listen','Backlog']);
const franchiseFor = row => {
  if (row.franchise) return row.franchise;
  const title = String(row.title || '');
  const rules = [
    [/resident evil|biohazard/i,'Resident Evil'],
    [/ghost in the shell|kokaku kidotai/i,'Ghost in the Shell'],
    [/patlabor/i,'Patlabor'],
    [/evangelion/i,'Neon Genesis Evangelion'],
    [/urusei yatsura/i,'Urusei Yatsura'],
    [/digimon adventure/i,'Digimon Adventure'],
    [/twin peaks/i,'Twin Peaks'],
    [/metal slug/i,'Metal Slug'],
    [/silent hill/i,'Silent Hill'],
    [/dead space/i,'Dead Space'],
    [/destroy all humans/i,'Destroy All Humans'],
    [/devil may cry/i,'Devil May Cry'],
    [/age of empires/i,'Age of Empires'],
    [/ace combat/i,'Ace Combat'],
    [/alien|aliens/i,'Alien'],
    [/amnesia/i,'Amnesia'],
    [/limp bizkit/i,'Limp Bizkit'],
    [/pink floyd/i,'Pink Floyd'],
    [/black sabbath/i,'Black Sabbath'],
    [/badbadnotgood/i,'BADBADNOTGOOD']
  ];
  return rules.find(([pattern])=>pattern.test(title))?.[1] || '';
};

export async function createLibraryInsightsPanel({store,openEntry}) {
 const [media,gamesDoc]=await Promise.all([
  store.getSetting('other_media_library_v1')||{},
  store.getSetting('game_library_v1')||{}
 ]);
 const rows=[
  ...(media.books||[]).map(row=>({...row,kind:'books'})),
  ...(media.films||[]).map(row=>({...row,kind:'films'})),
  ...(media.albums||[]).map(row=>({...row,kind:'albums'})),
  ...(gamesDoc.games||[]).map(row=>({...row,kind:'game'}))
 ];
 const root=h('div',{class:'library-insights'});
 const es=document.documentElement.lang==='es';
 const tr=(en,sp)=>es?sp:en;
 const heading=(title,description)=>h('div',{class:'library-insights-heading'},h('h2',{},title),description?h('p',{class:'hint'},description):null);
 const backButton=()=>h('button',{class:'btn small ghost',type:'button',onclick:drawHome},tr('← Explore','← Explorar'));
 const openButton=row=>h('button',{class:'btn small ghost library-insights-open',type:'button',onclick:()=>openEntry(row.kind,row.id)},tr('Open','Abrir'));
 function drawHome(){
  const groups=new Map();
  for(const row of rows){
   const creator=String(row.creator||row.artist||row.author||row.developer||'').trim();
   if(creator){
    if(!groups.has(creator))groups.set(creator,[]);
    groups.get(creator).push(row);
   }
   const studio=String(row.studio||'').trim();
   if(studio&&studio!==creator){
    if(!groups.has(studio))groups.set(studio,[]);
    groups.get(studio).push(row);
   }
  }
  const franchises=new Map();
  for(const row of rows){
   const name=franchiseFor(row);if(!name)continue;
   if(!franchises.has(name))franchises.set(name,[]);
   franchises.get(name).push(row);
  }
  const stats=['books','films','albums','game'].map(kind=>({kind,count:rows.filter(row=>row.kind===kind).length,
   finished:rows.filter(row=>row.kind===kind&&(['Finished','Watched','Listened','Completed'].includes(row.status))).length,
   active:rows.filter(row=>row.kind===kind&&(['Reading','Watching','Listening','Playing'].includes(row.status))).length}));
  const dashboard=h('section',{class:'library-insights-section'},
   heading(tr('Progress dashboard','Panel de progreso'),tr('Your full collection, across every shelf.','Tu colección completa, en todos los estantes.')),
   h('div',{class:'library-insights-stats'},...stats.map(item=>h('article',{class:'library-insights-stat'},
    h('strong',{},String(item.count)),h('span',{},({books:tr('Books','Libros'),films:tr('Films & TV','Películas y TV'),albums:tr('Albums','Álbumes'),game:tr('Games','Juegos')})[item.kind]),
    h('small',{},tr('Done: ','Terminados: ')+item.finished+' · '+tr('In progress: ','En curso: ')+item.active)))));
  const creatorsSection=h('section',{class:'library-insights-section'},heading(tr('Creators & studios','Creadores y estudios'),tr('Browse all titles by director, author, artist, or studio.','Explora por director, autor, artista o estudio.')),
   h('div',{class:'library-insights-list'},...[...groups.entries()].sort((a,b)=>a[0].localeCompare(b[0])).map(([name,items])=>
    h('button',{class:'library-insights-row',type:'button',onclick:()=>drawGroup(name,items,tr('Creator','Creador'))},
     h('span',{},name),h('small',{},String(items.length)+' '+tr('titles','títulos'))))));
  const franchiseSection=h('section',{class:'library-insights-section'},heading(tr('Franchises & series','Franquicias y series'),tr('Related entries grouped together where their titles identify a shared universe.','Entradas relacionadas agrupadas cuando sus títulos identifican un mismo universo.')),
   h('div',{class:'library-insights-list'},...[...franchises.entries()].sort((a,b)=>a[0].localeCompare(b[0])).map(([name,items])=>
    h('button',{class:'library-insights-row',type:'button',onclick:()=>drawGroup(name,items,tr('Franchise','Franquicia'))},
     h('span',{},name),h('small',{},String(items.length)+' '+tr('titles','títulos'))))));
  const randomRows=rows.filter(row=>backlog.has(row.status));
  let selected=null;
  const pick=h('button',{class:'btn primary',type:'button',onclick:pickRandom},tr('Pick from my backlog','Elegir de mi lista pendiente'));
  const result=h('div',{class:'library-random-result',role:'status','aria-live':'polite'});
  function pickRandom(){
   if(!randomRows.length){replace(result,h('p',{},tr('Your backlog is empty.','Tu lista pendiente está vacía.')));return;}
   selected=randomRows[Math.floor(Math.random()*randomRows.length)];
   replace(result,h('strong',{},selected.title),h('p',{class:'hint'},[selected.creator,selected.status].filter(Boolean).join(' · ')),openButton(selected));
  }
  const randomSection=h('section',{class:'library-insights-section'},heading(tr('Random backlog picker','Selector aleatorio'),tr('Let the library choose what to read, watch, listen to, or play next.','Deja que la biblioteca elija qué leer, ver, escuchar o jugar.')),
   h('div',{class:'library-random-card'},pick,result));
  replace(root,h('div',{class:'library-insights-nav'},h('span',{},tr('Library tools','Herramientas de biblioteca'))),
   dashboard,creatorsSection,franchiseSection,randomSection);
 }
 function drawGroup(name,items,type){
  replace(root,h('div',{class:'library-insights-page'},backButton(),heading(name,type+' · '+items.length+' '+tr('entries','entradas')),
   h('div',{class:'library-insights-list'},...items.slice().sort((a,b)=>String(a.title).localeCompare(String(b.title))).map(row=>
    h('div',{class:'library-insights-row'},h('span',{},row.title),h('small',{},[row.kind==='game'?'Game':row.kind,row.status,row.creator].filter(Boolean).join(' · ')),openButton(row)))));
 }
 drawHome();
 return root;
}
