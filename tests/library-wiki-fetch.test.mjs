import test from 'node:test';
import assert from 'node:assert/strict';
import {createStore} from '../js/data/store.js';
import {createMemoryAdapter} from '../js/data/adapters.js';
import {matchesWikiEntry,findWikipediaEntry,fetchAndSaveLibraryWiki,startAutomaticLibraryWiki} from '../js/data/library-wiki-fetch.js';

const page=(title,extract,extra={})=>({title,extract,pageprops:{},...extra});
const response=data=>({ok:true,json:async()=>data});
const fixture=()=>createStore({adapter:createMemoryAdapter()});

test('wiki matches reject character names, unrelated types, creators and wrong editions',()=>{
 const book={title:'Uzumaki',creator:'Junji Ito'};
 assert.equal(matchesWikiEntry(book,'books',page('Naruto Uzumaki','Naruto Uzumaki is a fictional character in a manga.')),false);
 assert.equal(matchesWikiEntry(book,'books',page('Uzumaki','Uzumaki is a manga written by Junji Ito.')),true);
 assert.equal(matchesWikiEntry(book,'books',page('Uzumaki','Uzumaki is a manga written by Another Author.')),false);
 assert.equal(matchesWikiEntry({title:'Souvlaki'},'albums',page('Souvlaki','Souvlaki is a Greek food.')),false);
 assert.equal(matchesWikiEntry({title:'Dead Space (2023)'},'games',page('Dead Space (2008 video game)','Dead Space is a 2008 video game.')),false);
 assert.equal(matchesWikiEntry(book,'books',page('Uzumaki','Uzumaki is a manga by Junji Ito.',{pageprops:{disambiguation:''}})),false);
});

test('lookup honors the explicit article and does not choose the first unrelated search result',async()=>{
 const urls=[];
 const fetcher=async url=>{urls.push(new URL(url));return response({query:{pages:{9:page('Naruto Uzumaki','Naruto Uzumaki is a fictional character in a manga.'),20:page('Uzumaki','Uzumaki is a manga by Junji Ito.')}}});};
 const found=await findWikipediaEntry({title:'Uzumaki',creator:'Junji Ito',wikiUrl:'https://en.wikipedia.org/wiki/Uzumaki'},'books',fetcher);
 assert.equal(found.title,'Uzumaki');
 assert.equal(urls[0].searchParams.get('titles'),'Uzumaki');
 assert.equal(urls.length,1);
 const none=await findWikipediaEntry({title:'Unknown Book'},'books',async()=>response({query:{pages:{1:page('Different Book','Different Book is a novel.')}}}));
 assert.equal(none,null);
});

test('automatic service saves new items from all four collections without a button',async()=>{
 const store=fixture(),events=new EventTarget();
 const service=startAutomaticLibraryWiki(store,{events,fetcher:async url=>{
  const title=new URL(url).searchParams.get('titles');
  return response({query:{pages:{1:page(title,`${title} is a video game, book, film and album.`)}}});
 }});
 await service.refresh();
 await store.setSetting('game_library_v1',{games:[{id:'g',title:'Example Game'}]});
 await store.updateSetting('other_media_library_v1',()=>({books:[{id:'b',title:'Example Book'}],films:[{id:'f',title:'Example Film'}],albums:[{id:'a',title:'Example Album'}]}));
 await service.refresh();
 for(const id of ['g','b','f','a']){
  const saved=await store.getSetting('library_wiki_v1:'+id);
  assert.ok(saved?.overview,id);
  assert.ok(saved.sources[0].startsWith('https://en.wikipedia.org/wiki/'));
 }
 service.stop();
});

test('concurrent lookup preserves an edit made while the request is in flight',async()=>{
 const store=fixture(),row={id:'b',title:'Example Book'};
 await store.setSetting('other_media_library_v1',{books:[row]});
 let release,started;
 const ready=new Promise(resolve=>{started=resolve;});
 const fetcher=async()=>{started();return new Promise(resolve=>{release=()=>resolve(response({query:{pages:{1:page(row.title,'Example Book is a novel.')}}}));});};
 const first=fetchAndSaveLibraryWiki(store,'books',row,{fetcher});
 const second=fetchAndSaveLibraryWiki(store,'books',row,{fetcher});
 assert.equal(first,second);
 await ready;
 await store.setSetting('library_wiki_v1:b',{overview:'My corrected summary',creator:'Author'});
 release();await first;
 assert.equal((await store.getSetting('library_wiki_v1:b')).overview,'My corrected summary');
});

test('forced lookup replaces a stale reference while preserving translations',async()=>{
 const store=fixture(),row={id:'b',title:'Example Book'};
 await store.setSetting('other_media_library_v1',{books:[row]});
 await store.setSetting('library_wiki_v1:b',{overview:'Wrong title summary',sources:['https://en.wikipedia.org/wiki/Wrong'],tracklist:['Keep me'],translations:{es:{overview:'Resumen guardado'}}});
 const saved=await fetchAndSaveLibraryWiki(store,'books',row,{force:true,fetcher:async()=>response({query:{pages:{1:page('Example Book','Example Book is a novel by the correct author.')}}})});
 assert.equal(saved.overview,'Example Book is a novel by the correct author.');
 assert.deepEqual(saved.sources,['https://en.wikipedia.org/wiki/Example_Book']);
 assert.deepEqual(saved.tracklist,['Keep me']);
 assert.equal(saved.translations.es.overview,'Resumen guardado');
});

test('lookup does not save a sheet for an item deleted during the request',async()=>{
 const store=fixture(),row={id:'b',title:'Example Book'};
 await store.setSetting('other_media_library_v1',{books:[row]});
 const result=await fetchAndSaveLibraryWiki(store,'books',row,{fetcher:async()=>{
  await store.setSetting('other_media_library_v1',{books:[],deletedItems:{books:['b']}});
  return response({query:{pages:{1:page(row.title,'Example Book is a novel.')}}});
 }});
 assert.equal(result,null);
 assert.equal(await store.getSetting('library_wiki_v1:b'),null);
});

test('offline failure leaves the item saved and retries on the online event',async()=>{
 const store=fixture(),events=new EventTarget();let calls=0,available=false;
 await store.setSetting('other_media_library_v1',{books:[{id:'b',title:'Example Book'}]});
 const service=startAutomaticLibraryWiki(store,{events,fetcher:async()=>{
  calls++;if(!available)return {ok:false,status:503};
  return response({query:{pages:{1:page('Example Book','Example Book is a novel.')}}});
 }});
 await service.refresh();assert.equal(await store.getSetting('library_wiki_v1:b'),null);
 assert.equal((await store.getSetting('other_media_library_v1')).books.length,1);
 available=true;events.dispatchEvent(new Event('online'));await service.refresh();
 assert.ok((await store.getSetting('library_wiki_v1:b')).overview);
 assert.equal(calls,2);service.stop();
});
