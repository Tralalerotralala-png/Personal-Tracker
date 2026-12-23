import test from 'node:test';
import assert from 'node:assert/strict';
import {createStore} from '../js/data/store.js';
import {createMemoryAdapter} from '../js/data/adapters.js';
import {applyLibraryBulkEdit} from '../js/data/library-bulk.js';
import {createArtworkCache,findCoverCandidates} from '../js/data/media-covers.js';

test('bulk edit changes selected titles and undo preserves subsequent edits and deletions',async()=>{
 const store=createStore({adapter:createMemoryAdapter()});
 const key='other_media_library_v1';
 await store.setSetting(key,{books:[{id:'a',status:'Reading'},{id:'b',status:'To read'},{id:'c'},{id:'d'}],films:[{id:'a',status:'Watching'}]});
 const receipt=await applyLibraryBulkEdit(store,{kind:'books',ids:['a','b','c'],field:'status',value:'Finished'});
 assert.equal(receipt.count,3);
 assert.deepEqual((await store.getSetting(key)).books.map(row=>row.status),['Finished','Finished','Finished',undefined]);
 await store.updateSetting(key,data=>({...data,books:data.books.filter(row=>row.id!=='c').map(row=>
  row.id==='a'?{...row,notes:'Later note'}:row.id==='b'?{...row,status:'Reading'}:row)}));
 assert.equal(await receipt.undo(),1);
 assert.deepEqual(await store.getSetting(key),{books:[{id:'a',status:'Reading',notes:'Later note'},{id:'b',status:'Reading'},{id:'d'}],films:[{id:'a',status:'Watching'}]});
});

test('cover suggestions expose multiple matching URLs without caching a winner',async()=>{
 const row={id:'game',title:'Example Game',cover:'https://example.test/current.png'};
 const cache=createArtworkCache();
 const first='https://example.test/cover-1.png',second='https://example.test/cover-2.png';
 const result=await findCoverCandidates(row,'games',{artworkCache:cache,fetcher:async url=>{
  const params=new URL(url).searchParams;
  if(params.has('titles'))return Response.json({query:{pages:{a:{title:'Example Game (video game)',thumbnail:{source:first}}}}});
  return Response.json({query:{pages:{
   a:{title:'Example Game',extract:'Video game',thumbnail:{source:row.cover}},
   b:{title:'Example Game',extract:'Video game',thumbnail:{source:second}},
   c:{title:'Example Game',extract:'Video game',thumbnail:{source:first}}
  }}});
 }});
 assert.deepEqual(result,{urls:[first,second],failed:false});
 assert.equal(cache.has('games|example game||'),false);
});
