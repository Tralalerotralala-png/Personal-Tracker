// Shared code-only catalogue artwork; uses the existing voxel/pixel-stack
// renderer. No image APIs, remote assets, user-provided SVG, or personal data.
import { h, openSheet, replace } from './dom.js';
import { hash32 } from './pixel-icon.js';
import { renderLayeredSprite } from './sprite-stack.js';

// Category-specific colours rather than title-hashed shades: book = navy
// hardcover, TV = recognisable widescreen display, album = graphite vinyl.
const PALETTES=[
 ['#5aa9a1','#d4eee0','#32665e'],
 ['#b88a62','#f0dcba','#76513c'],
 ['#9e9ac4','#e1d7f2','#675d9a'],
 ['#d39b76','#f7e3bc','#98604f'],
 ['#77a6c7','#e2efef','#476787'],
 ['#c28ca9','#f5e4ec','#80566e']
];
const KIND_PALETTES={
 games:['#243247','#c9d5e8','#8498b3','#edf4fb','#438bdd','#d95358','#4cbd84','#e9ba49'],
 books:['#102743','#244b80','#6687b4','#eee8d8'],
 comic:['#222b4e','#5d6598','#c78caa','#f0e4e5'],
 films:['#203441','#3d8aad','#8bcde9','#ecf7fb'],
 series:['#203441','#3d8aad','#8bcde9','#ecf7fb'],
 albums:['#090b10','#161b26','#2d3444','#495363','#98a6b9','#eff2f3','#f0dfbe','#a94f40']
};
const cache=new Map();
export function mediaAccent(seed=''){return PALETTES[hash32(seed)%PALETTES.length][0];}

export function mediaPixelGrid(kind='books'){
 const k=kind==='series'?'films':kind;
 const width=k==='albums'?25:18,height=k==='albums'?25:15;
 const grid=Array.from({length:height},()=>Array(width).fill(null));
 const at=(x,y,color)=>{if(x>=0&&y>=0&&x<width&&y<height)grid[y][x]=color;};
 const palette=KIND_PALETTES[k]||KIND_PALETTES.books;
 if(k==='books'||k==='comic'){
  // Upright hardback with navy cloth, two narrow spine strips and cream page edge.
  for(let y=1;y<=13;y++)for(let x=3;x<=13;x++){
   let shade=x>=13||y===13?3:x<=4||y===1?0:1;
   if(x===5||y===12)shade=2;
   if(y>=4&&y<=10&&x>=7&&x<=10&& (y===4||y===10||x===7||x===10))shade=2;
   at(x,y,palette[shade]);
  }
 }else if(k==='films'){
  // A real 16:9 wide screen with a bezel, neck and horizontal stand.
  for(let y=2;y<=10;y++)for(let x=1;x<=16;x++){
   const bezel=y===2||y===10||x===1||x===16;
   const glint=x<=5&&y<=5&&!bezel;
   at(x,y,palette[bezel?0:glint?2:1]);
  }
  for(let y=11;y<=12;y++)for(let x=8;x<=9;x++)at(x,y,palette[0]);
  for(let x=5;x<=12;x++)at(x,13,palette[0]);
  at(2,3,palette[3]);at(3,3,palette[2]);
 }else if(k==='albums'){
  // Glossy black vinyl with concentric grooves, two silver reflections,
  // a warm ivory center label, a brick-red ring and an open spindle.
  // The denser 25px grid gives the empty-state icon readable record details.
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
   const dx=x-12,dy=y-12,radius=Math.hypot(dx,dy);
   if(radius>11.65||radius<.9)continue;
   let color=palette[1];
   if(radius>10.9)color=palette[0];
   else if(radius<3.15)color=palette[6];
   else if(radius<4.05)color=palette[7];
   else if(radius<4.65)color=palette[0];
   else{
    const groove=Math.round(radius*3.4)%5;
    color=groove===0?palette[3]:groove===1?palette[2]:palette[1];
    const angle=Math.atan2(dy,dx);
    // Reflections follow curved bands, rather than straight white pixels.
    const upper=angle>-2.95&&angle<-1.55&&radius>6.9&&radius<10.1;
    const lower=angle>.28&&angle<1.18&&radius>7.1&&radius<10.0;
    if(upper||lower){
     const stripe=(Math.round(radius*2.1)+Math.round(angle*2))%5;
     color=stripe===0||stripe===1?palette[5]:palette[4];
    }
    // A narrower blue-silver gleam across the left edge adds vinyl depth.
    if(angle>2.55&&angle<3.12&&radius>8&&radius<10)color=palette[3];
   }
   at(x,y,color);
  }
 }else{
  // SNES-style controller: dark D-pad and distinctive coloured buttons.
  for(let y=4;y<=11;y++)for(let x=2;x<=15;x++){
   const edge=y===4?(x>=6&&x<=11):
     y===5?(x>=4&&x<=13):
     y===11?(x>=4&&x<=6||x>=11&&x<=13):true;
   if(!edge)continue;
   const outline=y===4||y===11||x===2||x===15;
   at(x,y,palette[outline?0:y>=9?2:1]);
  }
  for(const [x,y] of [[5,6],[4,7],[5,7],[6,7],[5,8]])at(x,y,palette[0]);
  for(const [x,y,shade] of [[12,6,4],[14,7,5],[10,7,6],[12,8,7]])at(x,y,palette[shade]);
  at(8,8,palette[0]);at(9,8,palette[0]);
  at(6,5,palette[3]);at(7,5,palette[3]);
 }
 return grid;
}
export function mediaIconSvg(kind='books',seed=kind){
 const key=kind;
 if(cache.has(key))return cache.get(key);
 const svg=renderLayeredSprite(mediaPixelGrid(kind),{depth:3,angle:0,hoverAngle:35,squash:1,spacing:1});
 cache.set(key,svg);
 return svg;
}
// The Games tab uses the recognizable controller asset; other media icons keep
// their existing layered pixel artwork and 3D effects.
export const mediaIcon=(kind,seed=kind)=>{
 const el=h('span',{class:'media-pixel-icon','aria-hidden':'true'});
 if(kind==='games'){
  const image=h('img',{class:'media-pixel-image',src:'./icons/games-controller-pixel.png',
   width:72,height:72,alt:'',decoding:'async'});
  image.addEventListener('error',()=>{el.innerHTML=mediaIconSvg(kind,seed);});
  el.append(image);
 }else el.innerHTML=mediaIconSvg(kind,seed);
 return el;
};

