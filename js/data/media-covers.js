// Individually synced cover settings: no schema change, storage bucket or network
// access is needed. Existing inline covers and HTTPS artwork remain readable.
import {uuid} from './util.js';
export const MEDIA_COVER_PREFIX='media_cover:';
export const MEDIA_COVER_MAX_BYTES=120*1024;
const isRef=key=>typeof key==='string'&&/^media_cover:[a-f0-9-]{36}$/i.test(key);
export function isStoredCover(value){
 if(typeof value!=='string')return false;
 const match=value.match(/^data:image\/(?:png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/);
 if(!match||match[1].length%4!==0)return false;
 const bytes=match[1].length*3/4-(match[1].endsWith('==')?2:match[1].endsWith('=')?1:0);
 return bytes>0&&bytes<=MEDIA_COVER_MAX_BYTES;
}
const legacyCover=value=>typeof value==='string'&&(/^(https:\/\/|data:image\/)/i.test(value))?value:'';
export function createCoverStorage(store){
 const cache=new Map();
 const refOf=row=>isRef(row?.coverRef)?row.coverRef:null;
 async function read(ref){
  const value=await store.getSetting(ref);
  return isStoredCover(value)?value:'';
 }
 return {
  source(row){return legacyCover(row?.cover)||cache.get(refOf(row))||'';},
  async prime(rows){
   const refs=new Set(rows.map(refOf).filter(Boolean));
   let changed=false;
   for(const key of cache.keys())if(!refs.has(key)){cache.delete(key);changed=true;}
   await Promise.all([...refs].map(async key=>{
    const next=await read(key);
    if((cache.get(key)||'')!==next){changed=true;if(next)cache.set(key,next);else cache.delete(key);}
   }));
   return changed;
  },
  async resolve(row){
   const direct=legacyCover(row?.cover);
   if(direct)return direct;
   const key=refOf(row);return key?read(key):'';
  },
  async prepare(row,image){
   const previous=refOf(row);
   if(!image&&previous)return {cover:'',coverRef:previous};
   if(!isStoredCover(image)){
    // Preserve older inline images outside today's upload constraints.
    return {cover:legacyCover(image),coverRef:null};
   }
   const key=MEDIA_COVER_PREFIX+uuid();
   await store.setSetting(key,image);
   cache.set(key,image);
   return {cover:'',coverRef:key};
  },
  async cleanup(ref){
   if(!isRef(ref))return false;
   const [games,media]=await Promise.all([store.getSetting('game_library_v1'),store.getSetting('other_media_library_v1')]);
   const rows=[...(games?.games||[]),...(media?.books||[]),...(media?.films||[]),...(media?.albums||[])];
   if(rows.some(row=>row?.coverRef===ref))return false;
   // Remove the payload as well as tombstoning the setting, so backups and
   // sync don't continue carrying a deleted cover's image bytes.
   if(await store.getSetting(ref)==null)return false;
   await store.setSetting(ref,null);
   await store.remove('settings',ref);
   cache.delete(ref);return true;
  }
 };
}
