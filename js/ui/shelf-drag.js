// Shared shelf movement for the four media categories. Only the shelf changes.
import { h, replace, toast, openSheet } from './dom.js';
import Ola from '../vendor/ola.js';

export function reorderShelfItem(data,kind,id,target,shelf){
 const rows=[...data[kind]];
 const position=key=>rows.findIndex(row=>row.id===key&&(row.shelf||'Collection')===shelf);
 const from=position(id),to=position(target);
 if(from<0||to<0)throw Error('Item moved elsewhere');
 rows.splice(to,0,...rows.splice(from,1));
 return {...data,[kind]:rows};
}

export function moveShelfItem(data, kind, id, to, from) {
 if(!['games','books','films','albums'].includes(kind)||typeof to!=='string'||!to.trim())throw Error('Invalid shelf');
 const rows=data?.[kind];
 if(!Array.isArray(rows))throw Error('Collection not found');
 const row=rows.find(x=>x.id===id);
 if(!row)throw Error('Item no longer exists');
 if((row.shelf||'Collection')!==from)throw Error('Item moved elsewhere');
 const valid=kind==='games'?(data.shelves||[]):[...(data.shelvesByKind?.[kind]||[]),...rows.map(x=>x.shelf||'Collection')];
 if(!valid.includes(to))throw Error('Shelf no longer exists');
 if(to===from)return data;
 const next={...data,[kind]:rows.map(x=>x.id===id?{...x,shelf:to}:x)};
 // Keep an emptied custom shelf available for future drops and Undo.
 if(kind!=='games')next.shelvesByKind={...data.shelvesByKind,[kind]:[...new Set([...(data.shelvesByKind?.[kind]||[]),from,to])]};
 return next;
}

// Shelf management operates on the full saved collection, not filtered results.
export function libraryShelfNames(data,kind){
 if(!['games','books','films','albums'].includes(kind))throw Error('Invalid collection');
 const saved=kind==='games'?data?.shelves:data?.shelvesByKind?.[kind];
 const rows=Array.isArray(data?.[kind])?data[kind]:[];
 return [...new Set([...(Array.isArray(saved)?saved:[]),...rows.map(row=>row.shelf||'Collection')].filter(name=>typeof name==='string'&&name.trim()))];
}
export function removeLibraryShelf(data,kind,name,destination=null){
 const names=libraryShelfNames(data,kind);
 if(!names.includes(name))throw Error('Shelf no longer exists');
 const rows=Array.isArray(data?.[kind])?data[kind]:[];
 const remaining=names.filter(s=>s!==name);
 if(kind==='games'&&!remaining.length)throw Error('Keep at least one game shelf');
 const occupied=rows.some(row=>(row.shelf||'Collection')===name);
 if(occupied&&!remaining.includes(destination))throw Error('Choose another shelf for all items');
 const next={...data,[kind]:rows.map(row=>(row.shelf||'Collection')===name?{...row,shelf:destination}:row)};
 if(kind==='games'){
  next.shelves=remaining;
  next.customShelves=(data.customShelves||[]).filter(s=>s!==name);
 }else next.shelvesByKind={...data.shelvesByKind,[kind]:remaining};
 return next;
}

export function reorderLibraryShelf(data,kind,name,target){
 const names=libraryShelfNames(data,kind);
 const from=names.indexOf(name),to=names.indexOf(target);
 if(from<0||to<0)throw Error('Shelf no longer exists');
 names.splice(from,1);names.splice(to,0,name);
 return kind==='games'?{...data,shelves:names}:{...data,shelvesByKind:{...data.shelvesByKind,[kind]:names}};
}

const SHELF_COUNTS={
 games:[['game','games'],['juego','juegos']],
 books:[['book','books'],['libro','libros']],
 films:[['title','titles'],['título','títulos']],
 albums:[['album','albums'],['álbum','álbumes']],
};
export function shelfHeader({icon,name,kind,count,visible=count,language,handle}){
 const es=language()==='es';
 const noun=SHELF_COUNTS[kind][Number(es)][Number(count!==1)];
 const quantity=visible===count?String(count):visible+(es?' de ':' of ')+count;
 return h('div',{class:'game-shelf-head'},icon,
  h('div',{class:'game-shelf-heading'},h('h3',{},name),
   h('small',{class:'game-shelf-count'},quantity+' '+noun)),handle);
}

