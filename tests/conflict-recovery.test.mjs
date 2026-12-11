import test from 'node:test';
import assert from 'node:assert/strict';
import {createStore} from '../js/data/store.js';
import {createMemoryAdapter} from '../js/data/adapters.js';
import {getSyncConflicts,exportSyncConflicts,clearSyncConflicts,dismissSyncConflict,conflictLabel,newConflictKeys,conflictDifferences} from '../js/data/conflicts.js';
test('reviewed conflicts clear only the reviewed set',async()=>{
 const store={adapter:createMemoryAdapter()};
 const add=key=>store.adapter.put('meta',{key,value:{table:'items',local:{name:'Example'},savedAt:'2026-01-01'}});
 await add('sync-conflict:a');
 const review=await getSyncConflicts(store);
 assert.equal(conflictLabel(review[0]),'Example');
 assert.deepEqual(newConflictKeys(new Set(),review),['sync-conflict:a']);
 await add('sync-conflict:b');
 assert.equal((await exportSyncConflicts(store)).conflicts.length,2);
 await clearSyncConflicts(store,review.map(c=>c.key));
 assert.deepEqual((await getSyncConflicts(store)).map(c=>c.key),['sync-conflict:b']);
 assert.equal(await dismissSyncConflict(store,'cursor:items'),false);
});

test('library differences identify titles by ID and show reordering separately',()=>{
 const book=(id,title)=>({id,title});
 const device={value:{books:[book('a','Before'),book('b','Second')],ignored:1}};
 const cloud={value:{books:[book('b','Second'),book('a','After')],ignored:1}};
 const changes=conflictDifferences('settings',device,cloud);
 assert.deepEqual(changes.map(x=>x.path),[['value','books','Before','title'],['value','books','Order']]);
});

test('restoration queues the reviewed device edit and rejects stale or pending revisions',async()=>{
 const adapter=createMemoryAdapter();
 const store=createStore({adapter,remote:{},autoSync:false});
 const key='sync-conflict:settings:example:test';
 const reviewed={key:'example',value:{name:'Cloud'},updated_at:'2026-01-02T00:00:00.000Z',synced_at:'2026-01-02T00:00:00.000Z'};
 const local={...reviewed,value:{name:'Device'},updated_at:'2026-01-01T00:00:00.000Z',synced_at:null};
 await adapter.put('meta',{key,value:{table:'settings',id:'example',local}});
 await adapter.put('settings',{...reviewed,synced_at:'2026-01-03T00:00:00.000Z'});
 assert.equal(await store.restoreSyncConflict(key,reviewed),false);
 await adapter.put('settings',reviewed);
 await adapter.put('outbox',{key:'settings:example'});
 assert.equal(await store.restoreSyncConflict(key,reviewed),false);
 await adapter.del('outbox','settings:example');
 assert.equal(await store.restoreSyncConflict(key,reviewed),true);
 assert.deepEqual(await store.getSetting('example'),local.value);
 assert.ok(await adapter.get('outbox','settings:example'));
 assert.equal(await adapter.get('meta',key),undefined);
});
