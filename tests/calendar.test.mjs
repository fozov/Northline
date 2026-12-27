import test from 'node:test';
import assert from 'node:assert/strict';
import {events, matches, start} from '../src/calendar.ts';
const ids=(date,r='both',local=true)=>matches(new Date(date+'T12:00:00'),r,local).map(e=>e.id);
test('55 distinct events, nine regional dates and valid local dates',()=>{
  assert.equal(new Set(events.map(e=>e.id)).size,55);
  assert.equal(events.filter(e=>e.regional).length,9);
  for(let y=2000;y<=2100;y++)for(const e of events)assert.equal(start(e,y).getFullYear(),y);
});
test('Eastern and Western Easter and Maslenitsa',()=>{
  assert.ok(ids('2026-04-05','us').includes('easter'));
  assert.ok(ids('2026-04-12','ru').includes('pascha'));
  assert.deepEqual(ids('2025-04-20'),['pascha','easter']);
  assert.ok(ids('2026-02-16','ru').includes('maslenitsa'));
  assert.ok(ids('2026-02-22','ru').includes('maslenitsa'));
  assert.deepEqual(ids('2026-02-23','ru'),['feb23']);
});
test('US weekdays and country filtering',()=>{
  for(const [d,id] of [['01-19','mlk'],['02-16','washington'],['05-25','memorial'],['09-07','labor'],['10-12','columbus'],['11-26','thanks']]){
    assert.ok(ids('2026-'+d,'us').includes(id));
    assert.ok(!ids('2026-'+d,'ru').includes(id));
  }
});
test('Single-day holidays beat a week and regional filters are respected',()=>{
  assert.deepEqual(ids('2027-01-07'),['xmasRu','winter']);
  assert.deepEqual(ids('2027-01-09'),[]);
  assert.deepEqual(ids('2026-08-30','ru',false),[]);
  assert.deepEqual(ids('2026-08-30','ru'),['tatar']);
  assert.deepEqual(ids('2026-12-31'),['eve']);
  assert.deepEqual(ids('2027-01-01'),['newyear']);
});
