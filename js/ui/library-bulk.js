import {h,replace,openSheet,toast} from './dom.js';
import {libraryShelfNames} from './shelf-drag.js';
import {applyLibraryBulkEdit,LIBRARY_KEYS} from '../data/library-bulk.js';

export function openLibraryBulkEditor({store,kind,labels,statuses,es,onChange}){
 const t=(en,sp)=>es?sp:en;
 const categories=Object.keys(LIBRARY_KEYS);
 let loaded=[],selected=new Set(),busy=false,closed=false,loadId=0;
 const opt=(value,label)=>h('option',{value},label);
 const category=h('select',{onchange:load},categories.map(k=>opt(k,labels[k])));
 category.value=kind;
 const query=h('input',{type:'search',oninput:draw,'aria-label':t('Filter titles','Filtrar títulos')});
 query.placeholder=t('Filter titles','Filtrar títulos');
 const field=h('select',{onchange:drawValues},opt('shelf',t('Shelf','Estante')),opt('status',t('Status','Estado')),opt('tagColor',t('Color tag','Etiqueta de color')));
 const value=h('select');
 const rows=h('div',{class:'library-bulk-rows'});
 const status=h('p',{role:'status'});
 const error=h('p',{role:'alert',class:'form-error'});
 const selectAll=h('button',{class:'btn small',type:'button',onclick:()=>{for(const row of visible())selected.add(row.id);draw();}},t('Select shown','Seleccionar visibles'));
 const clear=h('button',{class:'btn small',type:'button',onclick:()=>{selected.clear();draw();}},t('Clear selection','Limpiar selección'));
 const apply=h('button',{class:'btn primary',type:'button',onclick:save},t('Apply to selected','Aplicar a seleccionados'));
 const controls=h('fieldset',{class:'form'},h('legend',{},t('Choose titles and a change','Elige títulos y un cambio')),
  h('label',{},t('Collection','Colección'),category),query,h('div',{class:'inline-actions'},selectAll,clear),rows,status,
  h('label',{},t('Change','Cambiar'),field),h('label',{},t('New value','Nuevo valor'),value),apply);
 const sheet=openSheet({title:t('Bulk edit library','Editar biblioteca en lote'),body:h('div',{},controls,error),onClose:()=>{closed=true;}});
 function visible(){
  const q=query.value.trim().toLocaleLowerCase();
  return loaded.filter(row=>String(row.title??'').toLocaleLowerCase().includes(q));
 }
 function syncSelection(){
  status.textContent=t('Selected: ','Seleccionados: ')+selected.size;
  apply.disabled=busy||!selected.size||!value.options.length;
 }
 function draw(){
  replace(rows,...visible().map(row=>{
   const checkbox=h('input',{type:'checkbox',checked:selected.has(row.id),onchange:e=>{
    if(e.target.checked)selected.add(row.id);else selected.delete(row.id);syncSelection();
   }});
   return h('label',{class:'check'},checkbox,h('span',{},row.title));
  }));
  syncSelection();
 }
 let doc=null;
 function drawValues(){
  const k=category.value;
  const options=field.value==='shelf'?libraryShelfNames(doc,k).map(name=>[name,name]):
   field.value==='status'?statuses[k]:
   [['',t('No color','Sin color')],['red',t('Red','Rojo')],['orange',t('Orange','Naranja')],['yellow',t('Yellow','Amarillo')],['green',t('Green','Verde')],['blue',t('Blue','Azul')],['purple',t('Purple','Morado')],['pink',t('Pink','Rosa')],['gray',t('Gray','Gris')]];
  replace(value,...options.map(([v,label])=>opt(v,label)));
  syncSelection();
 }
 async function load(){
  const id=++loadId,k=category.value;
  busy=true;selected=new Set();loaded=[];doc=null;query.value='';error.textContent='';draw();
  try{
   const next=await store.getSetting(LIBRARY_KEYS[k]);
   if(closed||id!==loadId)return;
   doc=next;loaded=next?.[k]||[];drawValues();
  }catch(e){if(id===loadId)error.textContent=t('Could not load titles.','No se pudieron cargar los títulos.');}
  finally{if(id===loadId){busy=false;draw();}}
 }
 async function save(){
  if(busy||apply.disabled)return;
  busy=controls.disabled=true;error.textContent='';
  try{
   const receipt=await applyLibraryBulkEdit(store,{kind:category.value,ids:[...selected],field:field.value,value:value.value||null});
   sheet.close();
   await onChange().catch(()=>toast(t('Reload to see the saved changes.','Recarga para ver los cambios guardados.')));
   toast(t('Updated titles: ','Títulos actualizados: ')+receipt.count,receipt.count?{ms:20000,
    action:{label:t('Undo','Deshacer'),onClick:async()=>{
     try{const count=await receipt.undo();await onChange();toast(t('Undone: ','Revertidos: ')+count+'/'+receipt.count);}
     catch{toast(t('Could not undo the edit.','No se pudo deshacer el cambio.'));}
    }}}:undefined);
  }catch(e){
   if(closed)toast(t('Could not refresh the library.','No se pudo actualizar la biblioteca.'));
   else error.textContent=t('Could not apply the edit.','No se pudo aplicar el cambio.');
  }finally{busy=controls.disabled=false;syncSelection();}
 }
 void load();
}