// One toolbar owns the geometry and button order for ALL media categories.
// Each controller provides its own save/new-shelf handlers; presentation never diverges.
export function mediaCollectionToolbar({viewLabel,newShelfLabel,addLabel,onToggle,onNewShelf,onAdd}){
 const action=(label,onClick,primary=false)=>h('button',{
  class:'btn '+(primary?'primary':'small'),type:'button',onclick:onClick
 },label);
 // All four categories share exactly this compact, right-aligned action row.
 return h('div',{class:'media-collection-toolbar media-collection-toolbar-compact'},
  h('div',{class:'media-collection-actions'},
   action(viewLabel,onToggle),
   action(newShelfLabel,onNewShelf),
   action(addLabel,onAdd,true)));
}

// Keep browse controls and ordering consistent across the Library.
export function mediaCollectionFilters({es,query,status,sort,statuses,items,inProgress,finished,onQuery,onStatus,onSort,creatorSort=false,extras}){
 const select=(label,value,options,onChange)=>h('select',{'aria-label':label,onchange:e=>onChange(e.target.value)},
  options.map(([key,text])=>h('option',{value:key,selected:key===value},text)));
 const sorter=select(es?'Ordenar':'Sort',sort,[
  ['default',es?'Orden original':'Default order'],['title',es?'Título A–Z':'Title A–Z'],
  ...(creatorSort?[['creator',es?'Creador A–Z':'Creator A–Z']]:[]),
  ['year-new',es?'Año: más reciente':'Release year: newest'],['year-old',es?'Año: más antiguo':'Release year: oldest'],
  ['genre',es?'Género A–Z':'Genre A–Z'],['rating',es?'Mejor calificados':'Highest rated'],
  ['favorites',es?'Favoritos primero':'Favorites first']
 ],onSort);
 const rated=items.filter(row=>ratingValue(row)>=0);
 const pill=(value,label,className='')=>h('span',{class:'media-stat-pill '+className},h('b',{},String(value)),label);
 const stats=items.length?h('div',{class:'media-stats-bar'},
  pill(items.length,es?'títulos':'titles'),
  pill(items.filter(row=>row.status===inProgress).length,statuses.find(([key])=>key===inProgress)?.[1]),
  pill(items.filter(row=>row.status===finished).length,statuses.find(([key])=>key===finished)?.[1]),
  rated.length?pill('★ '+(rated.reduce((sum,row)=>sum+ratingValue(row),0)/rated.length).toFixed(1),es?'promedio':'avg','star'):null):null;
 return h('div',{class:'media-search-filters media-search-compact'},
  h('input',{type:'search',value:query,placeholder:es?'Buscar en la colección':'Search this collection',
   'aria-label':es?'Buscar en la colección':'Search collection',oninput:e=>onQuery(e.target.value)}),
  select(es?'Filtrar por estado':'Filter by status',status,[['all',es?'Todos los estados':'All statuses'],...statuses],onStatus),
  h('details',{class:'media-collection-more'},
   h('summary',{class:'btn small'},es?'Más':'More',h('span',{'aria-hidden':'true'},' ▾')),
   h('div',{class:'media-collection-more-panel'},
    h('label',{class:'media-more-sort'},h('span',{},es?'Ordenar':'Sort by'),sorter),stats,extras)));
}

