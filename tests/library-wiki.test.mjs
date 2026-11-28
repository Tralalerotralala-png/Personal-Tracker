import test from 'node:test';
import assert from 'node:assert/strict';
import {libraryWikiKey,wikiFields,wikiSourceUrl,normalizeLibraryWiki} from '../js/ui/library-wiki.js';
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
