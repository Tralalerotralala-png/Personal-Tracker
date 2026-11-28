import test from 'node:test';
import assert from 'node:assert/strict';
import {libraryWikiKey,wikiFields,wikiSourceUrl,normalizeLibraryWiki,localizedWiki,updateLocalizedWiki} from '../js/ui/library-wiki.js';
test('reference sheet keys are separate from collection records',()=>{
 assert.equal(libraryWikiKey('example'),'library_wiki_v1:example');
 for(const kind of ['games','books','films','albums'])assert.ok(wikiFields(kind).some(x=>x[0]==='releaseDate'));
});
test('reference normalization keeps category fields and excludes personal data',()=>{
 assert.deepEqual(normalizeLibraryWiki('games',{developer:' Studio ',rating:9,notes:'private',overview:' Synopsis ',sources:['https://example.com','javascript:alert(1)','https://example.com']}),{developer:'Studio',overview:'Synopsis',sources:['https://example.com/']});
 assert.deepEqual(normalizeLibraryWiki('albums',{tracklist:'One\nTwo\n',creator:'Artist'}),{creator:'Artist',tracklist:['One','Two']});
 assert.equal(wikiSourceUrl('https://user:password@example.com'),'');
 assert.equal(wikiSourceUrl('http://example.com'),'');
});

test('Spanish reference text never falls back to untranslated English prose',()=>{
 const data={releaseDate:'December 21, 2016',overview:'English overview',sources:['https://example.com'],translations:{es:{releaseDate:'21 de diciembre de 2016',overview:'Resumen en español'}}};
 assert.equal(localizedWiki('games',data,'es').releaseDate,'21 de diciembre de 2016');
 assert.equal(localizedWiki('games',data,'en').overview,'English overview');
 assert.equal(localizedWiki('games',{overview:'English only'},'es').overview,undefined);
 assert.deepEqual(localizedWiki('games',data,'es').sources,['https://example.com/']);
});
test('editing either language preserves the other and shared original track names',()=>{
 const original={creator:'Artist',overview:'English text',translations:{es:{creator:'Artist',overview:'Texto en español'}},tracklist:['Original Title'],sources:['https://example.com/']};
 const edited=updateLocalizedWiki('albums',original,{creator:'Artist',overview:'Nuevo resumen',tracklist:['Original Title'],sources:['https://example.com/']},'es');
 assert.equal(edited.overview,'English text');
 assert.equal(edited.translations.es.overview,'Nuevo resumen');
 assert.deepEqual(edited.tracklist,['Original Title']);
 const next=updateLocalizedWiki('albums',edited,{overview:'New English text',tracklist:['Original Title'],sources:['https://example.com/']},'en');
 assert.equal(next.translations.es.overview,'Nuevo resumen');
 assert.equal(next.overview,'New English text');
});
