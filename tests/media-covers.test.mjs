import test from 'node:test';
import assert from 'node:assert/strict';
import {createStore} from '../js/data/store.js';
import {createMemoryAdapter} from '../js/data/adapters.js';
import {createCoverStorage,isStoredCover} from '../js/data/media-covers.js';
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
