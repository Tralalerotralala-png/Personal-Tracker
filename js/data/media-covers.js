export {createCoverStorage, isStoredCover, MEDIA_COVER_PREFIX, MEDIA_COVER_MAX_BYTES} from './cover-storage.js';
function artworkTitles(row,kind){
 const terms={games:['video game'],books:['comic book','novel','book','manga'],films:['film','TV series'],albums:['album']};
 const title=row.title.trim().replace(/\s+[–—]\s+/g,': ');
 const suffix=title.match(/\s*\((\d{4})(?:\s+remake)?\)$/i);
 const year=suffix?.[1];
 const base=suffix?title.slice(0,suffix.index):title;
 const names=new Set();
 try{
  const wiki=new URL(row.wikiUrl);
  if(wiki.hostname==='en.wikipedia.org'&&wiki.pathname.startsWith('/wiki/'))
   names.add(decodeURIComponent(wiki.pathname.slice(6)).replaceAll('_',' '));
 }catch{}
 if(year)for(const term of terms[kind])names.add(base+' ('+year+' '+term+')');
 for(const term of terms[kind])names.add(base+' ('+term+')');
 names.add(base);
 names.add(base.replace(/: /g,' '));
 names.add(row.title.replace(/\s*\(\d{4}(?: remake)?\)$/i,''));
 if(kind==='games'&&year&&base.includes(': '))names.add(base.slice(base.indexOf(': ')+2));
 names.add(title);
 return {names,year};
}
async function pause(ms,stopped){
 const end=Date.now()+ms;
 while(Date.now()<end){
  if(stopped?.())return false;
  await new Promise(resolve=>setTimeout(resolve,Math.min(200,end-Date.now())));
 }
 return !stopped?.();
}
async function lookupArtwork(names,fetcher,stopped){
 const params=new URLSearchParams({action:'query',titles:[...names].join('|'),redirects:'1',
  prop:'pageimages|pageprops',piprop:'thumbnail',pithumbsize:'480',pilicense:'any',format:'json',origin:'*'});
 const request=()=>fetcher('https://en.wikipedia.org/w/api.php?'+params,{signal:AbortSignal.timeout(15000)});
 let response=await request();
 if(response.status===429){
  const wait=Number(response.headers.get('retry-after'))||5;
  if(wait<=30&&await pause(wait*1000,stopped))response=await request();
 }
 if(!response.ok)throw Error('Artwork lookup HTTP '+response.status);
 const {query,error}=await response.json();
 if(error)throw Error(error.info);
 return query;
}
function selectArtwork({names,year},kind,query){
 const pages=Object.values(query?.pages||{});
 const types={games:/\b(video game|game)\b/i,films:/\b(film|movie|television|series|anime)\b/i,books:/\b(book|novel|comic|manga)\b/i,albums:/\b(album|ep|recording)\b/i};
 for(const name of names){
  const norm=query?.normalized?.find(item=>item.from===name)?.to||name;
  const redirect=query?.redirects?.find(item=>item.from===norm);
  if(redirect?.tofragment)continue;
  const target=redirect?.to||norm;
  const page=pages.find(p=>p.title===target);
  if(!page||Object.hasOwn(page.pageprops||{},'disambiguation'))continue;
  const description=page.title+' '+(page.pageprops?.['wikibase-shortdesc']||'');
  const edition=page.title.match(/\((\d{4})\b/)?.[1];
  if(year&&(edition?edition!==year:!description.includes(year)))continue;
  if(!types[kind].test(description))continue;
  const source=page.thumbnail?.source||page.original?.source;
  if(source)return source;
 }
 return '';
}
function normalizeArtworkTitle(value){
 return String(value||'').normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
}
async function searchArtworkForRow(row,kind,fetcher){
 const type={games:'video game',books:'book OR manga OR comic',films:'film OR television OR anime',albums:'album'}[kind]||kind;
 const title=String(row.title||'').replace(/\s*\(\d{4}[^)]*\)\s*$/,'').trim();
 const queryText=['"'+title+'"',row.creator||'',kind==='games'?row.platform||'':'',type].filter(Boolean).join(' ');
 const params=new URLSearchParams({action:'query',generator:'search',gsrsearch:queryText,gsrnamespace:'0',gsrlimit:'5',prop:'pageimages|pageprops',piprop:'thumbnail',pithumbsize:'480',format:'json',origin:'*'});
 const response=await fetcher('https://en.wikipedia.org/w/api.php?'+params,{signal:AbortSignal.timeout(15000)});
 if(!response.ok)throw Error('Artwork search HTTP '+response.status);
 const pages=Object.values((await response.json()).query?.pages||{});
 const wanted=normalizeArtworkTitle(title),creator=normalizeArtworkTitle(row?.creator||'');
 const typePattern={games:/\b(video game|game)\b/i,books:/\b(book|novel|comic|manga)\b/i,films:/\b(film|movie|television|series|anime|animated)\b/i,albums:/\b(album|ep|recording)\b/i}[kind];
 const ranked=pages.map(page=>{
  const candidate=normalizeArtworkTitle(page.title),description=page.title+' '+(page.pageprops?.['wikibase-shortdesc']||'')+' '+(page.extract||'');
  const tokens=String(wanted||'').split(' ').filter(Boolean),overlap=tokens.filter(token=>candidate.includes(token)).length/Math.max(1,tokens.length);
  const creatorMatch=creator&&normalizeArtworkTitle(description).includes(creator);
  const exact=candidate===wanted,typeMatch=typePattern.test(description);
  const year=String(row.title).match(/\b(19|20)\d{2}\b/)?.[0],yearMatch=!year||description.includes(year)||candidate.includes(year);
  return {page,score:(exact?4:0)+overlap*3+(creatorMatch?2:0)+(typeMatch?1:0)+(yearMatch?0.5:0),valid:overlap>=0.68&&typeMatch&&yearMatch};
 }).filter(item=>item.valid&&item.page.thumbnail?.source).sort((a,b)=>b.score-a.score);
 return ranked[0]?.page.thumbnail.source||'';
}
async function openLibraryCover(row,fetcher,stopped){
 const title=String(row.title||'').replace(/\s*\(\d{4}[^)]*\)\s*$/,'').trim();
 if(!title||stopped?.())return '';
 const params=new URLSearchParams({title,limit:'5',fields:'key,title,author_name,first_publish_year,cover_i'});
 if(row.creator)params.set('author',String(row.creator));
 const response=await paceOpenLibrary(fetcher,'https://openlibrary.org/search.json?'+params,stopped);
 if(!response?.ok)return '';
 const wanted=normalizeArtworkTitle(title),creator=normalizeArtworkTitle(row.creator||'');
 const docs=(await response.json()).docs||[];
 const hit=docs.find(doc=>{
  const name=normalizeArtworkTitle(doc.title);
  const tokens=wanted.split(' ').filter(Boolean);
  const overlap=tokens.filter(token=>name.includes(token)).length/Math.max(1,tokens.length);
  const authors=(Array.isArray(doc.author_name)?doc.author_name:[]).map(normalizeArtworkTitle);
  const authorOk=!creator||authors.some(name=>name.includes(creator)||creator.includes(name));
  return doc.cover_i&&overlap>=0.6&&authorOk;
 });
 return hit?'https://covers.openlibrary.org/b/id/'+hit.cover_i+'-L.jpg?default=false':'';
}
async function commonsCover(row,kind,fetcher){
 const title=String(row.title||'').replace(/\s*\(\d{4}[^)]*\)\s*$/,'').trim();
 if(!title)return '';
 const label={games:'video game cover',films:'film poster',albums:'album cover',books:'book cover'}[kind]||'cover';
 const params=new URLSearchParams({action:'query',generator:'search',gsrsearch:title+' '+label,gsrnamespace:'6',gsrlimit:'4',prop:'imageinfo',iiprop:'url|mime',format:'json',origin:'*'});
 const response=await fetcher('https://commons.wikimedia.org/w/api.php?'+params,{signal:AbortSignal.timeout(15000)});
 if(!response.ok)return '';
 const pages=Object.values((await response.json()).query?.pages||{});
 const image=pages.map(page=>page.imageinfo?.[0]).find(info=>info?.url&&/^image\/(?:jpeg|png|webp)$/i.test(info.mime||''));
 return image?.url||'';
}
let lastOpenLibrary=0;
async function paceOpenLibrary(fetcher,url,stopped){
 const wait=1100-(Date.now()-lastOpenLibrary);
 if(lastOpenLibrary&&wait>0&&!await pause(wait,stopped))return null;
 if(stopped?.())return null;
 lastOpenLibrary=Date.now();
 return fetcher(url,{signal:AbortSignal.timeout(15000)});
}
const ARTWORK_CACHE_KEY='library_artwork_cache_v1';
const ARTWORK_HIT_MS=30*864e5;
const ARTWORK_MISS_MS=7*864e5;
export function createArtworkCache(store=null){
 const memory=new Map();
 let record={},loaded=!store,writing=Promise.resolve(),dirty=false,usedClock=0;
 function place(key,url,at){
  memory.delete(key);
  memory.set(key,url);
  record[key]={url,at,used:++usedClock};
  dirty=true;
  while(memory.size>400){
   const oldest=memory.keys().next().value;
   memory.delete(oldest);
   delete record[oldest];
  }
 }
 async function load(){
  if(loaded)return;
  loaded=true;
  const saved=await store.meta.get(ARTWORK_CACHE_KEY);
  const now=Date.now();
  if(!saved||typeof saved!=='object')return;
  const entries=Object.entries(saved).filter(([,entry])=>{
   const url=typeof entry?.url==='string'&&(entry.url===''||/^https:\/\//.test(entry.url))?entry.url:null;
   const max=url?ARTWORK_HIT_MS:ARTWORK_MISS_MS;
   return url!==null&&typeof entry.at==='number'&&now-entry.at<=max;
  }).sort((a,b)=>(a[1].used||a[1].at)-(b[1].used||b[1].at));
  for(const [key,entry] of entries){
   const url=entry.url===''||/^https:\/\//.test(entry.url)?entry.url:'';
   memory.set(key,url);
   record[key]={url,at:entry.at,used:++usedClock};
  }
  while(memory.size>400){
   const oldest=memory.keys().next().value;
   memory.delete(oldest);
   delete record[oldest];
   dirty=true;
  }
  if(dirty)await flush();
 }
 function use(key){
  if(!memory.has(key))return undefined;
  const url=memory.get(key);
  const at=record[key]?.at||Date.now();
  place(key,url,at);
  return url;
 }
 function remember(key,url){
  const clean=url&&/^https:\/\//.test(url)?url:'';
  place(key,clean,Date.now());
 }
 function flush(){
  if(!store||!dirty)return writing;
  dirty=false;
  const snapshot=Object.fromEntries(memory.keys().map(key=>[key,record[key]]));
  writing=writing.then(()=>store.meta.set(ARTWORK_CACHE_KEY,snapshot)).catch(error=>console.warn('Artwork cache write failed',error));
  return writing;
 }
 return {load,has:key=>memory.has(key),use,remember,flush};
}
const sessionArtworkCache=createArtworkCache(null);
function artworkCacheKey(row,kind){
 return [kind,normalizeArtworkTitle(row.title),normalizeArtworkTitle(row.creator||row.platform||''),row.coverRepair?'repair':''].join('|');
}
export async function findLibraryArtwork(rows,kind,fetcher=fetch,artworkCache=sessionArtworkCache,options={}){
 const stopped=options.stopped||(()=>false);
 const onProgress=options.onProgress||(()=>{});
 const results=new Map(),blockedFallback=new Set();
 let names=new Set(),batch=[];
 const pending=[];
 await artworkCache.load();
 if(stopped())return results;
 for(const row of rows){
  const key=artworkCacheKey(row,kind);
  const cached=artworkCache.use(key);
  if(cached!==undefined)results.set(row,cached);
  else pending.push(row);
 }
 async function flush(){
  let query=null;
  try{query=await lookupArtwork(names,fetcher,stopped);}catch(error){console.warn('Batch artwork lookup failed',error);}
  for(const [row,options] of batch){
   const match=selectArtwork(options,kind,query);
   results.set(row,match);
   if(!match&&!row.coverRepair&&query?.redirects?.some(item=>options.names.has(item.from)&&item.tofragment))blockedFallback.add(row);
  }
  names=new Set();
  batch=[];
 }
 for(const row of pending){
  if(stopped())return finish(true);
  onProgress(row);
  const options=artworkTitles(row,kind);
  if(names.size+options.names.size>45)await flush();
  for(const name of options.names)names.add(name);
  batch.push([row,options]);
 }
 if(batch.length)await flush();
 const unresolved=pending.filter(row=>!results.get(row)&&!blockedFallback.has(row));
 let cursor=0;
 async function worker(){
  while(cursor<unresolved.length){
   if(stopped())return;
   const row=unresolved[cursor++];
   onProgress(row);
   try{results.set(row,await searchArtworkForRow(row,kind,fetcher));}
   catch(error){console.warn('Artwork search failed for '+row.title,error);results.set(row,'');}
  }
 }
 await Promise.all(Array.from({length:Math.min(2,unresolved.length)},()=>worker()));
 if(stopped())return finish(true);
 if(kind==='books'){
  for(const row of pending.filter(item=>!results.get(item))){
   if(stopped())return finish(true);
   onProgress(row);
   try{
    const url=await openLibraryCover(row,fetcher,stopped);
    if(url)results.set(row,url);
   }catch(error){console.warn('Open Library lookup failed for '+row.title,error);}
  }
 }
 if(stopped())return finish(true);
 for(const row of pending.filter(item=>item.coverRepair&&!results.get(item))){
  if(stopped())return finish(true);
  onProgress(row);
  try{
   const url=await commonsCover(row,kind,fetcher);
   if(url)results.set(row,url);
  }catch(error){console.warn('Commons cover lookup failed for '+row.title,error);}
 }
 return finish(false);
 async function finish(halted){
  const done=halted?pending.filter(row=>results.get(row)):pending;
  await Promise.all(done.map(row=>Promise.resolve(artworkCache.remember(artworkCacheKey(row,kind),results.get(row)||''))));
  await artworkCache.flush();
  return results;
 }
}
