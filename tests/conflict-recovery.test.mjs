import test from 'node:test';
import assert from 'node:assert/strict';
import {createMemoryAdapter} from '../js/data/adapters.js';
import {getSyncConflicts,exportSyncConflicts,clearSyncConflicts,dismissSyncConflict,conflictLabel,newConflictKeys} from '../js/data/conflicts.js';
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
