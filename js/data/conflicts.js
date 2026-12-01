// Losing versions of concurrent multi-device edits are kept in account-scoped
// local meta storage and can be exported by the owner. Never sync these snapshots.
export async function getSyncConflicts(store){
 const rows=await store.adapter.getAll('meta');
 return rows.filter(r=>r.key?.startsWith('sync-conflict:')).map(r=>({...r.value,key:r.key}))
   .sort((a,b)=>String(b.savedAt).localeCompare(String(a.savedAt)));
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
