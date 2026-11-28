import test from 'node:test';
import assert from 'node:assert/strict';
import {calendarGridRange} from '../js/ui/calendar.js';
test('month calendar starts on selected weekday and spans six whole weeks',()=>{
 assert.deepEqual(calendarGridRange(2026,11,1),{first:'2026-11-01',start:'2026-10-26',end:'2026-12-06'});
 assert.deepEqual(calendarGridRange(2026,11,0),{first:'2026-11-01',start:'2026-11-01',end:'2026-12-12'});
 assert.deepEqual(calendarGridRange(2027,1,1),{first:'2027-01-01',start:'2026-12-28',end:'2027-02-07'});
});
