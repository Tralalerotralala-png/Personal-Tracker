import test from 'node:test';
import assert from 'node:assert/strict';
import {NAV_ROUTES,NAV_KEY,resolveRoute,orderedNavRoutes,readNavOrder,persistNavOrder,createViewMountController} from '../js/ui/navigation.js';
test('navigation recognizes current and legacy routes and appends new routes',()=>{
 assert.equal(resolveRoute('#games'),'library');
 assert.equal(resolveRoute('#/library'),'library');
 assert.equal(resolveRoute('#constructor'),'overview');
 for(const [key] of NAV_ROUTES)assert.equal(resolveRoute('#'+key),key);
 const order=orderedNavRoutes(['games','library','hub','unknown','inventory']).map(r=>r[0]);
 assert.deepEqual(order.slice(0,3),['library','hub','inventory']);
 assert.equal(new Set(order).size,NAV_ROUTES.length);
});
test('navigation order writes and reads survive restricted storage',()=>{
 const mem=new Map(),storage=()=>({setItem:(k,v)=>mem.set(k,v),getItem:k=>mem.get(k)});
 assert.equal(persistNavOrder(['games','overview'],storage),true);
 assert.deepEqual(JSON.parse(mem.get(NAV_KEY)),['library','overview']);
 assert.deepEqual(readNavOrder(storage),['library','overview']);
 assert.equal(persistNavOrder(['overview'],()=>({setItem(){throw Error('quota');}})),false);
 assert.equal(persistNavOrder(['overview'],()=>{throw Error('blocked');}),false);
 assert.equal(readNavOrder(()=>{throw Error('blocked');}),null);
});
test('view mount runs once, honors first-show configuration and retries failures',async()=>{
 let mount=0,show=0,attempt=0;
 const controller=createViewMountController({
  overview:{mount:()=>mount++,show:()=>show++,showAfterMount:false},
  library:{mount:()=>{if(++attempt===1)throw Error('temporary');},show:()=>show++}
 });
 assert.equal(await controller.show('overview'),true);assert.equal(show,0);
 await controller.show('overview');assert.equal(mount,1);assert.equal(show,1);
 await assert.rejects(controller.show('library'),/temporary/);
 await controller.show('library');assert.equal(attempt,2);assert.equal(show,2);
});
test('stale asynchronous mount does not invoke the old view show',async()=>{
 let release,current=true,shows=0;
 const mount=new Promise(resolve=>{release=resolve;});
 const controller=createViewMountController({library:{mount:()=>mount,show:()=>shows++}});
 const pending=controller.show('library',()=>current);
 current=false;release();assert.equal(await pending,false);assert.equal(shows,0);
});
