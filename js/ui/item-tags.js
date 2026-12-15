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
let styleReady=false;
function ensureStyles(){
 if(styleReady)return;
 styleReady=true;
 const style=document.createElement('style');
 style.textContent=`
 .tracker-item-tag{position:absolute;z-index:4;top:7px;left:7px;display:inline-flex;align-items:center;gap:5px;padding:4px 7px;border-radius:999px;background:var(--panel,#20242c);color:white;font:600 10px/1.2 system-ui;box-shadow:0 1px 5px #0006;pointer-events:none}
 .tracker-item-tag-dot{width:9px;height:9px;border-radius:50%;display:inline-block;flex:none}
 .tracker-tag-menu{position:fixed;z-index:10050;min-width:190px;padding:10px;border:1px solid var(--border,#555);border-radius:12px;background:var(--panel,#20242c);color:var(--text,#fff);box-shadow:0 10px 34px #0008}
 .tracker-tag-menu-title{font:600 13px system-ui;margin:0 0 8px}
 .tracker-tag-colors{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px}
 .tracker-tag-color{display:flex;align-items:center;justify-content:center;gap:5px;min-height:34px;border:1px solid var(--border,#555);border-radius:8px;background:transparent;color:inherit;font:12px system-ui;cursor:pointer}
 .tracker-tag-color:hover{background:var(--hover,rgba(128,128,128,.18))}
 .tracker-tag-swatch{width:11px;height:11px;border-radius:50%;display:inline-block}
 .tracker-tag-clear{width:100%;margin-top:8px;padding:7px;border:1px solid var(--border,#555);border-radius:8px;background:transparent;color:inherit;cursor:pointer}
 `;
 document.head.append(style);
}
export function createItemTagger({save,language=()=> 'en'}){
 ensureStyles();
 function attach(node,row){
  if(!node||!row)return node;
  node.addEventListener('contextmenu',event=>{
   event.preventDefault();event.stopPropagation();
   document.querySelectorAll('.tracker-tag-menu').forEach(menu=>menu.remove());
   const es=language()==='es';
   const menu=document.createElement('div');menu.className='tracker-tag-menu';menu.setAttribute('role','menu');
   const heading=document.createElement('p');heading.className='tracker-tag-menu-title';heading.textContent=es?'Etiqueta de color':'Choose a colour tag';menu.append(heading);
   const grid=document.createElement('div');grid.className='tracker-tag-colors';
   const close=()=>{menu.remove();document.removeEventListener('pointerdown',outside,true);document.removeEventListener('keydown',escape,true);};
   const outside=e=>{if(!menu.contains(e.target))close();};
   const escape=e=>{if(e.key==='Escape')close();};
   async function choose(color){
    for(const button of grid.querySelectorAll('button'))button.disabled=true;
    try{await save(row,color);row.tagColor=color||null;paint(node,row,es);}
    catch(error){console.warn('Could not save item tag',error);}
    close();
   }
   for(const color of COLORS){
    const button=document.createElement('button');button.type='button';button.className='tracker-tag-color';button.setAttribute('role','menuitem');
    const swatch=document.createElement('span');swatch.className='tracker-tag-swatch';swatch.style.background=color.hex;
    const label=document.createElement('span');label.textContent=color.name;
    button.append(swatch,label);button.addEventListener('click',()=>void choose(color.id));grid.append(button);
   }
   menu.append(grid);
   const clear=document.createElement('button');clear.type='button';clear.className='tracker-tag-clear';clear.textContent=es?'Quitar etiqueta':'Remove tag';clear.addEventListener('click',()=>void choose(null));menu.append(clear);
   document.body.append(menu);
   const rect=menu.getBoundingClientRect();menu.style.left=Math.max(8,Math.min(event.clientX,innerWidth-rect.width-8))+'px';menu.style.top=Math.max(8,Math.min(event.clientY,innerHeight-rect.height-8))+'px';
   document.addEventListener('pointerdown',outside,true);document.addEventListener('keydown',escape,true);
  });
  paint(node,row,language()==='es');
  return node;
 }
 function paint(node,row,es){
  node.querySelector(':scope > .tracker-item-tag')?.remove();
  if(!row.tagColor)return;
  const color=COLORS.find(item=>item.id===row.tagColor);if(!color)return;
  if(getComputedStyle(node).position==='static')node.style.position='relative';
  const badge=document.createElement('span');badge.className='tracker-item-tag';
  const dot=document.createElement('i');dot.className='tracker-item-tag-dot';dot.style.background=color.hex;badge.append(dot);
  if(row.tagColor==='red'){const text=document.createElement('span');text.textContent=es?'Revisar portada':'Cover work';badge.append(text);}
  badge.title=row.tagColor==='red'?(es?'Necesita trabajo en la portada':'Cover needs work'):(es?'Etiqueta '+color.name:'Tag: '+color.name);
  node.append(badge);
 }
 return {attach};
}
