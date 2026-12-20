import test from 'node:test';
import assert from 'node:assert/strict';
import {checkOwnerLock} from '../js/data/app-data.js';
test('owner status never treats client signup flag or failed RPC as verification',async()=>{
 const client={rpc:async name=>{assert.equal(name,'tracker_account_allowed');return {data:true,error:null};}};
 assert.equal(await checkOwnerLock({mode:'local'}),'local');
 assert.equal(await checkOwnerLock({mode:'cloud',client,config:{ALLOW_NEW_USER:true}}),'signup-open');
 assert.equal(await checkOwnerLock({mode:'cloud',client,offlineAuthorized:true}),'offline');
 assert.equal(await checkOwnerLock({mode:'cloud',client}),'verified');
 assert.equal(await checkOwnerLock({mode:'cloud',client:{rpc:async()=>({data:false})}}),'unverified');
 assert.equal(await checkOwnerLock({mode:'cloud',client:{rpc:async()=>{throw Error('offline');}}}),'unverified');
});
