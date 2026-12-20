// Individually synced cover settings: remote artwork is compressed into small WebP
// payloads and synced as separate settings rows. Legacy URLs remain readable.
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
 async function download(url){
  if(typeof url!=='string'||!/^https:\/\/[^\s]+$/i.test(url))throw new Error('A secure cover URL is required.');
  let response,blob;
  try{response=await fetch(url,{mode:'cors',credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(20000)});if(response.ok)blob=await response.blob();}
  catch{}
  if(!blob||!/^image\/(?:png|jpeg|webp|avif|gif)$/i.test(blob.type)){
   const proxy='https://images.weserv.nl/?url='+encodeURIComponent(url);
   response=await fetch(proxy,{mode:'cors',credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(20000)});
   if(!response.ok)throw new Error('Cover download failed ('+response.status+').');
   blob=await response.blob();
  }
  if(!/^image\/(?:png|jpeg|webp|avif|gif)$/i.test(blob.type)||blob.size>12*1024*1024)throw new Error('Unsupported or oversized cover image.');
  const bitmap=await createImageBitmap(blob);
  try{
   if(bitmap.width<32||bitmap.height<32)throw new Error('Cover image is blank.');
   const canvas=document.createElement('canvas'),context=canvas.getContext('2d');
   if(!context)throw new Error('Cover image conversion is unavailable.');
   for(const maxSide of [640,520,420]){
    const scale=Math.min(1,maxSide/Math.max(bitmap.width,bitmap.height));
    canvas.width=Math.max(1,Math.round(bitmap.width*scale));
    canvas.height=Math.max(1,Math.round(bitmap.height*scale));
    context.clearRect(0,0,canvas.width,canvas.height);
    context.drawImage(bitmap,0,0,canvas.width,canvas.height);
    for(const quality of [.82,.68,.54,.42]){
     const encoded=await new Promise(resolve=>canvas.toBlob(resolve,'image/webp',quality));
     if(!encoded)throw new Error('Cover image conversion failed.');
     if(encoded.size<=MEDIA_COVER_MAX_BYTES){
      return await new Promise((resolve,reject)=>{
       const reader=new FileReader();
       reader.onload=()=>resolve(String(reader.result||''));
       reader.onerror=reject;
       reader.readAsDataURL(encoded);
      });
     }
    }
   }
   throw new Error('Cover image is too large after compression.');
  }finally{bitmap.close?.();}
 }
 async function storeDownloaded(ref,image){
  if(!isRef(ref)||!isStoredCover(image))throw new Error('Invalid downloaded cover.');
  await store.setSetting(ref,image);
  cache.set(ref,image);
  return ref;
 }
 return {
  source(row){return cache.get(refOf(row))||legacyCover(row?.cover)||'';},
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
  download,
  storeDownloaded,
  async resolve(row){
   const direct=legacyCover(row?.cover);
   const key=refOf(row);return (key&&await read(key))||direct;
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