function scrollNearEdge(x,y,scale){
 const scrolling=document.scrollingElement;
 let node=document.elementFromPoint(x,y);
 while(node&&node!==document.body&&node!==document.documentElement){
  if(node.scrollHeight>node.clientHeight+2&&/(auto|scroll)/.test(getComputedStyle(node).overflowY))break;
  node=node.parentElement;
 }
 if(!node||node===document.body||node===document.documentElement)node=scrolling;
 if(!node)return;
 const rect=node===scrolling?{top:0,bottom:window.innerHeight}:node.getBoundingClientRect();
 const edge=64,top=y-rect.top,bottom=rect.bottom-y;
 const speed=top>=0&&top<edge?-18*(1-top/edge):bottom>=0&&bottom<edge?18*(1-bottom/edge):0;
 if(speed)node.scrollTop+=speed*scale;
}

export function createShelfOrder({host,focusRoot=host,language,reorder}){
 const tr=(en,es)=>language()==='es'?es:en;
 const targets=()=>[...host.querySelectorAll('[data-shelf-order]')];
 let grab=null,saving=false;
 async function move(name,target,restoreFocus){
  if(saving||!target||name===target)return;
  saving=true;
  try{
   await reorder(name,target);
   if(restoreFocus){
    const handle=[...focusRoot.querySelectorAll('[data-shelf-grip]')].find(node=>node.dataset.shelfGrip===name&&!node.closest('[hidden]'));
    handle?.focus({preventScroll:true});
    handle?.scrollIntoView({block:'nearest'});
   }
  }catch(error){
   console.warn('Shelf reorder failed',error);
   toast(tr('Could not save shelf order.','No se pudo guardar el orden.'));
  }finally{saving=false;}
 }
 function clean(){
  if(!grab)return;
  const drag=grab;grab=null;
  cancelAnimationFrame(drag.frame);
  drag.source.classList.remove('shelf-order-source');
  drag.over?.removeAttribute('data-shelf-landing');
  if(drag.button.hasPointerCapture(drag.id))drag.button.releasePointerCapture(drag.id);
  window.removeEventListener('blur',clean);
  window.removeEventListener('keydown',escape,true);
 }
 function escape(event){
  if(event.key!=='Escape')return;
  event.preventDefault();event.stopPropagation();clean();
 }
 function hit(drag){
  const target=document.elementFromPoint(drag.x,drag.y)?.closest('[data-shelf-order]');
  return target&&target!==drag.source&&host.contains(target)?target:null;
 }
 function tick(now){
  const drag=grab;
  if(!drag)return;
  if(!host.isConnected||!drag.button.isConnected||host.closest('[hidden]')){clean();return;}
  scrollNearEdge(drag.x,drag.y,Math.min(2,(now-drag.last)/16.67));
  drag.last=now;
  const over=hit(drag);
  if(drag.over!==over){
   drag.over?.removeAttribute('data-shelf-landing');
   if(over){
    const down=Boolean(drag.source.compareDocumentPosition(over)&Node.DOCUMENT_POSITION_FOLLOWING);
    over.dataset.shelfLanding=down?'after':'before';
   }
   drag.over=over;
  }
  drag.frame=requestAnimationFrame(tick);
 }
 function target(node,name){node.dataset.shelfOrder=name;return node;}
 function handle(name,{inline=false,disabled=false}={}){
  const button=h('button',{type:'button',class:'btn small shelf-order-handle'+(inline?' shelf-header-handle':''),
   dataset:{shelfGrip:name},disabled,'aria-label':tr('Reorder '+name,'Reordenar '+name),
   'aria-keyshortcuts':'ArrowUp ArrowDown',
   title:tr('Hold and drag to reorder, or use the Up and Down keys.','Mantén pulsado y arrastra, o usa las flechas arriba y abajo.'),
   onpointerdown:event=>{
    if(!event.isPrimary||event.button!==0||saving||targets().length<2)return;
    clean();
    const source=button.closest('[data-shelf-order]');
    button.setPointerCapture(event.pointerId);
    grab={button,source,id:event.pointerId,x:event.clientX,y:event.clientY,startY:event.clientY,active:false,frame:0};
    window.addEventListener('blur',clean);
    window.addEventListener('keydown',escape,true);
   },
   onpointermove:event=>{
    if(grab?.id!==event.pointerId)return;
    grab.x=event.clientX;grab.y=event.clientY;
    if(!grab.active&&Math.abs(grab.y-grab.startY)>=5){
     grab.active=true;grab.last=performance.now();grab.source.classList.add('shelf-order-source');
     grab.frame=requestAnimationFrame(tick);
    }
   },
   onpointerup:event=>{
    if(grab?.id!==event.pointerId)return;
    grab.x=event.clientX;grab.y=event.clientY;
    const destination=grab.active?hit(grab):null;
    clean();
    if(destination)void move(name,destination.dataset.shelfOrder,false);
   },
   onpointercancel:event=>{if(grab?.id===event.pointerId)clean();},
   onlostpointercapture:event=>{if(grab?.id===event.pointerId)clean();},
   onkeydown:event=>{
    if(!['ArrowUp','ArrowDown'].includes(event.key))return;
    event.preventDefault();
    const order=targets().map(node=>node.dataset.shelfOrder);
    void move(name,order[order.indexOf(name)+(event.key==='ArrowUp'?-1:1)],true);
   }},
   inline?h('span',{class:'shelf-grip-dots','aria-hidden':'true'}):'↕',
   inline?tr('Hold to drag','Mantén y arrastra'):null);
  return button;
 }
 return {target,handle};
}