const ratingValue=row=>row.rating==null||row.rating===''||!Number.isFinite(Number(row.rating))?-1:Number(row.rating);
export function sortMediaCollection(rows,order){
 const compare=(a,b)=>String(a??'').localeCompare(String(b??''),undefined,{sensitivity:'base'});
 const year=row=>Number(row.releaseYear)||Number(String(row.title||'').match(/\b(18|19|20)\d{2}\b/)?.[0])||0;
 const favorite=row=>Number(/favou?rites?/i.test(row.shelf||''));
 const sorts={
  title:()=>0,creator:(a,b)=>compare(a.creator,b.creator),genre:(a,b)=>compare(a.genre,b.genre),
  'year-new':(a,b)=>year(b)-year(a),'year-old':(a,b)=>year(a)-year(b),
  rating:(a,b)=>ratingValue(b)-ratingValue(a),favorites:(a,b)=>favorite(b)-favorite(a)
 };
 const sort=Object.hasOwn(sorts,order)?sorts[order]:null;
 return sort?[...rows].sort((a,b)=>sort(a,b)||compare(a.title,b.title)):rows;
}

export function mediaPageHeader({title,backLabel,onBack,save,error}){
 const head=h('div',{class:'game-page-head'},
  h('button',{class:'btn small',type:'button',onclick:onBack},backLabel),
  h('h2',{},title),save);
 return save?h('header',{class:'library-editor-header'},head,error):head;
}

export const mediaEditorField=(label,control)=>h('label',{class:'media-field'},h('span',{},label),control);

export function mediaEditorForm({className,onInput,main,side}){
 return h('div',{class:'form library-editor-form '+className,oninput:onInput},
  h('div',{class:'library-editor-column'},main),h('div',{class:'library-editor-column'},side));
}

// All Library entries share the same heading, actions and information order.
export function mediaDetailLayout({stage,title,byline,bylineControl,tracking,wiki,notes,journal,actions,extras=[]}){
 const description=h('p',{},byline);
 return h('section',{class:'media-detail game-detail'},stage,
  h('div',{class:'media-detail-info'},
   h('div',{class:'media-detail-heading'},h('h2',{},title),h('div',{class:'inline-actions'},actions)),
   bylineControl?h('div',{class:'media-detail-byline'},description,bylineControl):description,
   tracking,
   wiki,notes,journal,extras));
}

export function mediaEntryTracking({row,language,statusLabel,ratingLabel,statusOptions,save}){
 const es=language()==='es';
 let current;
 const quickButton=(field,label)=>h('button',{
  class:'media-quick-value media-quick-'+field,type:'button',
  title:es?'Haz doble clic para editar '+label.toLowerCase():'Double-click to edit '+label.toLowerCase(),
  ondblclick:()=>edit(field),
  onclick:event=>{
   if(event.detail===0||event.pointerType==='touch'||event.sourceCapabilities?.firesTouchEvents)edit(field);
  },
 });
 const status=quickButton('status',statusLabel),rating=quickButton('rating',ratingLabel);
 function refresh(next){
  if(!current||next.status!==current.status){
   const label=statusOptions.find(([value])=>value===next.status)?.[1]||next.status||'—';
   status.textContent=statusLabel+': '+label;
  }
  if(!current||next.rating!==current.rating){
   replace(rating,h('span',{},ratingLabel),mediaStarRating(next.rating,{label:ratingLabel}).el);
  }
  current=next;
 }
 refresh(row);

 function edit(field){
  if(document.querySelector('.library-quick-edit[open]'))return;
  const isRating=field==='rating',label=isRating?ratingLabel:statusLabel;
  const options=statusOptions.some(([value])=>value===current.status)||!current.status
   ?statusOptions:[[current.status,current.status],...statusOptions];
  const select=isRating?null:h('select',{'aria-label':statusLabel,autofocus:true},
   options.map(([value,name])=>h('option',{value,selected:value===current.status},name)));
  const stars=isRating?mediaStarRating(current.rating,{editable:true,label:ratingLabel}):null;
  stars?.el.querySelector('input[type=number]').setAttribute('autofocus','');
  const error=h('p',{class:'form-error',role:'alert'});
  const submit=h('button',{class:'btn primary',type:'submit'},es?'Guardar':'Save');
  let sheet;
  const form=h('form',{class:'form',novalidate:true,onsubmit:async event=>{
   event.preventDefault();
   if(submit.disabled)return;
   error.textContent='';
   const value=isRating?stars.getValue():select.value;
   if(isRating&&value!==null&&ratingNumber(value)===null){
    error.textContent=es?'Usa una calificación de 0 a 10, en pasos de 0,1.':'Enter a rating from 0 to 10 in steps of 0.1.';
    return;
   }
   submit.disabled=true;
   try{
    refresh(await save(field,value));
    sheet.close();
   }catch(cause){
    console.warn('Could not save library field',cause);
    error.textContent=es?'No se pudo guardar.':'Could not save your change.';
   }finally{submit.disabled=false;}
  }},stars?.el||select,error,
  h('div',{class:'inline-actions'},submit,h('button',{class:'btn ghost',type:'button',onclick:()=>sheet.close()},es?'Cancelar':'Cancel')));
  sheet=openSheet({title:(es?'Editar ':'Edit ')+label.toLowerCase(),body:form,size:'small library-quick-edit'});
 }
 return {el:[h('p',{},status),h('div',{class:'media-rating-detail'},rating)],refresh};
}

