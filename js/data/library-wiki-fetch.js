// Shared automatic and manual lookups. Only verified title/type matches are saved.
const jobs=new WeakMap();
const keyFor=id=>'library_wiki_v1:'+id;
const normalize=text=>String(text||'').normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const baseTitle=text=>normalize(String(text||'').replace(/\s*\([^)]*\)\s*$/,''));
export function matchesWikiEntry(row,kind,page){
 if(!page?.extract||Object.hasOwn(page.pageprops||{},'disambiguation')||page.missing!==undefined)return false;
 if(baseTitle(row.title)!==baseTitle(page.title))return false;
 const intro=normalize(page.extract.slice(0,800));
 const types={games:/\b(game|gaming)\b/,books:/\b(book|novel|manga|comic|comics)\b/,films:/\b(film|movie|television|anime|animated|animation|miniseries)\b/,albums:/\b(album|record|recording|ep)\b/};
 if(!types[kind]?.test(intro)||/\bfictional character\b/.test(intro.slice(0,250)))return false;
 const year=String(row.title).match(/\((\d{4})\)/)?.[1];
 if(year&&!intro.includes(year)&&!String(page.title).includes(year))return false;
 if(row.creator&&!/[;()]/.test(row.creator)&&!intro.includes(normalize(row.creator)))return false;
 return true;
}
async function request(url,params,fetcher){
 const response=await fetcher(url+'?'+new URLSearchParams({...params,format:'json',origin:'*'}),{signal:AbortSignal.timeout(12000)});
 if(!response.ok)throw Error('Wiki lookup failed: '+response.status);
 const data=await response.json();if(data.error)throw Error(data.error.info||'Wiki lookup failed');return data;
}
export async function findWikipediaEntry(row,kind,fetcher=globalThis.fetch){
 const shared={action:'query',prop:'extracts|info|pageprops',exintro:'1',explaintext:'1',inprop:'url',redirects:'1'};
 let title=row.title;
 try{const url=new URL(row.wikiUrl);if(url.hostname==='en.wikipedia.org'&&url.pathname.startsWith('/wiki/'))title=decodeURIComponent(url.pathname.slice(6)).replace(/_/g,' ');}catch{}
 const direct=await request('https://en.wikipedia.org/w/api.php',{...shared,titles:title},fetcher);
 const exact=Object.values(direct.query?.pages||{}).find(page=>matchesWikiEntry(row,kind,page));
 if(exact)return exact;
 const terms={games:'"video game"',books:'(manga OR book OR comic OR novel)',films:'(film OR television OR anime)',albums:'album'};
 const search=await request('https://en.wikipedia.org/w/api.php',{...shared,generator:'search',gsrsearch:`"${row.title}" ${row.creator||''} ${terms[kind]||''}`,gsrlimit:'5'},fetcher);
 return Object.values(search.query?.pages||{}).sort((a,b)=>(a.index||0)-(b.index||0)).find(page=>matchesWikiEntry(row,kind,page))||null;
}
async function referenceFacts(page,kind,fetcher){
 const id=page.pageprops?.wikibase_item;if(!/^Q\d+$/.test(id||''))return {};
 const data=await request('https://www.wikidata.org/w/api.php',{action:'wbgetentities',ids:id,props:'claims'},fetcher);
 const claims=data.entities?.[id]?.claims||{};
 const values=property=>(claims[property]||[]).filter(c=>c.rank!=='deprecated').map(c=>c.mainsnak?.datavalue?.value).filter(v=>v!=null);
 const mapping={games:{developer:'P178',publisher:'P123',platforms:'P400',genre:'P136',modes:'P404'},books:{creator:'P50',publisher:'P123',genre:'P136'},films:{creator:'P57',studio:'P272',publisher:'P750',genre:'P136'},albums:{creator:'P175',publisher:'P264',genre:'P136'}}[kind]||{};
 const ids=[...new Set(Object.values(mapping).flatMap(p=>values(p).map(v=>v.id).filter(Boolean)))].slice(0,40);
 const entities=ids.length?(await request('https://www.wikidata.org/w/api.php',{action:'wbgetentities',ids:ids.join('|'),props:'labels',languages:'en'},fetcher)).entities:{};
 const facts={};
 for(const [field,property] of Object.entries(mapping)){
  const labels=values(property).map(v=>entities?.[v.id]?.labels?.en?.value).filter(Boolean);
  if(labels.length)facts[field]=[...new Set(labels)].join('; ').slice(0,500);
 }
 const dates=values('P577').filter(v=>v.time).map(v=>v.precision>=11?v.time.slice(1,11):v.precision===10?v.time.slice(1,8):v.time.slice(1,5));
 if(dates.length)facts.releaseDate=[...new Set(dates)].sort().join('; ').slice(0,500);
 const duration=values('P2047')[0];if(duration?.amount)facts.length=duration.amount.replace(/^\+/,'')+' minutes';
 return facts;
}
export function fetchAndSaveLibraryWiki(store,kind,row,{fetcher=globalThis.fetch,force=false}={}){
 let pending=jobs.get(store);if(!pending){pending=new Map();jobs.set(store,pending);}
 if(pending.has(row.id))return pending.get(row.id);
 const job=(async()=>{
  const saved=await store.getSetting(keyFor(row.id),null);
  if(saved?.overview&&!force)return saved;
  const page=await findWikipediaEntry(row,kind,fetcher);if(!page)return null;
  let facts={};try{facts=await referenceFacts(page,kind,fetcher);}catch{/* The verified summary remains useful when Wikidata is unavailable. */}
  const libraryKey=kind==='games'?'game_library_v1':'other_media_library_v1';
  const library=await store.getSetting(libraryKey,{});
  if(!library?.[kind]?.some(item=>item.id===row.id&&item.title===row.title)||library.deletedItems?.[kind]?.includes(row.id))return null;
  const source=page.fullurl||'https://en.wikipedia.org/wiki/'+encodeURIComponent(page.title.replace(/ /g,'_'));
  return store.updateSetting(keyFor(row.id),previous=>{
   if(previous?.overview&&!force)return previous;
   // A forced repair replaces stale reference data while keeping user-authored fields.
   const preserved=previous||{};
   return {...preserved,...facts,overview:page.extract.trim().slice(0,6000),sources:[...new Set([...(Array.isArray(previous?.sources)&&!force?previous.sources:[]),source])]};
  },{});
 })().finally(()=>pending.delete(row.id));
 pending.set(row.id,job);return job;
}
export function startAutomaticLibraryWiki(store,{events=globalThis.window,fetcher=globalThis.fetch}={}){
 let running=null,again=false,stopped=false,retryTimer=null;
 const attempted=new Set();
 const failed=new Set();
 function refresh(){
  if(stopped)return Promise.resolve();
  if(running){again=true;return running;}
  running=(async()=>{
   do{
    again=false;
    for(const key of ['game_library_v1','other_media_library_v1']){
     const library=await store.getSetting(key,{});
     for(const kind of key==='game_library_v1'?['games']:['books','films','albums'])for(const row of library?.[kind]||[]){
      if(stopped)return;
      if(globalThis.navigator?.onLine===false)return;
      const identity=kind+':'+row.id+':'+row.title;
      if(attempted.has(identity)||library.deletedItems?.[kind]?.includes(row.id))continue;
      attempted.add(identity);
      try{await fetchAndSaveLibraryWiki(store,kind,row,{fetcher});}catch(error){
       console.warn('Automatic wiki lookup deferred',error);failed.add(identity);
       if(!retryTimer){
        retryTimer=setTimeout(()=>{retryTimer=null;for(const id of failed)attempted.delete(id);failed.clear();void refresh();},60000);
        retryTimer.unref?.();
       }
      }
     }
    }
   }while(again&&!stopped);
  })().catch(console.warn).finally(()=>{running=null;});
  return running;
 }
 const unsubscribe=store.subscribe(event=>{
  if(event.type==='change'&&event.tables?.includes('settings')&&(!event.ids||event.ids.some(id=>['game_library_v1','other_media_library_v1'].includes(id))))void refresh();
 });
 const online=()=>{clearTimeout(retryTimer);retryTimer=null;attempted.clear();failed.clear();void refresh();};
 events?.addEventListener('online',online);
 void refresh();
 return {refresh,stop(){stopped=true;clearTimeout(retryTimer);unsubscribe();events?.removeEventListener('online',online);}};
}