export function shelfManagementButton({language,getData,kind,remove,reorder}){
 const es=()=>language()==='es';
 const tr=(en,spanish)=>es()?spanish:en;
 const title=tr('Manage shelves','Administrar estantes');
 return h('button',{class:'btn small shelf-manage-button',type:'button',title,onclick:()=>{
  const current=getData(),names=libraryShelfNames(current,kind);
  const rows=Array.isArray(current?.[kind])?current[kind]:[];
  const body=h('div',{class:'form shelf-manager'},h('p',{class:'hint'},tr('Drag a shelf by its handle, or focus the handle and use the arrow keys. To remove a shelf, choose where its titles should go.','Arrastra un estante desde su asa o usa las flechas al seleccionarla. Para eliminar un estante, elige adónde mover sus títulos.')));
  const sheet=openSheet({title,body,size:'small'});
  if(!names.length){body.append(h('p',{},tr('No shelves yet. Use New shelf to create one.','No hay estantes. Usa Nuevo estante para crear uno.')));return;}
  let saving=false;
  const sections=new Map();
  const order=createShelfOrder({host:body,language,reorder:async(name,target)=>{
   if(saving)return;
   saving=true;
   try{
    await reorder(name,target);
    for(const shelf of libraryShelfNames(getData(),kind)){
     const section=sections.get(shelf);if(section)body.append(section);
    }
   }finally{saving=false;}
  }});
  for(const name of names){
   const count=rows.filter(row=>(row.shelf||'Collection')===name).length;
   const others=names.filter(s=>s!==name);
   const blocked=!others.length&&(kind==='games'||count>0);
   const destination=count&&others.length?h('select',{'aria-label':tr('Destination for '+name,'Destino de '+name)},
    h('option',{value:''},tr('Choose destination…','Elige un destino…')),
    others.map(s=>h('option',{value:s},s))):null;
   const error=h('p',{class:'hint',role:'status'});
   const button=h('button',{class:'btn small danger',type:'button',disabled:blocked||!!destination,onclick:async()=>{
    if(saving)return;saving=true;button.disabled=true;error.textContent='';
    try{await remove(name,destination?.value||null);sheet.close();toast(tr('Removed shelf: '+name,'Estante eliminado: '+name));}
    catch(err){console.warn('Shelf removal failed',err);error.textContent=tr('Could not remove this shelf. Reopen the manager and try again.','No se pudo eliminar el estante. Abre el administrador e inténtalo de nuevo.');button.disabled=false;}
    finally{saving=false;}
   }},tr('Remove shelf','Eliminar estante'));
   destination?.addEventListener('change',()=>{button.disabled=!destination.value;});
   const section=order.target(h('section',{class:'shelf-manager-row',dataset:{shelf:name}},
    h('div',{class:'shelf-manager-head'},order.handle(name,{disabled:names.length<2}),h('strong',{},name),h('small',{},count+' '+tr(count===1?'title':'titles',count===1?'título':'títulos'))),
    blocked?h('p',{class:'hint'},tr('Create another shelf before removing this one.','Crea otro estante antes de eliminar este.')):null,
    destination,button,error),name);
   sections.set(name,section);body.append(section);
  }
 }},title);
}