// One precise 0–10 rating treatment for all four Library categories.
// 9.7 / 10 renders as 4.85 of five stars, preserving tenth-point precision.
export function ratingNumber(value){
 if(value===null||value===undefined||value==='')return null;
 const n=Number(value);
 return Number.isFinite(n)&&n>=0&&n<=10&&Math.abs(n*10-Math.round(n*10))<1e-7
  ?Math.round(n*10)/10:null;
}
export function mediaStarRating(value,{editable=false,label='Rating',onChange=null}={}){
 let selected=ratingNumber(value),preview=null;
 const empty=h('span',{class:'media-stars-empty','aria-hidden':'true'},'★★★★★');
 const filled=h('span',{class:'media-stars-filled','aria-hidden':'true'},'★★★★★');
 const stars=h('span',{class:'media-stars'},empty,filled);
 const output=h('output',{class:'media-stars-score','aria-live':editable?'polite':'off'});
 function draw(){
  const shown=preview??selected;
  filled.style.width=((shown??0)*10)+'%';
  const detail=shown===null?'— / 10':shown.toFixed(1)+' / 10';
  output.textContent=detail;
  stars.title=detail+(shown===null?'':' · '+(shown/2).toFixed(2)+' / 5 stars');
 }
 if(!editable){
  const el=h('span',{class:'media-star-rating media-star-readonly'},stars,output);
  draw();return {el,getValue:()=>selected};
 }
 const range=h('input',{class:'media-stars-range',type:'range',min:0,max:10,step:0.1,
  value:selected??0,'aria-label':label+' (0–10 in tenths)'});
 const number=h('input',{class:'media-stars-number',type:'number',min:0,max:10,step:0.1,
  inputmode:'decimal',value:selected??'','aria-label':label+' exact score out of 10'});
 const clear=h('button',{class:'btn small ghost media-stars-clear',type:'button',
  onclick:()=>{selected=null;preview=null;number.value='';range.value=0;draw();onChange?.();}},
  'Clear');
 function commit(input,{updateNumber=true}={}){
  const v=ratingNumber(input);
  if(v===null)return;
  selected=v;preview=null;
  range.value=String(v);
  if(updateNumber)number.value=v.toFixed(1);
  draw();onChange?.();
 }
 range.addEventListener('input',()=>commit(range.value));
 number.addEventListener('input',()=>{
  if(number.value===''){selected=null;preview=null;draw();onChange?.();return;}
  const v=ratingNumber(number.value);
  if(v!==null)commit(number.value,{updateNumber:false});else onChange?.();
 });
 range.addEventListener('pointermove',event=>{
  if(event.pointerType!=='mouse'&&event.pointerType!=='pen')return;
  const rect=range.getBoundingClientRect();
  if(!rect.width)return;
  preview=Math.max(0,Math.min(10,Math.round(((event.clientX-rect.left)/rect.width)*100)/10));
  draw();
 });
 range.addEventListener('pointerleave',()=>{preview=null;draw();});
 range.addEventListener('blur',()=>{preview=null;draw();});
 stars.append(range);
 const el=h('div',{class:'media-star-rating media-star-editable',role:'group','aria-label':label},
  stars,number,clear,output);
 draw();
 return {el,getValue:()=>{
  const raw=number.value.trim();
  return raw===''?null:Number(raw);
 }};
}
