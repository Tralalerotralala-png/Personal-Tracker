// Generic account-scoped reference sheets. No private catalogue in source.
import {h,replace,openSheet,toast} from './dom.js';
import {fetchAndSaveLibraryWiki} from '../data/library-wiki-fetch.js';
export const libraryWikiKey=id=>'library_wiki_v1:'+id;
const FIELDS={
 games:[['releaseDate','Release date','Fecha de lanzamiento'],['developer','Developer','Desarrollador'],['publisher','Publisher','Editor'],['platforms','Official platforms','Plataformas oficiales'],['genre','Genre','Género'],['modes','Game modes','Modos de juego']],
 books:[['creator','Author / artist','Autor / artista'],['publisher','Publisher','Editorial'],['releaseDate','Publication date','Publicación'],['genre','Genre','Género'],['format','Format','Formato'],['length','Length / issues','Extensión / números']],
 films:[['creator','Creator / director','Creador / director'],['studio','Studio','Estudio'],['publisher','Network / distributor','Canal / distribuidor'],['releaseDate','Release / original run','Estreno / emisión'],['genre','Genre','Género'],['format','Format','Formato'],['length','Runtime / seasons','Duración / temporadas']],
 albums:[['creator','Artist','Artista'],['publisher','Record label','Sello'],['releaseDate','Release date','Lanzamiento'],['genre','Genre','Género'],['format','Format','Formato'],['length','Length / tracks','Duración / pistas']]
};
export function wikiFields(kind){return (FIELDS[kind]||[]).map(row=>[...row]);}
const clean=(x,n)=>typeof x==='string'?x.trim().slice(0,n):'';
export function wikiSourceUrl(value){
 try{const u=new URL(clean(value,2048));return u.protocol==='https:'&&!u.username&&!u.password?u.href:'';}catch{return '';}
}
const lines=(x,max)=>Array.isArray(x)?x:typeof x==='string'?x.split(/\r?\n/):[];
// Legacy top-level text is English. Spanish has its own editable text;
// references and original track names are shared across both languages.
function normalizeWikiText(kind,raw){
 const result={};
 for(const [key] of wikiFields(kind)){const value=clean(raw?.[key],500);if(value)result[key]=value;}
 const overview=clean(raw?.overview,6000);if(overview)result.overview=overview;
 return result;
}
export function normalizeLibraryWiki(kind,raw){
 const result=normalizeWikiText(kind,raw);
 const spanish=normalizeWikiText(kind,raw?.translations?.es);
 if(Object.keys(spanish).length)result.translations={es:spanish};
 const sources=[...new Set(lines(raw?.sources).map(wikiSourceUrl).filter(Boolean))].slice(0,12);
 if(sources.length)result.sources=sources;
 if(kind==='albums'){
  const tracklist=lines(raw?.tracklist).map(x=>clean(x,200)).filter(Boolean).slice(0,150);
  if(tracklist.length)result.tracklist=tracklist;
 }
 return result;
}
export function localizedWiki(kind,raw,locale){
 const data=normalizeLibraryWiki(kind,raw);
 const text=locale==='es'?data.translations?.es||{}:normalizeWikiText(kind,data);
 return {...text,...(data.sources?{sources:data.sources}:{}),...(data.tracklist?{tracklist:data.tracklist}:{})};
}
export function updateLocalizedWiki(kind,previous,edited,locale){
 const data=normalizeLibraryWiki(kind,previous);
 const text=normalizeWikiText(kind,edited);
 const shared=normalizeLibraryWiki(kind,edited);
 const english=locale==='es'?normalizeWikiText(kind,data):text;
 const spanish=locale==='es'?text:data.translations?.es||{};
 return normalizeLibraryWiki(kind,{...english,translations:{es:spanish},sources:shared.sources,tracklist:shared.tracklist});
}
export function createLibraryWiki({store,kind,row,language}){
 const es=()=>language()==='es',tr=(en,sp)=>es()?sp:en;
 const section=h('section',{class:'library-wiki','aria-label':tr('Reference wiki','Ficha enciclopédica')});
 const content=h('div',{class:'library-wiki-content','aria-live':'polite'},h('p',{class:'hint'},tr('Loading reference sheet…','Cargando ficha…')));
 let data={},loaded=false,revision=0;
 const key=libraryWikiKey(row.id);
 const edit=h('button',{class:'btn small',type:'button',disabled:true,onclick:editor},tr('Edit wiki','Editar ficha'));
 section.append(h('div',{class:'library-wiki-head'},h('div',{},h('small',{class:'library-wiki-kicker'},tr('Library encyclopedia','Enciclopedia de la biblioteca')),h('h3',{},tr('Reference sheet','Ficha informativa'))),edit),content);
 function draw(){
  const view=localizedWiki(kind,data,language());
  const facts=wikiFields(kind).map(([k,en,sp])=>view[k]?h('div',{class:'library-wiki-fact'},h('dt',{},tr(en,sp)),h('dd',{},view[k])):null).filter(Boolean);
  const tracks=kind==='albums'&&data.tracklist?.length?h('section',{class:'library-wiki-tracks'},h('h4',{},tr('Track listing','Lista de canciones')),h('ol',{},data.tracklist.map(x=>h('li',{},x)))):null;
  const sources=data.sources?.length?h('section',{class:'library-wiki-sources'},h('h4',{},tr('References','Referencias')),h('ul',{},data.sources.map(url=>h('li',{},h('a',{href:url,target:'_blank',rel:'noopener noreferrer',referrerpolicy:'no-referrer'},new URL(url).hostname+' · '+new URL(url).pathname.replace(/_/g,' ')))))):null;
  replace(content,
   facts.length?h('dl',{class:'library-wiki-facts'},facts):null,
   view.overview?h('section',{},h('h4',{},tr('Overview','Resumen')),h('p',{class:'library-wiki-overview'},view.overview)):null,
   tracks,sources,
   !facts.length&&!view.overview?h('p',{class:'hint'},tr('No English reference text saved yet. Use Edit wiki to add it.','Aún no hay texto de referencia en español. Usa Editar ficha para añadirlo.')):null);
 }
 async function load(){
  const n=++revision;
  try{
   const saved=await store.getSetting(key);
   if(n!==revision)return;
   data=normalizeLibraryWiki(kind,saved??row.wiki);loaded=true;edit.disabled=false;draw();
   if(!data.overview){
    const fetched=await fetchAndSaveLibraryWiki(store,kind,row).catch(()=>null);
    if(fetched&&n===revision){data=normalizeLibraryWiki(kind,fetched);draw();}
   }
  }catch(error){
   if(n!==revision)return;
   replace(content,h('p',{class:'hint'},tr('Could not load reference sheet.','No se pudo cargar la ficha.')),h('button',{class:'btn small',type:'button',onclick:load},tr('Retry','Reintentar')));
  }
 }
 function editor(){
  if(!loaded)return;
  const inputs=new Map(),locale=es()?'es':'en',view=localizedWiki(kind,data,locale);
  const field=(name,label,value,multi=false)=>{
   const input=multi?h('textarea',{rows:name==='overview'?6:4,maxlength:name==='overview'?6000:30000},value):h('input',{type:'text',maxlength:500,value});
   inputs.set(name,input);return h('label',{class:'media-field'},h('span',{},label),input);
  };
  const body=h('div',{class:'form library-wiki-editor'},h('p',{class:'hint'},tr('Reference facts are stored separately from your personal ratings, notes and progress.','Los datos de referencia se guardan separados de tus notas, calificaciones y progreso.')),
   h('p',{class:'hint'},tr('Editing English text. Spanish text is preserved. Links and track names are shared.','Editando el texto en español. El texto en inglés se conserva. Los enlaces y nombres de canciones son compartidos.')),
   ...wikiFields(kind).map(([k,en,sp])=>field(k,tr(en,sp),view[k]||'')),
   field('overview',tr('Overview','Resumen'),view.overview||'',true),
   kind==='albums'?field('tracklist',tr('Tracks (one title per line)','Canciones (una por línea)'),(data.tracklist||[]).join('\n'),true):null,
   field('sources',tr('HTTPS reference links (one per line)','Enlaces HTTPS (uno por línea)'),(data.sources||[]).join('\n'),true));
  const feedback=h('p',{class:'hint',role:'status'});body.append(feedback);
  let sheet;
  const save=h('button',{class:'btn primary',type:'button',onclick:async()=>{
   const raw=Object.fromEntries([...inputs].map(([k,input])=>[k,input.value]));
   if(lines(raw.sources).some(x=>x.trim()&&!wikiSourceUrl(x))){feedback.textContent=tr('Use valid HTTPS reference links.','Usa enlaces HTTPS válidos.');return;}
   save.disabled=true;feedback.textContent='';
   try{
    const next=await store.updateSetting(key,previous=>updateLocalizedWiki(kind,previous??data,raw,locale),data);
    ++revision;data=next;draw();sheet.close();toast(tr('Reference sheet saved','Ficha guardada'));
   }catch(err){console.warn('Wiki save failed',err);feedback.textContent=tr('Could not save. Try again.','No se pudo guardar. Inténtalo de nuevo.');save.disabled=false;}
  }},tr('Save wiki','Guardar ficha'));
  sheet=openSheet({title:tr('Edit reference sheet','Editar ficha informativa')+' · '+row.title,body,footer:[h('button',{class:'btn ghost',type:'button',onclick:()=>sheet.close()},tr('Cancel','Cancelar')),save]});
 }
 void load();
 return section;
}
