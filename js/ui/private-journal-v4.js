// Version 4 keeps one random DEK for the journal. The passphrase-derived KEK
// wraps that DEK; changing a passphrase therefore changes only the header.
import {emptyJournal,validNewJournalKey,bytesToBase64} from './private-journal-crypto.js';
import {JOURNAL_V3_HEADER,JOURNAL_V3_ENTRY,JOURNAL_V3_DRAFT,JOURNAL_TYPES} from './private-journal-v3.js';
import {getSyncConflicts} from '../data/conflicts.js';

const enc=new TextEncoder(),dec=new TextDecoder(),MARK='personal-tracker-private-journal-v4';
const from64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
const blank=()=>({...emptyJournal(),drafts:{}}),json=value=>JSON.stringify(value);
async function kek(passphrase,salt){
 if(!validNewJournalKey(passphrase))throw Error('Use a passphrase with at least 12 characters.');
 const material=await crypto.subtle.importKey('raw',enc.encode(passphrase),'PBKDF2',false,['deriveKey']);
 return crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:600000,hash:'SHA-256'},material,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
}
async function wrap(passphrase,salt,generation,raw){
 const key=await kek(passphrase,salt),iv=crypto.getRandomValues(new Uint8Array(12));
 const ciphertext=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:enc.encode(MARK+':'+generation+':header')},key,raw);
 return {iv:bytesToBase64(iv),ciphertext:bytesToBase64(new Uint8Array(ciphertext))};
}
async function unwrap(passphrase,header){
 try{
  const key=await kek(passphrase,from64(header.salt));
  return new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM',iv:from64(header.wrapped.iv),additionalData:enc.encode(MARK+':'+header.generation+':header')},key,from64(header.wrapped.ciphertext)));
 }catch{throw Error('Incorrect Logs passphrase or damaged journal key.');}
}
const sameHeader=(a,b)=>a?.v===4&&b?.v===4&&a.generation===b.generation;
async function seal(key,generation,rowKey,payload){
 const iv=crypto.getRandomValues(new Uint8Array(12));
 const ciphertext=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:enc.encode(MARK+':'+generation+':'+rowKey)},key,enc.encode(json(payload)));
 return {v:4,generation,iv:bytesToBase64(iv),ciphertext:bytesToBase64(new Uint8Array(ciphertext))};
}
async function unseal(key,generation,rowKey,value){
 if(value?.v!==4||value.generation!==generation)throw Error('Logs contain an entry encrypted with a different key.');
 const bytes=await crypto.subtle.decrypt({name:'AES-GCM',iv:from64(value.iv),additionalData:enc.encode(MARK+':'+generation+':'+rowKey)},key,from64(value.ciphertext));
 return JSON.parse(dec.decode(bytes));
}
function asMap(data){
 const map=new Map();
 for(const type of JOURNAL_TYPES){
  if(!Array.isArray(data?.[type]))throw Error('Invalid Logs category: '+type);
  for(const entry of data[type]){
   if(!entry||typeof entry.id!=='string'||!/^[a-z0-9-]{8,80}$/i.test(entry.id))throw Error('Invalid Logs entry ID');
   const key=JOURNAL_V3_ENTRY+entry.id;if(map.has(key))throw Error('Duplicate Logs entry ID');map.set(key,{type,entry:structuredClone(entry)});
  }
 }
 for(const [draftKey,draft] of Object.entries(data.drafts||{})){
  if(!/^(dreams|sleep|moods|habits|vault):[a-z0-9-]{8,80}$/i.test(draftKey))throw Error('Invalid Logs draft ID');
  map.set(JOURNAL_V3_DRAFT+draftKey,{draftKey,draft:structuredClone(draft)});
 }
 return map;
}
async function sessionFor(store,header,passphrase){
 const raw=await unwrap(passphrase,header),key=await crypto.subtle.importKey('raw',raw,{name:'AES-GCM'},false,['encrypt','decrypt']);
 const session={version:4,header,key,data:blank(),baseline:new Map()};
 await reloadJournalV4(store,session);return session;
}
export async function createJournalV4(store,passphrase){
 if(await store.getSetting(JOURNAL_V3_HEADER,null))throw Error('Logs already have a passphrase on this device. Unlock instead.');
 if(!globalThis.crypto?.subtle)throw Error('Secure browser encryption is unavailable.');
 const generation=crypto.randomUUID?.()||Array.from(crypto.getRandomValues(new Uint8Array(16)),x=>x.toString(16).padStart(2,'0')).join('');
 const salt=crypto.getRandomValues(new Uint8Array(16)),raw=crypto.getRandomValues(new Uint8Array(32));
 const wrapped=await wrap(passphrase,salt,generation,raw);
 const header={v:4,generation,salt:bytesToBase64(salt),wrapped};
 await store.setSetting(JOURNAL_V3_HEADER,header);
 const key=await crypto.subtle.importKey('raw',raw,{name:'AES-GCM'},false,['encrypt','decrypt']);
 return {version:4,header,key,data:blank(),baseline:new Map()};
}
export async function unlockJournalV4(store,passphrase){
 const header=await store.getSetting(JOURNAL_V3_HEADER,null);
 if(header?.v!==4||typeof header.generation!=='string'||typeof header.salt!=='string'||typeof header.wrapped?.ciphertext!=='string')throw Error('This journal has not been set up with the v4 Logs format.');
 return sessionFor(store,header,passphrase);
}
export async function reloadJournalV4(store,session){
 const latest=await store.getSetting(JOURNAL_V3_HEADER,null);
 if(!sameHeader(session.header,latest)||JSON.stringify(session.header)!==JSON.stringify(latest))throw Error('Logs passphrase changed on another device. Lock and unlock again with the new key.');
 const rows=(await store.list('settings')).filter(r=>r.key.startsWith(JOURNAL_V3_ENTRY)||r.key.startsWith(JOURNAL_V3_DRAFT));
 const data=blank(),baseline=new Map();
 for(const row of rows){
  const payload=await unseal(session.key,session.header.generation,row.key,row.value);
  if(row.key.startsWith(JOURNAL_V3_ENTRY)){
   const id=row.key.slice(JOURNAL_V3_ENTRY.length);
   if(!JOURNAL_TYPES.includes(payload?.type)||payload.entry?.id!==id)throw Error('An encrypted Logs entry has inconsistent metadata; no records were deleted.');
   data[payload.type].push(payload.entry);
  }else{
   const draftKey=row.key.slice(JOURNAL_V3_DRAFT.length);
   if(payload?.draftKey!==draftKey||!payload.draft||typeof payload.draft!=='object')throw Error('An encrypted Logs draft has inconsistent metadata; no records were deleted.');
   data.drafts[draftKey]=payload.draft;
  }
  baseline.set(row.key,json(payload));
 }
 session.data=data;session.baseline=baseline;return session;
}
export async function saveJournalV4(store,session,snapshot){
 const latest=await store.getSetting(JOURNAL_V3_HEADER,null);
 if(!sameHeader(session.header,latest)||JSON.stringify(session.header)!==JSON.stringify(latest))throw Error('Logs key changed. Lock and unlock before saving.');
 const next=asMap(snapshot),changes=[];
 for(const [key,payload] of next)if(session.baseline.get(key)!==json(payload))changes.push({kind:'import',table:'settings',row:{key,value:await seal(session.key,session.header.generation,key,payload)}});
 for(const key of session.baseline.keys())if(!next.has(key))changes.push({kind:'remove',table:'settings',id:key});
 if(changes.length)await store.applyRestorePlan(changes);
 session.baseline=new Map([...next].map(([key,payload])=>[key,json(payload)]));return changes.length;
}
export async function changeJournalV4Passphrase(store,session,oldPassphrase,newPassphrase){
 if(!validNewJournalKey(newPassphrase))throw Error('Use a new passphrase of at least 12 characters.');
 const current=await store.getSetting(JOURNAL_V3_HEADER,null);
 if(!sameHeader(session.header,current)||JSON.stringify(session.header)!==JSON.stringify(current))throw Error('Logs were changed on another device. Lock and unlock again first.');
 const raw=await unwrap(oldPassphrase,current),salt=crypto.getRandomValues(new Uint8Array(16));
 const header={...current,salt:bytesToBase64(salt),wrapped:await wrap(newPassphrase,salt,current.generation,raw)};
 await store.setSetting(JOURNAL_V3_HEADER,header);
 session.header=header;
}
export async function upgradeJournalV3ToV4(store,session,newPassphrase){
 if(!validNewJournalKey(newPassphrase))throw Error('Use a new passphrase of at least 12 characters.');
 const current=await store.getSetting(JOURNAL_V3_HEADER,null);
 if(current?.v!==3||current.generation!==session.header.generation||current.salt!==session.header.salt)throw Error('Logs were changed on another device. Lock and unlock again first.');
 const generation=crypto.randomUUID?.()||Array.from(crypto.getRandomValues(new Uint8Array(16)),x=>x.toString(16).padStart(2,'0')).join('');
 const salt=crypto.getRandomValues(new Uint8Array(16)),raw=crypto.getRandomValues(new Uint8Array(32));
 const header={v:4,generation,salt:bytesToBase64(salt),wrapped:await wrap(newPassphrase,salt,generation,raw)};
 const key=await crypto.subtle.importKey('raw',raw,{name:'AES-GCM'},false,['encrypt','decrypt']);
 const next=asMap(session.data),changes=[{kind:'import',table:'settings',row:{key:JOURNAL_V3_HEADER,value:header}}];
 for(const [rowKey,payload] of next)changes.push({kind:'import',table:'settings',row:{key:rowKey,value:await seal(key,generation,rowKey,payload)}});
 await store.applyRestorePlan(changes);
 session.version=4;session.header=header;session.key=key;session.baseline=new Map([...next].map(([rowKey,payload])=>[rowKey,json(payload)]));
 return session;
}
export async function listJournalV4Conflicts(store,session){
 const copies=await getSyncConflicts(store),readable=[],unreadable=[];
 for(const copy of copies){
  if(copy.table!=='settings'||typeof copy.id!=='string'||!copy.id.startsWith(JOURNAL_V3_ENTRY))continue;
  if(await store.meta.get('journal-v3-recovered:'+copy.key))continue;
  try{
   const content=await unseal(session.key,session.header.generation,copy.id,copy.local?.value);
   const id=copy.id.slice(JOURNAL_V3_ENTRY.length);
   if(!JOURNAL_TYPES.includes(content?.type)||content.entry?.id!==id)throw Error('Invalid recovery entry');
   readable.push({key:copy.key,savedAt:copy.savedAt,type:content.type,entry:content.entry});
  }catch{unreadable.push(copy.key);}
 }
 return {readable,unreadable:unreadable.length};
}