// Fixed geometry, independent of the original artwork's pixel dimensions.
const CASES=Object.freeze({games:[112,168,13],films:[112,168,13],books:[112,168,19],albums:[124,124,8],inventory:[104,104,8]});
export function shelfDragDimensions(kind){return [...(CASES[kind]||CASES.games)];}
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
export function shelfDragPose(dx,dy,over=false,reduced=false){
 if(reduced)return {rx:0,ry:0,rz:0};
 const damp=over ? .35 : 1;
 return {rx:clamp(-dy*.65+9,-38,38)*damp,ry:clamp(dx*.75-10,-48,48)*damp,rz:clamp(dx*.24-dy*.09-4,-22,22)*damp};
}

function makeAvatar(button,kind,title){
 const [w,ht,depth]=shelfDragDimensions(kind);
 if(kind==='inventory'){
  // Preserve the real sprite or photo silhouette: no rectangular case or
  // resolution-dependent native drag image.
  const original=button.querySelector('.art');
  const art=original?.cloneNode(true)||h('span',{class:'inventory-avatar-fallback'},title);
  art.classList.remove('art');art.classList.add('inventory-avatar-art');
  art.removeAttribute('id');art.removeAttribute('style');
  art.querySelectorAll('img').forEach(img=>{img.loading='eager';img.draggable=false;});
  // Namespaced SVG definitions avoid collisions with the original tile.
  const prefix='held-'+Math.random().toString(36).slice(2)+'-';
  const ids=new Map();
  art.querySelectorAll('[id]').forEach(n=>{const id=n.id;ids.set(id,prefix+id);n.id=prefix+id;});
  if(ids.size)for(const n of art.querySelectorAll('*'))for(const a of [...n.attributes]){
   let v=a.value.replace(/url\(#([^)]*)\)/g,(m,id)=>ids.has(id)?'url(#'+ids.get(id)+')':m);
   if((a.localName==='href')&&v.startsWith('#')&&ids.has(v.slice(1)))v='#'+ids.get(v.slice(1));
   if(v!==a.value)n.setAttributeNS(a.namespaceURI,a.name,v);
  }
  const object=h('div',{class:'shelf-avatar-object inventory-avatar-object'},art);
  const node=h('div',{class:'shelf-avatar shelf-avatar-inventory','aria-hidden':'true'},h('div',{class:'shelf-avatar-shadow'}),object);
  node.style.setProperty('--case-w',w+'px');node.style.setProperty('--case-h',ht+'px');
  document.body.append(node);
  return {node,object,w,ht};
 }
 const original=button.querySelector('.library-cover-art')||button.querySelector('img,.game-placeholder');
 const art=original?.cloneNode(true)||h('span',{class:'shelf-avatar-placeholder'},title);
 art.removeAttribute('id');art.removeAttribute('style');art.removeAttribute('draggable');
 art.querySelectorAll('[id]').forEach(n=>n.removeAttribute('id'));
 const layers=Array.from({length:Math.ceil(depth/2)},(_,i)=>{
  const layer=h('div',{class:'shelf-avatar-layer'});
  layer.style.transform='translateZ('+(-depth+i*2)+'px)';
  return layer;
 });
 const face=h('div',{class:'shelf-avatar-face'},art);
 const object=h('div',{class:'shelf-avatar-object'},...layers,h('div',{class:'shelf-avatar-spine'},h('span',{},title)),h('div',{class:'shelf-avatar-edge'}),h('div',{class:'shelf-avatar-top'}),h('div',{class:'shelf-avatar-bottom'}),face);
 const node=h('div',{class:'shelf-avatar shelf-avatar-'+kind,'aria-hidden':'true'},h('div',{class:'shelf-avatar-shadow'}),object);
 node.style.setProperty('--case-w',w+'px');node.style.setProperty('--case-h',ht+'px');node.style.setProperty('--case-depth',depth+'px');
 document.body.append(node);
 return {node,object,w,ht};
}

export function createShelfDrag({host,language,kind='games',shelves,move,reorder,labelFor=name=>name}){
 const es=()=>language()==='es';
 const tr=(en,spanish)=>es()?spanish:en;
 const inventoryMode=kind==='inventory';
 const reduced=()=>document.documentElement.classList.contains('reduce-animations')||document.documentElement.dataset.spriteMotion==='static'||Boolean(globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
 const dock=h('div',{class:'shelf-drag-dock',hidden:true});
 const hint=h('p',{class:'shelf-drag-hint'},inventoryMode?tr('Drag an item to a place, or focus it and press M.','Arrastra un objeto a un lugar o selecciónalo y pulsa M.'):tr('Drag a cover to another shelf. Focus a cover and press M to move it.','Arrastra una portada a otro estante. Selecciona una portada y pulsa M para moverla.'));
 if(reorder)hint.textContent=tr('Drag a cover onto another cover to reorder it, or onto another shelf to move it.','Arrastra una portada sobre otra para reordenarla o a otro estante para moverla.');
 const destinations=h('div',{class:'shelf-drag-destinations'});
 const label=h('strong',{'aria-live':'polite'});
 const cancel=h('button',{type:'button',class:'btn small',onclick:()=>finish(true)},tr('Cancel','Cancelar'));
 const panel=h('div',{class:'shelf-drag-panel',hidden:true},h('div',{class:'shelf-drag-heading'},label,cancel),destinations);
 dock.hidden=false;dock.append(hint,panel);
 let current=null,busy=false,blockClickUntil=0,grab=null;
 function clearGrab(){
  const g=grab;if(!g)return;
  grab=null;cancelAnimationFrame(g.frame||0);
  window.removeEventListener('blur',cancelPointer);
  window.removeEventListener('keydown',escapePointer,true);
  document.removeEventListener('visibilitychange',visibility);
  if(g.button.hasPointerCapture?.(g.id))g.button.releasePointerCapture(g.id);
  document.documentElement.classList.remove('shelf-object-grabbing');
  return g;
 }
 function finish(focus=false){
  const source=current?.button;
  const g=clearGrab();g?.avatar?.node.remove();
  current=null;panel.hidden=true;hint.hidden=false;host.classList.remove('shelf-drag-active');
  host.querySelectorAll('.shelf-drag-source,.shelf-drag-over,.shelf-drag-eligible').forEach(x=>x.classList.remove('shelf-drag-source','shelf-drag-over','shelf-drag-eligible'));
  if(focus&&source?.isConnected)source.focus();
 }
 function cancelPointer(){
  if(grab?.active)blockClickUntil=Date.now()+450;
  finish();
 }
 function escapePointer(e){if(e.key==='Escape'){e.preventDefault();e.stopPropagation();cancelPointer();}}
 function visibility(){if(document.hidden)cancelPointer();}
 async function transfer(item,to,undo=false){
  if(busy||!item||to===item.from)return;
  busy=true;
  try{
   await move(item.id,to,item.from);
   const destination=labelFor(to);
   const message=tr('Moved '+item.title+' to '+destination,'Se movió '+item.title+' a '+destination);
   toast(message,undo?{}:{action:{label:tr('Undo','Deshacer'),onClick:()=>void transfer({...item,from:to},item.from,true)}});
  }catch(error){console.warn('Shelf move failed',error);toast(tr('Could not move item. Refresh and try again.','No se pudo mover. Actualiza e inténtalo de nuevo.'));}
  finally{busy=false;}
 }
 function animateLanding(g,target){
  if(!g?.avatar)return;
  const {node,object,w,ht}=g.avatar;
  if(reduced()||!target?.isConnected||!node.animate){node.remove();return;}
  const r=target.getBoundingClientRect();
  const x=clamp(g.x,r.left+Math.min(w/2,r.width/2),r.right-Math.min(w/2,r.width/2));
  const y=clamp(g.y,r.top+Math.min(ht/2,r.height/2),r.bottom-Math.min(ht/2,r.height/2));
  const from=node.style.transform;
  object.style.transform='rotateX(0deg) rotateY(0deg) rotateZ(0deg)';
  const a=node.animate([{transform:from,opacity:1},{transform:'translate3d('+(x-w/2)+'px,'+(y-ht/2)+'px,0) scale(.82)',opacity:.85,offset:.65},{transform:'translate3d('+(x-w/2)+'px,'+(y-ht/2)+'px,0) scale(.68)',opacity:0}],{duration:220,easing:'cubic-bezier(.2,.8,.25,1)',fill:'forwards'});
  a.finished.then(()=>node.remove(),()=>node.remove());
  setTimeout(()=>node.remove(),350);
 }
 function drop(to,node){
  if(current&&reorder&&to===current.from&&node.dataset.orderId){
   const {id,from}=current;
   blockClickUntil=Date.now()+450;finish();busy=true;
   Promise.resolve(reorder(id,node.dataset.orderId,from)).catch(()=>toast(tr('Could not reorder item','No se pudo reordenar'))).finally(()=>{busy=false;});
   return;
  }
  if(!current||to===current.from)return;
  const item=current;blockClickUntil=Date.now()+450;
  const g=clearGrab();if(g?.avatar)animateLanding(g,node);
  finish();void transfer(item,to);
 }
 function target(node,to){node.dataset.shelfDrop=to;return node;}
 function begin(button,row,from,keyboard){
  if(busy)return false;
  const names=[...new Set(shelves())].filter(x=>x!==from);
  if(!names.length&&(keyboard||!reorder)){toast(inventoryMode?tr('Create another place first.','Crea otro lugar primero.'):tr('Create another shelf first.','Crea otro estante primero.'));return false;}
  current={id:row.id,title:row.title,from,button};
  label.textContent=tr('Move '+row.title+' to…','Mover '+row.title+' a…');
  replace(destinations,names.map(name=>{
   const b=h('button',{type:'button',class:'btn shelf-drag-destination',onclick:()=>drop(name,b)},labelFor(name));
   return target(b,name);
  }));
  host.classList.add('shelf-drag-active');button.classList.add('shelf-drag-source');
  host.querySelectorAll('[data-shelf-drop]').forEach(x=>{if(x.dataset.shelfDrop!==from)x.classList.add('shelf-drag-eligible');});
  panel.hidden=false;hint.hidden=true;
  if(keyboard)destinations.querySelector('button')?.focus();
  return true;
 }
 function hit(g){
  const node=document.elementFromPoint(g.tx,g.ty)?.closest('[data-shelf-drop]');
  const valid=node&&host.contains(node)&&(node.dataset.shelfDrop!==current?.from||node.dataset.orderId&&node!==current?.button)?node:null;
  if(g.over!==valid){g.over?.classList.remove('shelf-drag-over');valid?.classList.add('shelf-drag-over');g.over=valid;}
  return valid;
 }
 function tick(now){
  const g=grab;if(!g?.active)return;
  if(!host.isConnected||!g.button.isConnected||host.closest('[hidden]')){cancelPointer();return;}
  const dt=clamp((now-(g.last||now-16))/16.67,.3,2.5);g.last=now;
  scrollNearEdge(g.tx,g.ty,dt);hit(g);
  const quiet=reduced(),dx=g.tx-g.x,dy=g.ty-g.y;
  const ease=quiet?1:1-Math.pow(.68,dt);
  g.x+=dx*ease;g.y+=dy*ease;
  const pose=shelfDragPose(dx,dy,!!g.over,quiet),mix=quiet?1:1-Math.pow(.78,dt);
  // Velocity-continuous interpolation for the held physical sprite's tilt.
  // Ola is local, pinned, and only sampled inside the existing drag frame loop.
  const axes=['rx','ry','rz'];
  if(quiet){
   g.tilt=null;for(const k of axes)g[k]=0;
  }else{
   try{
    if(!g.tilt)g.tilt=Ola({rx:g.rx,ry:g.ry,rz:g.rz},105);
    if(axes.some(k=>Math.abs(g.tilt['$'+k]-pose[k])>.35))g.tilt.set(pose);
    for(const k of axes)g[k]=clamp(g.tilt[k],-48,48);
   }catch{
    // Browser wall-clock changes must not interrupt dragging.
    g.tilt=null;for(const k of axes)g[k]+=(pose[k]-g[k])*mix;
   }
  }
  const {node,object,w,ht}=g.avatar;
  node.style.transform='translate3d('+(g.x-w/2)+'px,'+(g.y-ht/2-9)+'px,0)';
  object.style.transform='rotateX('+g.rx+'deg) rotateY('+g.ry+'deg) rotateZ('+g.rz+'deg)';
  node.classList.toggle('shelf-avatar-ready',!!g.over);
  g.frame=requestAnimationFrame(tick);
 }
 function cover(button,row,from){
  if(reorder){button.dataset.orderId=row.id;button.dataset.shelfDrop=from;button.style.touchAction='none';}
  button.draggable=false;button.classList.add('shelf-grabbable');
  button.title=inventoryMode?tr('Drag to another place, or press M to move','Arrastra a otro lugar o pulsa M para mover'):tr('Drag to another shelf, or press M to move','Arrastra a otro estante o pulsa M para mover');
  button.setAttribute('aria-keyshortcuts','M');
  button.querySelectorAll('img').forEach(img=>{img.draggable=false;});
  button.addEventListener('dragstart',e=>e.preventDefault());
  button.addEventListener('pointerdown',e=>{
   if(e.button!==0||!e.isPrimary||(e.pointerType==='touch'&&!reorder)||busy)return;
   finish();
   grab={button,id:e.pointerId,startX:e.clientX,startY:e.clientY,tx:e.clientX,ty:e.clientY,active:false};
   try{button.setPointerCapture(e.pointerId);}catch{grab=null;return;}
   window.addEventListener('blur',cancelPointer);
   window.addEventListener('keydown',escapePointer,true);
   document.addEventListener('visibilitychange',visibility);
  });
  button.addEventListener('pointermove',e=>{
   const g=grab;if(!g||g.id!==e.pointerId)return;
   if(e.pointerType==='mouse'&&!(e.buttons&1)){cancelPointer();return;}
   g.tx=e.clientX;g.ty=e.clientY;
   if(!g.active){
    if(Math.hypot(g.tx-g.startX,g.ty-g.startY)<7)return;
    blockClickUntil=Date.now()+450;
    if(!begin(button,row,from,false)){clearGrab();return;}
    g.active=true;g.x=g.tx;g.y=g.ty;g.rx=0;g.ry=0;g.rz=0;
    g.avatar=makeAvatar(button,kind,row.title);
    document.documentElement.classList.add('shelf-object-grabbing');
    tick(performance.now());
   }
   e.preventDefault();
  });
  button.addEventListener('pointerup',e=>{
   const g=grab;if(!g||g.id!==e.pointerId)return;
   if(!g.active){clearGrab();return;}
   e.preventDefault();g.tx=e.clientX;g.ty=e.clientY;
   const dest=hit(g);blockClickUntil=Date.now()+450;
   if(dest)drop(dest.dataset.shelfDrop,dest);else finish();
  });
  button.addEventListener('pointercancel',e=>{if(grab?.id===e.pointerId)cancelPointer();});
  button.addEventListener('lostpointercapture',e=>{if(grab?.id===e.pointerId)cancelPointer();});
  button.addEventListener('click',e=>{if(e.detail&&Date.now()<blockClickUntil){e.preventDefault();e.stopImmediatePropagation();}},true);
  button.addEventListener('keydown',e=>{if(e.key.toLowerCase()==='m'&&!e.ctrlKey&&!e.metaKey&&!e.altKey){e.preventDefault();finish();begin(button,row,from,true);}});
  return button;
 }
 dock.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();finish(true);}});
 return {dock,target,cover,cancel:()=>cancelPointer()};
}
