import test from 'node:test';
import assert from 'node:assert/strict';
import {saveRuntimeConfig, RUNTIME_CONFIG_KEY} from '../js/data/app-data.js';
import {clockTimeParts,analogClockSvg,synthesizeBezelSlots} from '../js/widgets/registry.js';
import {mergeSkyAndZodiacEvents} from '../js/weather/sky-events.js';
import {createStore} from '../js/data/store.js';
import {createMemoryAdapter} from '../js/data/adapters.js';
test('public configuration accepts unpadded anon payload and rejects privileged JWT',()=>{
 const values=new Map(),prior=globalThis.localStorage;
 globalThis.localStorage={getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v)};
 try{
  const payload=Buffer.from(JSON.stringify({role:'anon',padding:'abc'})).toString('base64url');
  const key='e30.'+payload+'.example';
  assert.equal(saveRuntimeConfig({SUPABASE_URL:'https://example.com',SUPABASE_ANON_KEY:key}).SUPABASE_ANON_KEY,key);
  assert.throws(()=>saveRuntimeConfig({SUPABASE_URL:'https://example.com',SUPABASE_ANON_KEY:'e30.'+Buffer.from('{"role":"service_role"}').toString('base64url')+'.example'}));
  assert.ok(values.has(RUNTIME_CONFIG_KEY));
 }finally{globalThis.localStorage=prior;}
});
test('analog hands use the same selected timezone as the bezel',()=>{
 const now=new Date('2026-02-01T10:30:00Z'),tz='Asia/Kolkata';
 const parts=clockTimeParts(now,tz);assert.deepEqual(parts,{hour:16,minute:0,second:0});
 const slots=synthesizeBezelSlots({raw:{weather_code:0}},null,parts.hour);
 const svg=analogClockSvg(now,{},slots,tz);assert.match(svg,/16:00/);
 assert.equal(analogClockSvg(now,{},slots,tz),analogClockSvg(new Date('2026-02-01T16:00:00Z'),{},slots,'UTC'));
});
test('small sky widget stays chronological',()=>{
 const rows=mergeSkyAndZodiacEvents(new Date('2026-11-01T00:00:00Z'),[],{timezone:'UTC',skyLimit:3,zodiacLimit:0});
 const keys=rows.map(x=>x.date+' '+(x.at||''));assert.deepEqual(keys,[...keys].sort());
});
test('local atomic restore and batch do not create orphan outbox records',async()=>{
 const adapter=createMemoryAdapter(),store=createStore({adapter});
 await store.commitBatch([{kind:'upsert',table:'settings',row:{key:'example',value:1}}]);
 await store.applyRestorePlan([{kind:'import',table:'settings',row:{key:'example',value:2}}]);
 assert.equal(await store.getSetting('example'),2);
 assert.deepEqual(await adapter.getAll('outbox'),[]);
});
