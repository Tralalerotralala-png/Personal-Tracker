import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createStore} from '../js/data/store.js';
import {createMemoryAdapter} from '../js/data/adapters.js';
import {createCoverStorage,isStoredCover,findLibraryArtwork,createArtworkCache} from '../js/data/media-covers.js';
test('cover lookup groups editions and rejects redirects to an unrelated game section',async()=>{
 const rows=[{title:'Example (1996)'},{title:'Example (2002 Remake)'},{title:'Spin-off (2002)'}];
 const matches=await findLibraryArtwork(rows,'games',async url=>{
  const titles=new URL(url).searchParams.get('titles').split('|');
  assert.ok(titles.includes('Example (1996 video game)'));
  assert.ok(titles.includes('Example (2002 video game)'));
  return Response.json({query:{redirects:[{from:'Spin-off',to:'Example (2002 video game)',tofragment:'Gameplay'}],
   pages:{1:{title:'Example (1996 video game)',thumbnail:{source:'original'}},
    2:{title:'Example (2002 video game)',thumbnail:{source:'remake'}}}}});
 });
 assert.deepEqual([...matches.values()],['original','remake','']);
});
test('a cover repair mark keeps searching after a rejected section redirect',async()=>{
 const row={title:'Spin-off (2002)',coverRepair:true};
 const matches=await findLibraryArtwork([row],'games',async url=>{
  const parsed=new URL(url);
  if(parsed.searchParams.get('titles')){
   return Response.json({query:{redirects:[{from:'Spin-off',to:'Example (2002 video game)',tofragment:'Gameplay'}],pages:{}}});
  }
  if(parsed.hostname==='en.wikipedia.org'){
   return Response.json({query:{pages:{9:{title:'Spin-off (2002 video game)',thumbnail:{source:'https://example.test/spin.png'},pageprops:{'wikibase-shortdesc':'2002 video game'},extract:'A 2002 video game.'}}}});
  }
  return Response.json({});
 });
 assert.equal(matches.get(row),'https://example.test/spin.png');
});
test('a red book cover asks Open Library only for the fields it needs',async()=>{
 const row={title:'Dune',creator:'Frank Herbert',tagColor:'red'};
 let asked='';
 const matches=await findLibraryArtwork([row],'books',async url=>{
  const parsed=new URL(url);
  if(parsed.hostname==='openlibrary.org'){
   asked=url;
   return Response.json({docs:[
    {title:'Dune',author_name:['Someone Else'],cover_i:1},
    {title:'Dune',author_name:['Frank Herbert'],cover_i:42},
   ]});
  }
  return Response.json({query:{pages:{}}});
 });
 assert.match(asked,/fields=key%2Ctitle%2Cauthor_name%2Cfirst_publish_year%2Ccover_i/);
 assert.match(asked,/author=Frank\+Herbert/);
 assert.equal(matches.get(row),'https://covers.openlibrary.org/b/id/42-L.jpg?default=false');
});
test('Open Library lookup stops before the next book',async()=>{
 let calls=0;
 await findLibraryArtwork([{title:'Stop One'},{title:'Stop Two'}],'books',async url=>{
  if(new URL(url).hostname==='openlibrary.org')calls++;
  return Response.json({query:{pages:{}},docs:[]});
 },undefined,{stopped:()=>calls>0});
 assert.equal(calls,1);
});
test('artwork lookups survive in device metadata and ignore expired misses',async()=>{
 const saved=new Map();
 const store={meta:{get:async key=>saved.get(key)??null,set:async(key,value)=>{saved.set(key,structuredClone(value));}}};
 const row={title:'Cache Probe Novel',tagColor:'red'};
 let calls=0;
 const fetcher=async()=>{calls++;return Response.json({query:{pages:{}}});};
 const first=createArtworkCache(store);
 await findLibraryArtwork([row],'books',fetcher,first);
 assert.equal(calls>0,true);
 const after=calls;
 const second=createArtworkCache(store);
 assert.equal((await findLibraryArtwork([row],'books',fetcher,second)).get(row),'');
 assert.equal(calls,after);
 const stale=saved.get('library_artwork_cache_v1');
 for(const entry of Object.values(stale))entry.at=Date.now()-8*864e5;
 const third=createArtworkCache(store);
 await findLibraryArtwork([row],'books',fetcher,third);
 assert.equal(calls>after,true);
});
test('artwork cache evicts the least recently used entry',async()=>{
 const saved=new Map();
 const store={meta:{get:async key=>saved.get(key)??null,set:async(key,value)=>{saved.set(key,structuredClone(value));}}};
 const cache=createArtworkCache(store);
 await cache.load();
 for(let i=0;i<400;i++)cache.remember('k'+i,i===0?'':'https://example.test/'+i+'.jpg');
 cache.use('k0');
 cache.remember('k400','https://example.test/new.jpg');
 await cache.flush();
 const reloaded=createArtworkCache(store);
 await reloaded.load();
 assert.equal(reloaded.use('k0'),'');
 assert.equal(reloaded.has('k1'),false);
 assert.equal(reloaded.use('k400'),'https://example.test/new.jpg');
});
import {exportPortableArchive,restorePortableArchive} from '../js/data/portable-archive.js';
const image='data:image/png;base64,iVBORw0KGgo=';
const makeStore=()=>createStore({adapter:createMemoryAdapter()});
for(const [key,kind] of [['game_library_v1','games'],['other_media_library_v1','books']]){
 test(key+' stores independently synced cover references and round-trips through TAR',async()=>{
  const store=makeStore(),covers=createCoverStorage(store);
  const legacy={id:'one',title:'Example',cover:image};
  assert.equal(covers.source(legacy),image);
  const fields=await covers.prepare(legacy,image);
  assert.match(fields.coverRef,/^media_cover:/);
  const record={...legacy,...fields};
  await store.setSetting(key,{[kind]:[record]});
  assert.ok(!JSON.stringify(await store.getSetting(key)).includes('data:image/'));
  const other=createCoverStorage(store);
  await other.prime([record]);
  assert.equal(other.source(record),image);
  assert.equal(await other.resolve(record),image);
  assert.equal(await other.cleanup(record.coverRef),false);
  assert.deepEqual(await other.prepare(record,''),fields);
  const {blob}=await exportPortableArchive({store,include:{photos:false,games:false,audio:false}});
  const restored=makeStore();
  await restorePortableArchive({store:restored,archive:blob,client:null});
  const saved=(await restored.getSetting(key))[kind][0];
  assert.equal(await createCoverStorage(restored).resolve(saved),image);
  await store.setSetting(key,{[kind]:[]});
  assert.equal(await other.cleanup(record.coverRef),true);
  assert.equal(await store.getSetting(record.coverRef),null);
  assert.equal((await store.get('settings',record.coverRef,{includeDeleted:true})).value,null);
 });
}
test('legacy URLs remain direct and uploaded image limit is enforced',async()=>{
 const covers=createCoverStorage(makeStore());
 assert.deepEqual(await covers.prepare(null,'https://example.test/cover.png'),{cover:'https://example.test/cover.png',coverRef:null});
 assert.equal(isStoredCover(image),true);
 assert.equal(isStoredCover('data:image/svg+xml;base64,AAAA'),false);
 assert.equal(isStoredCover('data:image/png;base64,'+'A'.repeat(164000)),false);
});

