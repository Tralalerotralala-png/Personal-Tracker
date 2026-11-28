import test from 'node:test';
import assert from 'node:assert/strict';
import Ola from '../js/vendor/ola.js';
import {createShelfDrag,shelfDragPose} from '../js/ui/shelf-drag.js';
import {readFileSync} from 'node:fs';
test('local Ola interpolation starts finite and stores new rotation targets',()=>{
 const value=Ola({rx:0,ry:0,rz:0},105);
 value.set({rx:12,ry:-10,rz:3});
 assert.equal(value.$rx,12);
 assert.equal(value.$ry,-10);
 assert.ok(Number.isFinite(value.rx));
 assert.ok(Number.isFinite(value.ry));
});
test('animation library is offline-cached and has a license notice',()=>{
 const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
 assert.match(read('sw.js'),/\.\/js\/vendor\/ola\.js/);
 assert.match(read('js/vendor/ola.LICENSE'),/Copyright \(c\) 2019 Francisco Presencia/);
 assert.match(read('js/ui/shelf-drag.js'),/import Ola from/);
 assert.match(read('docs/animation-toolkit.md'),/drawcall\/Proton/);
});

test('drag module imports successfully and retains finite rotation targets',()=>{
 assert.equal(typeof createShelfDrag,'function');
 const pose=shelfDragPose(15,-20);
 const tilt=Ola({rx:0,ry:0,rz:0},105);
 if(['rx','ry','rz'].some(k=>Math.abs(tilt['$'+k]-pose[k])>.35))tilt.set(pose);
 for(const k of ['rx','ry','rz']){assert.equal(tilt['$'+k],pose[k]);assert.ok(Number.isFinite(tilt[k]));}
});
