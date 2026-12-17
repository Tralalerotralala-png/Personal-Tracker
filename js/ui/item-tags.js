import { toast } from './dom.js';
const COLORS=[
 {id:'red',name:'Red',hex:'#dc4545'},
 {id:'orange',name:'Orange',hex:'#e58b36'},
 {id:'yellow',name:'Yellow',hex:'#d6b43b'},
 {id:'green',name:'Green',hex:'#39a66a'},
 {id:'blue',name:'Blue',hex:'#438bd8'},
 {id:'purple',name:'Purple',hex:'#9465cf'},
 {id:'pink',name:'Pink',hex:'#d66ca5'},
 {id:'gray',name:'Gray',hex:'#87909b'},
];
let styleReady=false,menu=null,onOutside=null,onEscape=null;
function ensureStyles(){
 if(styleReady)return;
 styleReady=true;
 const style=document.createElement('style');
 style.textContent=`
 .tracker-item-tag{position:absolute;z-index:4;top:7px;left:7px;display:inline-flex;align-items:center;gap:5px;padding:4px 7px;border-radius:999px;background:var(--panel,#20242c);color:white;font:600 10px/1.2 system-ui;box-shadow:0 1px 5px #0006;pointer-events:none}
 .tracker-item-tag-dot{width:9px;height:9px;border-radius:50%;display:inline-block;flex:none}
 .tracker-tag-menu{position:fixed;z-index:10050;min-width:190px;padding:10px;border:1px solid var(--border,#555);border-radius:12px;background:var(--panel,#20242c);color:var(--text,#fff);box-shadow:0 10px 34px #0008}
 .tracker-tag-menu[hidden]{display:none}
 .tracker-tag-menu-title{font:600 13px system-ui;margin:0 0 8px}
 .tracker-tag-colors{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px}
 .tracker-tag-color{display:flex;align-items:center;justify-content:center;gap:5px;min-height:34px;border:1px solid var(--border,#555);border-radius:8px;background:transparent;color:inherit;font:12px system-ui;cursor:pointer}
 .tracker-tag-color[aria-checked="true"]{outline:2px solid var(--accent,#7eb6ff)}
 .tracker-tag-color:hover{background:var(--hover,rgba(128,128,128,.18))}
 .tracker-tag-swatch{width:11px;height:11px;border-radius:50%;display:inline-block}
 .tracker-tag-clear,.tracker-tag-action{width:100%;margin-top:8px;padding:7px;border:1px solid var(--border,#555);border-radius:8px;background:transparent;color:inherit;cursor:pointer;text-align:start}
 .tracker-cover-repair{position:absolute;z-index:4;top:7px;right:7px;width:8px;height:8px;border-radius:50%;background:#dc4545;box-shadow:0 0 0 1px #fff;pointer-events:none}
 `;
 document.head.append(style);
}
function closeMenu(){
 if(!menu)return;
 menu.hidden=true;
 document.removeEventListener('pointerdown',onOutside,true);
 document.removeEventListener('keydown',onEscape,true);
}
function menuNode(){
 if(menu)return menu;
 menu=document.createElement('div');
 menu.className='tracker-tag-menu';
 menu.setAttribute('role','menu');
 menu.hidden=true;
 document.body.append(menu);
 onOutside=event=>{if(!menu.contains(event.target))closeMenu();};
 onEscape=event=>{if(event.key==='Escape'){event.preventDefault();closeMenu();}};
 return menu;
}
function placeMenu(x,y){
 const node=menuNode();
 node.hidden=false;
 const rect=node.getBoundingClientRect();
 node.style.left=Math.max(8,Math.min(x,innerWidth-rect.width-8))+'px';
 node.style.top=Math.max(8,Math.min(y,innerHeight-rect.height-8))+'px';
 document.addEventListener('pointerdown',onOutside,true);
 document.addEventListener('keydown',onEscape,true);
}
export function createItemTagger({save,saveRepair,language=()=> 'en'}){
 ensureStyles();
 function paint(node,row){
  node.querySelector(':scope > .tracker-item-tag')?.remove();
  node.querySelector(':scope > .tracker-cover-repair')?.remove();
  if(row.tagColor){
   const color=COLORS.find(item=>item.id===row.tagColor);
   if(color){
    const badge=document.createElement('span');badge.className='tracker-item-tag';
    const dot=document.createElement('i');dot.className='tracker-item-tag-dot';dot.style.background=color.hex;badge.append(dot);
    badge.title=color.name;
    node.append(badge);
   }
  }
  if(row.coverRepair){
   const mark=document.createElement('i');mark.className='tracker-cover-repair';
   mark.title=language()==='es'?'Portada marcada para reparar':'Cover marked for repair';
   node.append(mark);
  }
 }
 function open(node,row,x,y){
  const es=language()==='es';
  const panel=menuNode();
  panel.replaceChildren();
  const heading=document.createElement('p');heading.className='tracker-tag-menu-title';heading.textContent=es?'Etiqueta de color':'Choose a colour tag';panel.append(heading);
  const grid=document.createElement('div');grid.className='tracker-tag-colors';
  async function choose(color){
   const previous=row.tagColor||null;
   row.tagColor=color||null;
   paint(node,row);
   closeMenu();
   try{await save(row,color);}
   catch(error){row.tagColor=previous;paint(node,row);console.warn('Could not save item tag',error);}
  }
  for(const color of COLORS){
   const button=document.createElement('button');button.type='button';button.className='tracker-tag-color';button.setAttribute('role','menuitemradio');
   button.setAttribute('aria-checked',String(row.tagColor===color.id));
   const swatch=document.createElement('span');swatch.className='tracker-tag-swatch';swatch.style.background=color.hex;
   const label=document.createElement('span');label.textContent=color.name;
   button.append(swatch,label);button.addEventListener('click',()=>void choose(color.id));grid.append(button);
  }
  panel.append(grid);
  const repair=document.createElement('button');repair.type='button';repair.className='tracker-tag-action';
  repair.textContent=row.coverRepair?(es?'Quitar marca de portada':'Clear cover repair'):(es?'Marcar portada para reparar':'Mark cover for repair');
  repair.addEventListener('click',async()=>{
   const previous=!!row.coverRepair;
   row.coverRepair=!previous;
   paint(node,row);
   closeMenu();
   try{await saveRepair?.(row,row.coverRepair);}
   catch(error){row.coverRepair=previous;paint(node,row);console.warn('Could not save cover repair mark',error);}
  });
  panel.append(repair);
  const copy=document.createElement('button');copy.type='button';copy.className='tracker-tag-action';
  copy.textContent=es?'Copiar título':'Copy title';
  copy.addEventListener('click',async()=>{
   closeMenu();
   try{await navigator.clipboard.writeText(String(row.title||''));toast(es?'Título copiado':'Title copied');}
   catch(error){console.warn('Could not copy title',error);toast(es?'No se pudo copiar':'Could not copy the title');}
  });
  panel.append(copy);
  const clear=document.createElement('button');clear.type='button';clear.className='tracker-tag-clear';clear.textContent=es?'Quitar etiqueta':'Remove tag';
  clear.addEventListener('click',()=>void choose(null));panel.append(clear);
  placeMenu(x,y);
 }
 function attach(node,row){
  if(!node||!row||node.dataset.tagMenu==='1'){if(node&&row)paint(node,row);return node;}
  node.dataset.tagMenu='1';
  let hold=0,held=false;
  node.addEventListener('contextmenu',event=>{
   event.preventDefault();event.stopPropagation();
   open(node,row,event.clientX,event.clientY);
  });
  node.addEventListener('pointerdown',event=>{
   if(event.pointerType==='mouse')return;
   held=false;
   hold=window.setTimeout(()=>{held=true;open(node,row,event.clientX,event.clientY);},480);
  });
  for(const type of ['pointerup','pointerleave','pointercancel'])node.addEventListener(type,()=>window.clearTimeout(hold));
  node.addEventListener('click',event=>{if(!held)return;held=false;event.preventDefault();event.stopPropagation();},true);
  node.addEventListener('keydown',event=>{
   if(event.key!=='ContextMenu'&&!(event.shiftKey&&event.key==='F10'))return;
   event.preventDefault();
   const box=node.getBoundingClientRect();
   open(node,row,box.left,box.bottom);
  });
  paint(node,row);
  return node;
 }
 return {attach};
}