test('downloaded cover payloads can be written to a stable shared reference',async()=>{
 const store=makeStore(),covers=createCoverStorage(store);
 const ref='media_cover:12345678-1234-1234-1234-123456789abc';
 await covers.storeDownloaded(ref,image);
 assert.equal(await store.getSetting(ref),image);
 assert.equal(covers.source({coverRef:ref}),image);
});
test('remote cover downloads reject insecure URLs before network access',async()=>{
 const covers=createCoverStorage(makeStore());
 await assert.rejects(()=>covers.download('http://example.test/cover.jpg'),/secure cover URL/);
});
test('game detail has independent platform-label checkboxes defaulted off and merge-safe writes',()=>{
 const games=fs.readFileSync(new URL('../js/ui/games.js',import.meta.url),'utf8');
 assert.match(games,/GAME_PLATFORMS\.map\(name=>h\('label'/);
 assert.match(games,/platformLabels:\[\.\.\.selectedPlatformLabels\]/);
 assert.match(games,/Array\.isArray\(existing\?\.platformLabels\)\?existing\.platformLabels:\[\]/);
 assert.match(games,/const labels=Array\.isArray\(game\.platformLabels\)\?game\.platformLabels:\[\]/);
 assert.doesNotMatch(games,/game\.showPlatformLabels!==false/);
 assert.match(games,/store\.updateSetting\(KEY/);
 const library=fs.readFileSync(new URL('../js/ui/media-library.js',import.meta.url),'utf8');
 assert.match(library,/Download missing covers/);
 assert.match(library,/coverRepair/);
 assert.match(library,/findLibraryArtwork\(unresolved,kind,fetch,artworkLookups,/);
 assert.match(library,/return covers.download\(url\)/);
});

test('manga interior pages sync to shared settings and render as separate cards',()=>{
 const library=fs.readFileSync(new URL('../js/ui/media-library.js',import.meta.url),'utf8');
 const styles=fs.readFileSync(new URL('../css/app.css',import.meta.url),'utf8');
 assert.match(library,/media-inner-pages:cloud:v1:/);
 assert.match(library,/New pages sync to your library when you save/);
 assert.match(library,/await store\.setSetting\(syncedPagesKey\(draftId\),synced\)/);
 assert.match(library,/await store\.meta\.delete\(localPagesKey\(draftId\)\)/);
 assert.match(library,/media-inner-page-card/);
 assert.match(library,/compactInteriorPayload/);
 assert.match(library,/client\?\.functions\?\.invoke/);
 assert.match(library,/cover-import/);
 assert.match(styles,/\.media-inner-gallery\{display:grid;grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
});

test('library-wide wiki refresh and synced media deletions are wired',()=>{
 const library=fs.readFileSync(new URL('../js/ui/media-library.js',import.meta.url),'utf8');
 const merge=fs.readFileSync(new URL('../atomic_shared_library_merge.sql',import.meta.url),'utf8');
 assert.match(library,/migrateWiki/);
 assert.match(library,/fetchAndSaveLibraryWiki\(store,kind,row,\{force:true\}\)/);
 assert.match(library,/deletedItems/);
 assert.match(merge,/merge_library_array_with_deletions/);
 assert.match(merge,/deletedItems/);
});
