import { TABLES } from './schema.js';
import { isSharedLibrary, sameJson } from './library-sync.js';
// Losing versions of concurrent multi-device edits are kept in account-scoped
// local meta storage and can be exported by the owner. Never sync these snapshots.
export async function getSyncConflicts(store){
 const rows=await store.adapter.getAll('meta');
 const conflicts=[];
 for(const row of rows.filter(r=>r.key?.startsWith('sync-conflict:'))){
  const item={...row.value,key:row.key};
  if(canReviewSyncConflict(item)){
   const current=await store.adapter.get(item.table,item.id);
   const pending=await store.adapter.get('outbox',item.table+':'+item.id);
   if(current?.synced_at&&current.synced_at!==item.local.synced_at&&!pending&&
      !conflictDifferences(item.table,item.local,current).length){
    await store.adapter.del('meta',row.key);
    continue;
   }
  }
  conflicts.push(item);
 }
 return conflicts.sort((a,b)=>String(b.savedAt).localeCompare(String(a.savedAt)));
}
export async function exportSyncConflicts(store){
 const conflicts=await getSyncConflicts(store);
 return {app:'personal-tracker',kind:'sync-conflict-recovery',version:1,exportedAt:new Date().toISOString(),
   warning:'Readable device-only copies of edits rejected in favor of newer server rows. Review before importing any values.',conflicts};
}

export function newConflictKeys(previous,conflicts){return conflicts.map(c=>c.key).filter(key=>!previous.has(key));}
export function conflictLabel(conflict){
  const row=conflict.local||{};
  return String(row.title||row.name||row.value?.title||row.value?.name||row.key||conflict.id||'').slice(0,160);
}
export async function dismissSyncConflict(store,key){
  if(typeof key!=='string'||!key.startsWith('sync-conflict:'))return false;
  await store.adapter.del('meta',key);return true;
}
export async function clearSyncConflicts(store,keys){
  let count=0;
  for(const key of new Set(keys??(await getSyncConflicts(store)).map(c=>c.key)))if(await dismissSyncConflict(store,key))count++;
  return count;
}

export function canReviewSyncConflict(conflict){
 const def=TABLES[conflict.table];
 return Boolean(def&&conflict.local&&conflict.id!=null&&conflict.local[def.pk]===conflict.id);
}
export function canRestoreSyncConflict(conflict){
 return canReviewSyncConflict(conflict)&&!(conflict.table==='settings'&&/^private_journal/.test(conflict.id));
}

export function conflictDifferences(table,device,current){
 return editableDifferences(table,device,current).filter(({path,device:a,current:b})=>{
  if(!isSharedLibrary(table,device.key))return true;
  if(path.length===4&&path[1]==='games'&&path.at(-1)==='lastOpened')return false;
  // The legacy library RPC materialized empty containers during sync.
  const empty=value=>value===undefined||(Array.isArray(value)?!value.length:
    value&&typeof value==='object'&&Object.values(value).every(empty));
  return !(['shelves','customShelves','shelvesByKind','deletedItems'].includes(path[1])&&empty(a)&&empty(b));
 });
}

function editableDifferences(table,device,current){
 const changes=[];
 const object=value=>value&&typeof value==='object'&&!Array.isArray(value);
 function compare(path,a,b){
  if(a===b)return;
  if(object(a)&&object(b)){
   for(const key of new Set([...Object.keys(a),...Object.keys(b)]))compare([...path,key],a[key],b[key]);
   return;
  }
  if(Array.isArray(a)&&Array.isArray(b)){
   const entries=rows=>new Map(rows.filter(row=>typeof row?.id==='string').map(row=>[row.id,row]));
   const left=entries(a),right=entries(b);
   if(left.size===a.length&&right.size===b.length){
    for(const id of new Set([...left.keys(),...right.keys()])){
     const old=left.get(id),next=right.get(id);
     compare([...path,old?.title||next?.title||old?.name||next?.name||id],old,next);
    }
    const sharedLeft=[...left.keys()].filter(id=>right.has(id));
    const sharedRight=[...right.keys()].filter(id=>left.has(id));
    if(!sameJson(sharedLeft,sharedRight)){
     const labels=(ids,rows)=>ids.map(id=>rows.get(id).title||rows.get(id).name||id);
     changes.push({path:[...path,'Order'],device:labels(sharedLeft,left),current:labels(sharedRight,right)});
    }
    return;
   }
  }
  if(!sameJson(a,b))changes.push({path,device:a,current:b});
 }
 for(const field of [...TABLES[table].columns,'deleted_at']){
  if(field===TABLES[table].pk)continue;
  compare([field],field==='deleted_at'?Boolean(device[field]):device[field],field==='deleted_at'?Boolean(current[field]):current[field]);
 }
 return changes;
}

// Compare editable fields and deletion state, never transport timestamps.
export function sameConflictValues(table,device,current){
 return Boolean(TABLES[table]&&device&&current&&editableDifferences(table,device,current).length===0);
}
