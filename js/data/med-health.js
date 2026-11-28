// Private account-local medication stock and calendar logs.
import {consumeItemStock,refundItemStock,trackMeta,TRACKING_KEY} from './tracking.js';
import {todayKeyLocal,groupByDay,parseRRule,buildRRule,addDaysKey} from '../calendar/recurrence.js';
import {uuid} from './util.js';
const queues=new WeakMap();
function serial(store,fn){const p=(queues.get(store)||Promise.resolve()).catch(()=>{}).then(fn);queues.set(store,p);return p;}
const up=(table,row,old)=>({kind:'upsert',table,row,expected:old?.updated_at??null});
const rm=row=>({kind:'remove',table:'settings',id:row.key,expected:row.updated_at??null});
export const scheduleKey=id=>'med_schedule:'+id;
export const scheduledLogKey=(id,iso)=>'med_log:sched:'+id+':'+iso;
const legacyKey=(id,iso)=>'med-dose:'+id+':'+iso;
const civil=at=>todayKeyLocal(new Date(at));
const whole=n=>{if(!Number.isSafeInteger(n)||n<1)throw Error('Enter a positive whole quantity.');return n;};
export async function loadHealthSnapshot(store){
 const [items,categories,events,rows]=await Promise.all([store.list('items'),store.list('categories'),store.list('events'),store.list('settings',{where:r=>/^(item_tracking:|med_schedule:|med_log:|med-dose:|health:)/.test(r.key)})]);
 const schedules=Object.fromEntries(rows.filter(r=>r.key.startsWith('med_schedule:')).map(r=>[r.key.slice(13),r.value]));
 const tracking=Object.fromEntries(rows.filter(r=>r.key.startsWith('item_tracking:')).map(r=>[r.key.slice(14),r.value]));
 const medicationEvents=events.filter(e=>e.external_uid?.startsWith('medication:'));
 const logs=rows.filter(r=>r.key.startsWith('med_log:')&&['taken','skipped'].includes(r.value?.status)).map(r=>({...r.value,key:r.key}));
 for(const r of rows.filter(r=>r.key.startsWith('med-dose:'))){
  const split=r.key.indexOf(':',9);if(split<0)continue;
  const id=r.key.slice(9,split),iso=r.key.slice(split+1),status=String(r.value?.status||'').toLowerCase();
  if(!['taken','skipped'].includes(status)||!Number.isFinite(Date.parse(iso))||logs.some(l=>l.eventId===id&&l.scheduledAt===iso))continue;
  logs.push({key:r.key,v:1,kind:'scheduled',status,date:civil(iso),at:r.value.at||iso,scheduledAt:iso,eventId:id,itemId:null,itemName:medicationEvents.find(e=>e.id===id)?.title||'Medication',stockDeducted:0});
 }
 const readings=rows.filter(r=>r.key.startsWith('health:')&&Number.isFinite(Date.parse(r.value?.at))).map(r=>({...r.value,key:r.key,date:r.value.date||civil(r.value.at)}));
 return {items,categories,events:medicationEvents,schedules,tracking,logs,readings};
}
export function occurrenceLog(logs,eventId,start){
 const iso=new Date(start).toISOString(),date=civil(iso);
 return logs.find(l=>l.eventId===eventId&&l.scheduledAt===iso)||logs.find(l=>l.eventId===eventId&&l.date===date&&l.kind==='scheduled');
}
export function findMatchingPendingDose({itemId,now=new Date(),events,schedules,logs}){
 const day=civil(now),matches=(groupByDay(events,day,day).get(day)||[]).filter(o=>schedules[o.event.id]?.itemId===itemId&&!occurrenceLog(logs,o.event.id,o.start));
 return matches.sort((a,b)=>Math.abs(+a.start-+now)-Math.abs(+b.start-+now))[0]||null;
}
async function stockOps(store,itemId,units,refund=null){
 const item=await store.get('items',itemId);
 if(!item)return {ops:[],item:null,consumed:0,shortage:units,breakdown:null};
 const key=TRACKING_KEY(itemId),row=await store.get('settings',key,{includeDeleted:true}),meta=row&&!row.deleted_at?row.value||{}:{};
 const change=refund?refundItemStock(item.quantity,meta,refund.stockBreakdown,refund.stockDeducted):consumeItemStock(item.quantity,meta,units);
 const next={...meta,extra_boxes:change.extra_boxes,max_quantity:change.max_quantity??Math.max(item.quantity,meta.max_quantity||0)};
 return {ops:[up('items',{id:itemId,quantity:change.quantity},item),up('settings',{key,value:next},row)],item:{...item,quantity:change.quantity},consumed:change.consumed||0,shortage:change.shortage||0,breakdown:change.breakdown||null};
}
async function scheduled(store,{event,occurrenceStart,status,at=new Date(),notes='',deductStock=true}){
 const iso=new Date(occurrenceStart).toISOString(),key=scheduledLogKey(event.id,iso);
 if(!['taken','skipped','not-logged'].includes(status))throw Error('Invalid dose status.');
 const snap=await loadHealthSnapshot(store),previous=occurrenceLog(snap.logs,event.id,iso);
 if(previous?.status===status)return {logKey:previous.key,log:previous,consumed:0};
 const prior=previous?await store.get('settings',previous.key):null;
 const current=await store.get('settings',key,{includeDeleted:true}),legacy=await store.get('settings',legacyKey(event.id,iso));
 const link=snap.schedules[event.id]||{},units=whole(link.unitsPerDose||1);
 let stock={ops:[],consumed:0,breakdown:null,shortage:0,item:null};
 if(previous?.status==='taken'&&previous.stockDeducted>0&&previous.itemId)stock=await stockOps(store,previous.itemId,0,previous);
 else if(status==='taken'&&link.itemId&&link.autoDeduct!==false&&deductStock)stock=await stockOps(store,link.itemId,units);
 const log={v:1,kind:'scheduled',status,date:civil(iso),at:new Date(at).toISOString(),scheduledAt:iso,eventId:event.id,itemId:link.itemId||null,itemName:snap.items.find(i=>i.id===link.itemId)?.name||link.medicationName||event.title,doseLabel:link.doseLabel||'',units,stockDeducted:status==='taken'?stock.consumed:0,stockBreakdown:status==='taken'?stock.breakdown:null,notes};
 const ops=[...stock.ops];
 if(status==='not-logged'){if(current&&!current.deleted_at)ops.push(rm(current));}
 else ops.push(up('settings',{key,value:log},current));
 for(const row of [prior,legacy])if(row&&row.key!==key&&!ops.some(o=>o.id===row.key))ops.push(rm(row));
 if(ops.length)await store.commitBatch(ops);
 return {logKey:key,log,item:stock.item,consumed:stock.consumed,shortage:stock.shortage};
}
export function setScheduledDoseStatus(store,args){return serial(store,()=>scheduled(store,args));}
export function usePackItem(store,{itemId,amount=null,at=new Date(),scheduledOccurrence=null,notes='',deductStock=true}){
 return serial(store,async()=>{
  if(scheduledOccurrence)return scheduled(store,{event:scheduledOccurrence.event,occurrenceStart:scheduledOccurrence.start,status:'taken',at,notes,deductStock});
  const item=await store.get('items',itemId);if(!item)throw Error('Item no longer exists.');
  const meta=trackMeta(await store.getSetting(TRACKING_KEY(itemId),{})),units=whole(amount??meta.units_per_use);
  const stock=deductStock?await stockOps(store,itemId,units):{ops:[],item,consumed:0,shortage:0,breakdown:null};
  if(!stock.item)throw Error('Item no longer exists.');
  if(deductStock&&stock.consumed===0)throw Error('No stock available to record this use.');
  const key='med_log:use:'+uuid(),log={v:1,kind:'prn',status:'taken',date:civil(at),at:new Date(at).toISOString(),scheduledAt:null,eventId:null,itemId,itemName:item.name,doseLabel:meta.dose_label,units,stockDeducted:stock.consumed,stockBreakdown:stock.breakdown,notes};
  await store.commitBatch([...stock.ops,up('settings',{key,value:log},null)]);
  return {logKey:key,log,item:stock.item,consumed:stock.consumed,shortage:stock.shortage,lowStockTriggered:stock.item.quantity<=meta.low_stock_threshold,outOfStock:stock.item.quantity===0};
 });
}
export function undoUsageLog(store,key){
 return serial(store,async()=>{
  const row=await store.get('settings',key);if(!row||!/^med_log:/.test(key))return false;
  const log=row.value,stock=log.stockDeducted>0&&log.itemId?await stockOps(store,log.itemId,0,log):{ops:[]};
  await store.commitBatch([...stock.ops,rm(row)]);return true;
 });
}
export function createLinkedMedicationSchedule(store,{itemId=null,name,dose,date,time,repeat='',days=null,until=null,unitsPerDose=1,autoDeduct=true,notes=''}){
 return serial(store,async()=>{
  const start=new Date(date+'T'+time+':00');
  if(!name?.trim()||!dose?.trim()||!/^\d{4}-\d{2}-\d{2}$/.test(date)||!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)||!Number.isFinite(+start)||civil(start)!==date)throw Error('Enter a medication, prescribed dose, date and time.');
  const id=uuid(),freq=repeat==='BIWEEKLY'?'WEEKLY':repeat,rrule=['DAILY','WEEKLY'].includes(freq)?buildRRule({freq,interval:repeat==='BIWEEKLY'?2:1,byday:days,until}):null;
  const event={id,title:name.trim()+' — '+dose.trim(),starts_at:start.toISOString(),all_day:false,rrule,color:'#79b8af',notes:notes||'Medication schedule. Follow your prescribed instructions.',source:'local',external_uid:'medication:'+uuid()};
  const ops=[up('events',event,null),up('settings',{key:scheduleKey(id),value:{v:1,itemId,medicationName:name,doseLabel:dose,unitsPerDose:whole(unitsPerDose),autoDeduct}},null)];
  if(itemId){const item=await store.get('items',itemId);if(!item)throw Error('Item no longer exists.');const key=TRACKING_KEY(itemId),row=await store.get('settings',key,{includeDeleted:true}),meta=row?.value||{};ops.push(up('settings',{key,value:{...meta,dose_label:meta.dose_label||dose,units_per_use:meta.units_per_use||unitsPerDose}},row));}
  await store.commitBatch(ops);return event;
 });
}
export function estimateDaysRemaining({item,events,schedules,now=new Date()}){
 const day=civil(now);let dailyRate=0,scheduleCount=0;
 for(const event of events){const link=schedules[event.id],rule=parseRRule(event.rrule);if(link?.itemId!==item.id||link.autoDeduct===false||!rule||rule.until&&rule.until<day)continue;
  if(!groupByDay([event],day,addDaysKey(day,365)).size)continue;
  const rate=rule.freq==='DAILY'?1/rule.interval:rule.freq==='WEEKLY'?(rule.byday?.length||1)/(7*rule.interval):0;
  if(rate){dailyRate+=rate*(link.unitsPerDose||1);scheduleCount++;}
 }
 if(!dailyRate)return null;const daysLeft=item.quantity/dailyRate;return {dailyRate,daysLeft,runsOutDate:addDaysKey(day,Math.floor(daysLeft)),scheduleCount};
}
export function logsByDay(logs,from,to){const map=new Map();for(const l of logs)if(l.date>=from&&l.date<=to){if(!map.has(l.date))map.set(l.date,[]);map.get(l.date).push(l);}return map;}
export const healthByDay=logsByDay;
export function dailyMedicationProgress({events,schedules,logs},day,itemId=null){
 const occurrences=(groupByDay(events,day,day).get(day)||[]).filter(o=>!itemId||schedules[o.event.id]?.itemId===itemId);
 return {total:occurrences.length,taken:occurrences.filter(o=>occurrenceLog(logs,o.event.id,o.start)?.status==='taken').length};
}
