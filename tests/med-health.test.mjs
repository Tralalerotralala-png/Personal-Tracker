import test from 'node:test';
import assert from 'node:assert/strict';
import {createStore} from '../js/data/store.js';
import {createMemoryAdapter} from '../js/data/adapters.js';
import {consumeItemStock,refundItemStock} from '../js/data/tracking.js';
import {usePackItem,undoUsageLog,createLinkedMedicationSchedule,setScheduledDoseStatus,loadHealthSnapshot,findMatchingPendingDose,estimateDaysRemaining,occurrenceLog} from '../js/data/med-health.js';
test('consumption crosses box boundaries and exact undo restores stock',()=>{
 const meta={max_quantity:12,extra_boxes:[{current:4,maximum:4},{current:4,maximum:4}]};
 const c=consumeItemStock(12,meta,7);assert.equal(c.quantity,5);assert.deepEqual(c.breakdown,{primary:4,boxes:[3,0]});
 const r=refundItemStock(c.quantity,{...meta,extra_boxes:c.extra_boxes},c.breakdown);assert.equal(r.quantity,12);assert.deepEqual(r.extra_boxes,meta.extra_boxes);
});
test('atomic use and repeated undo preserve stock',async()=>{
 const store=createStore({adapter:createMemoryAdapter()});const item=await store.upsert('items',{name:'Example tablet',quantity:10});
 const log=await usePackItem(store,{itemId:item.id});assert.equal((await store.get('items',item.id)).quantity,9);assert.equal((await loadHealthSnapshot(store)).logs.length,1);
 assert.equal(await undoUsageLog(store,log.logKey),true);assert.equal(await undoUsageLog(store,log.logKey),false);assert.equal((await store.get('items',item.id)).quantity,10);
});
test('scheduled take is idempotent and skip refunds',async()=>{
 const store=createStore({adapter:createMemoryAdapter()});const item=await store.upsert('items',{name:'Example tablet',quantity:10});
 const event=await createLinkedMedicationSchedule(store,{itemId:item.id,name:'Example tablet',dose:'Example dose',date:'2026-01-01',time:'08:00',repeat:'DAILY'});
 const args={event,occurrenceStart:event.starts_at,status:'taken'};await setScheduledDoseStatus(store,args);await setScheduledDoseStatus(store,args);assert.equal((await store.get('items',item.id)).quantity,9);
 await setScheduledDoseStatus(store,{...args,status:'skipped'});assert.equal((await store.get('items',item.id)).quantity,10);
});
test('failed atomic write leaves stock and logs unchanged',async()=>{
 const adapter=createMemoryAdapter(),store=createStore({adapter});const item=await store.upsert('items',{name:'Example tablet',quantity:10});adapter.putBatchWithOutbox=async()=>{throw Error('quota');};
 await assert.rejects(usePackItem(store,{itemId:item.id}),/quota/);assert.equal((await store.get('items',item.id)).quantity,10);assert.equal((await loadHealthSnapshot(store)).logs.length,0);
});

import {dueBrowserReminders} from '../js/ui/personal-hub.js';
test('a completed medication occurrence does not send a reminder',()=>{const now=new Date(2026,0,1,8,0);const event={id:'example',title:'Example',starts_at:now.toISOString(),external_uid:'medication:example',all_day:false};assert.equal(dueBrowserReminders({events:[event],now}).length,1);for(const status of ['taken','skipped'])assert.equal(dueBrowserReminders({events:[event],now,medLogs:[{eventId:event.id,scheduledAt:now.toISOString(),status}]}).length,0);});

test('legacy medication logs survive schedule time edits and clear without deducting stock',async()=>{
 const store=createStore({adapter:createMemoryAdapter()});
 const item=await store.upsert('items',{name:'Example tablet',quantity:8});
 const event=await createLinkedMedicationSchedule(store,{itemId:item.id,name:'Example tablet',dose:'Example dose',date:'2026-01-01',time:'08:00',repeat:'DAILY'});
 await store.setSetting('med-dose:'+event.id+':'+event.starts_at,{status:'Taken',at:event.starts_at});
 const later=new Date(new Date(event.starts_at).getTime()+3600000);
 assert.equal(occurrenceLog((await loadHealthSnapshot(store)).logs,event.id,later).status,'taken');
 await setScheduledDoseStatus(store,{event,occurrenceStart:later,status:'not-logged'});
 assert.equal((await loadHealthSnapshot(store)).logs.length,0);
 assert.equal((await store.get('items',item.id)).quantity,8);
});
test('pending dose, linked fulfillment and estimated supply use the same inventory',async()=>{
 const store=createStore({adapter:createMemoryAdapter()});
 const item=await store.upsert('items',{name:'Example tablet',quantity:14});
 const event=await createLinkedMedicationSchedule(store,{itemId:item.id,name:'Example tablet',dose:'Example dose',date:'2026-01-01',time:'08:00',repeat:'DAILY',unitsPerDose:2});
 const now=new Date(event.starts_at),snap=await loadHealthSnapshot(store);
 const occurrence=findMatchingPendingDose({itemId:item.id,now,...snap});assert.equal(occurrence.event.id,event.id);
 assert.equal(estimateDaysRemaining({item,now,...snap}).daysLeft,7);
 await usePackItem(store,{itemId:item.id,scheduledOccurrence:occurrence,at:now});
 assert.equal((await store.get('items',item.id)).quantity,12);
 assert.equal(findMatchingPendingDose({itemId:item.id,now,...await loadHealthSnapshot(store)}),null);
});
