import test from 'node:test';
import assert from 'node:assert/strict';
import {readings} from '../web/hospital.mjs';

const first={area:'Canada',virus:'flu',rows:[
  {date:'2025-12-27',week:52,percent:1},
  {date:'2026-01-03',week:53,percent:2},
  {date:'2026-01-10',week:1,percent:3}
]};
const hospital={weeks:{
  '2025-12-27':{'Influenza A':3,'Influenza B':0},
  '2026-01-03':{'Influenza A':4,'Influenza B':1},
  '2026-01-10':{'Influenza A':3,'Influenza B':0}
}};
test('match Saturdays over New Year, separating A and B, including a real zero',()=>{
  assert.deepEqual(readings(hospital,first,53).changes,[1,1,1]);
  const r=readings(hospital,first,1);
  assert.deepEqual(r.changes,[1,-1,-1]);
  assert.match(r.summary,/differently/);
});
test('withhold regional and missing-week comparisons',()=>{
  assert.equal(readings(hospital,{...first,area:'Alberta'},1),null);
  assert.equal(readings(hospital,first,2),null);
  assert.deepEqual(readings(hospital,{...first,rows:first.rows.filter(r=>r.week!==53)},1).changes,[null,null,null]);
  assert.deepEqual(readings({weeks:{}},first,1).changes,[1,null,null]);
});
