export const LIBRARY_KEYS={games:'game_library_v1',books:'other_media_library_v1',films:'other_media_library_v1',albums:'other_media_library_v1'};

function keyFor(kind,field){
 if(!Object.hasOwn(LIBRARY_KEYS,kind)||!['shelf','status','tagColor'].includes(field))throw Error('Invalid library edit.');
 return LIBRARY_KEYS[kind];
}

export async function applyLibraryBulkEdit(store,{kind,ids,field,value}){
 const key=keyFor(kind,field),selected=new Set(ids);
 const changes=new Map();
 await store.updateSetting(key,current=>{
  const rows=current?.[kind];
  if(!Array.isArray(rows))return current;
  return {...current,[kind]:rows.map(row=>{
   if(!selected.has(row.id)||(row[field]??null)===(value??null))return row;
   changes.set(row.id,row[field]);
   return {...row,[field]:value};
  })};
 });
 return {count:changes.size,async undo(){
  let restored=0;
  await store.updateSetting(key,current=>{
   const rows=current?.[kind];
   if(!Array.isArray(rows))return current;
   return {...current,[kind]:rows.map(row=>{
    if(!changes.has(row.id)||row[field]!==value)return row;
    const previous=changes.get(row.id),next={...row};
    if(previous===undefined)delete next[field];else next[field]=previous;
    restored++;
    return next;
   })};
  });
  return restored;
 }};
}
