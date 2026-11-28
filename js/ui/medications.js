// Medication scheduling and dose-history tracking.
import { h, openSheet, replace } from './dom.js';
import { todayKeyLocal, groupByDay } from '../calendar/recurrence.js';
import { uuid } from '../data/util.js';
export function medicationEvent(name, dose, date, time, daily) {
  if (!name.trim() || !dose.trim() || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) throw Error('Enter a medication, prescribed dose, date and time.');
  const start = new Date(`${date}T${time}:00`);
  if (!Number.isFinite(+start) || todayKeyLocal(start) !== date) throw Error('Invalid date.');
  return {title: `${name.trim()} — ${dose.trim()}`, starts_at:start.toISOString(), all_day:false, rrule:daily?'FREQ=DAILY':null, color:'#79b8af', notes:'Medication schedule. Follow your prescribed instructions.', source:'local', external_uid:`medication:${uuid()}`};
}
import { language } from './language.js';
import { loadHealthSnapshot,createLinkedMedicationSchedule,setScheduledDoseStatus,usePackItem,undoUsageLog,occurrenceLog } from '../data/med-health.js';
export async function openMedications(store,{initialDate=todayKeyLocal(),initialItemId=null,focusReading=false}={}){
 const tr=(en,es)=>language()==='es'?es:en,body=h('div',{class:'health-panel'});
 const sheet=openSheet({title:tr('Medications & health','Medicamentos y salud'),body});
 const error=h('p',{role:'alert'}),doseList=h('div',{}),history=h('div',{});
 let snap=await loadHealthSnapshot(store),busy=false;
 const field=(en,es,type='text',value='')=>{const input=h('input',{type,value,required:true});return {input,el:h('label',{},tr(en,es),input)};};
 const sortedItems=()=>[...snap.items].sort((a,b)=>{const pharmacy=i=>snap.categories.some(c=>c.id===i.category_id&&/pharmacy|farmacia/i.test(c.name));return Number(pharmacy(b)&&b.quantity>0)-Number(pharmacy(a)&&a.quantity>0)||a.name.localeCompare(b.name);});
 const itemSelect=()=>h('select',{},h('option',{value:''},tr('Unlinked','Sin vincular')),sortedItems().map(i=>h('option',{value:i.id},i.name+' ('+i.quantity+')')));
 const link=itemSelect(),related=itemSelect(),prn=itemSelect();link.value=initialItemId||'';related.value=initialItemId||'';prn.value=initialItemId||'';
 const name=field('Medication','Medicamento'),dose=field('Prescribed dose (include units)','Dosis prescrita (incluye unidades)'),date=field('Start date','Fecha inicial','date',initialDate),time=field('Time','Hora','time','08:00'),units=field('Units per dose','Unidades por dosis','number','1');
 units.input.min='1';units.input.step='1';
 const repeat=h('select',{},[['',tr('Once','Una vez')],['DAILY',tr('Daily','Diario')],['WEEKLY',tr('Weekly','Semanal')],['BIWEEKLY',tr('Every two weeks','Cada dos semanas')]].map(([v,l])=>h('option',{value:v},l)));
 const auto=h('input',{type:'checkbox',checked:true});
 const weekdays=[1,2,3,4,5,6,0].map(i=>({i,input:h('input',{type:'checkbox'}),label:new Intl.DateTimeFormat(language()==='es'?'es-MX':'en',{weekday:'short',timeZone:'UTC'}).format(new Date(Date.UTC(2026,10,1+i)))}));
 const weekdaysEl=h('div',{class:'inline-actions'},weekdays.map(w=>h('label',{},w.input,w.label)));
 function fill(){const item=snap.items.find(i=>i.id===link.value);if(item){name.input.value=item.name;dose.input.value=snap.tracking[item.id]?.dose_label||'';units.input.value=snap.tracking[item.id]?.units_per_use||1;auto.checked=snap.tracking[item.id]?.auto_deduct_stock!==false;}}
 link.addEventListener('change',fill);if(initialItemId)fill();
 const day=h('input',{type:'date',value:initialDate,onchange:()=>void render()});
 const readingKind=h('select',{},[['Blood pressure (mmHg)','Presión arterial (mmHg)'],['Pulse (bpm)','Pulso (lpm)'],['Measured drug blood level','Concentración sanguínea medida'],['Observed peak / symptoms','Síntomas / efecto observado'],['Temperature (°C)','Temperatura (°C)'],['Weight (kg)','Peso (kg)']].map(([en,es])=>h('option',{value:en},tr(en,es))));
 const reading=field('Reading / observation','Lectura / observación'),at=field('Measured at','Fecha y hora','datetime-local',todayKeyLocal()+'T'+new Date().toTimeString().slice(0,5));
 async function run(fn){if(busy)return;busy=true;error.textContent='';body.setAttribute('aria-busy','true');try{await fn();await render();}catch(e){error.textContent=e.message;}finally{busy=false;body.removeAttribute('aria-busy');}}
 const scheduleForm=h('form',{class:'form',onsubmit:e=>{e.preventDefault();void run(()=>createLinkedMedicationSchedule(store,{itemId:link.value||null,name:name.input.value,dose:dose.input.value,date:date.input.value,time:time.input.value,repeat:repeat.value,days:weekdays.some(w=>w.input.checked)?weekdays.filter(w=>w.input.checked).map(w=>w.i):null,unitsPerDose:Number(units.input.value),autoDeduct:auto.checked}));}},h('label',{},tr('Link to Backpack item','Vincular con objeto de la mochila'),link),name.el,dose.el,date.el,time.el,units.el,h('label',{},tr('Repeat','Repetir'),repeat),weekdaysEl,h('label',{},auto,tr('Deduct stock when marked taken','Descontar existencias al marcar como tomada')),h('button',{class:'btn primary',type:'submit'},tr('Add to calendar','Añadir al calendario')));
 const openItem=id=>{sheet.close();sessionStorage.setItem('tracker-open-item',id);location.hash='#inventory';};
 const measure=h('form',{class:'form',onsubmit:e=>{e.preventDefault();void run(async()=>{const timestamp=new Date(at.input.value);if(!reading.input.value.trim()||!Number.isFinite(+timestamp))throw Error(tr('Enter a valid reading and date.','Ingresa una lectura y fecha válidas.'));await store.setSetting('health:'+uuid(),{kind:readingKind.value,value:reading.input.value.trim(),at:timestamp.toISOString(),date:todayKeyLocal(timestamp),itemId:related.value||null,itemName:snap.items.find(i=>i.id===related.value)?.name||null});reading.input.value='';});}},h('label',{},tr('Measurement type','Tipo de medición'),readingKind),reading.el,at.el,h('label',{},tr('Related item','Objeto relacionado'),related),h('button',{class:'btn',type:'submit'},tr('Save reading','Guardar lectura')));
 async function render(){
  snap=await loadHealthSnapshot(store);const key=day.value;
  for(const select of [link,related,prn]){const value=select.value;replace(select,h('option',{value:''},tr('Unlinked','Sin vincular')),...sortedItems().map(i=>h('option',{value:i.id},i.name+' ('+i.quantity+')')));select.value=value;}
  const occurrences=groupByDay(snap.events,key,key).get(key)||[];
  const statusLabel=s=>s==='taken'?tr('Taken','Tomada'):s==='skipped'?tr('Skipped','Omitida'):tr('Not logged','Sin registrar');
  replace(doseList,...occurrences.map(o=>{const l=occurrenceLog(snap.logs,o.event.id,o.start),link=snap.schedules[o.event.id],item=snap.items.find(i=>i.id===link?.itemId);
   return h('div',{class:'health-dose'},h('strong',{},o.event.title),h('p',{},new Date(o.start).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'})+' · '+statusLabel(l?.status)+(item?' · '+item.quantity+tr(' left',' restantes'):'')),h('div',{class:'inline-actions'},...['taken','skipped','not-logged'].map(status=>h('button',{class:'btn small',type:'button',onclick:()=>void run(()=>setScheduledDoseStatus(store,{event:o.event,occurrenceStart:o.start,status}))},statusLabel(status))),item?h('button',{class:'btn small',type:'button',onclick:()=>openItem(item.id)},tr('Open in Pack','Abrir en mochila')):null));}),
   ...snap.logs.filter(l=>l.kind==='prn'&&l.date===key).map(l=>h('div',{class:'health-dose'},h('strong',{},l.itemName),h('p',{},tr('As-needed','Según necesidad')+' · '+new Date(l.at).toLocaleTimeString()+' · −'+l.stockDeducted),h('button',{class:'btn small',onclick:()=>void run(()=>undoUsageLog(store,l.key))},tr('Undo','Deshacer')))),
   !occurrences.length&&!snap.logs.some(l=>l.date===key)?h('p',{class:'hint'},tr('No usage logged or scheduled.','No hay usos registrados ni programados.')):null);
  replace(history,...snap.readings.filter(r=>r.date===key).map(r=>h('div',{class:'health-dose'},h('strong',{},r.kind),h('p',{},r.value),h('small',{},new Date(r.at).toLocaleString()),r.itemName?h('p',{},r.itemName):null,h('button',{class:'btn small',onclick:()=>void run(()=>store.remove('settings',r.key))},tr('Delete reading','Eliminar lectura')))));
 }
 body.append(h('p',{class:'hint'},tr('Tracks user-entered stock, schedules and readings; does not prescribe doses. Browser reminders are not reliable background alarms.','Registra existencias, horarios y lecturas ingresados por ti; no prescribe dosis. Los recordatorios del navegador no son alarmas fiables en segundo plano.')),error,h('h3',{},tr('Add medication','Añadir medicamento')),scheduleForm,h('h3',{},tr('Dose and usage log','Registro de dosis y usos')),h('label',{},tr('Day','Día'),day),doseList,h('div',{class:'inline-actions'},prn,h('button',{class:'btn',onclick:()=>void run(()=>usePackItem(store,{itemId:prn.value}))},tr('Log as-needed use now','Registrar uso según necesidad ahora'))),h('h3',{},tr('Measurements & observations','Mediciones y observaciones')),measure,history);
 await render();if(focusReading)reading.input.focus();return sheet;
}
