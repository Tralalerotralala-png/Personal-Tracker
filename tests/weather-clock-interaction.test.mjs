import test from 'node:test';
import assert from 'node:assert/strict';
import {weatherClockDialSvg,uvClockBand} from '../js/ui/weather-clock.js';
test('UV ring has an interactive wedge even at zero and missing readings',()=>{
 const slots=Array.from({length:24},(_,hour)=>({hour,time:String(hour).padStart(2,'0')+':00',label:'Clear',temp:20,color:'#aaa',uv:hour===1?null:hour===12?6:0}));
 const svg=weatherClockDialSvg(slots,{selectedHour:0});
 assert.equal((svg.match(/data-ring="uv"/g)||[]).length,24);
 assert.equal((svg.match(/data-ring="sky"/g)||[]).length,24);
 assert.match(svg,/00:00 · UV 0\.0/);
 assert.equal(uvClockBand(0).color,'#35445e');
 assert.notEqual(uvClockBand(null).color,uvClockBand(0).color);
});
