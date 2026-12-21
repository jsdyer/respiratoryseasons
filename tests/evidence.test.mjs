import test from 'node:test';
import assert from 'node:assert/strict';
import {earlierMatch,readings} from '../web/hospital.mjs';

const first={area:'Canada',virus:'sarscov2',virusName:'COVID-19',rows:[
  {date:'2025-12-27',week:52,percent:0},
  {date:'2026-01-03',week:53,percent:1},
  {date:'2026-01-10',week:1,percent:2},
  {date:'2026-01-17',week:2,percent:3}
]};
const hospital={through:'2026-01-10',weeks:{
  '2025-12-27':{'COVID-19':0},
  '2026-01-03':{'COVID-19':1},
  '2026-01-10':{'COVID-19':0}
}};
test('a reporting lag leaves the selected week blank and offers a separate comparison',()=>{
  const shown=readings(hospital,first,2);
  assert.equal(shown.rows[0].date,'2026-01-17');
  assert.deepEqual(shown.rows[0].rates,[null]);
  assert.deepEqual(shown.changes,[1,null]);
  assert.equal(earlierMatch(hospital,first,'2026-01-17').week,1);
  assert.equal(earlierMatch(hospital,first,'2026-01-10').week,53);
});

test('an earlier comparison needs two consecutive weeks of both measures in the same season',()=>{
  const gapped={...first,rows:first.rows.map(r=>r.week===1?{...r,percent:null}:r)};
  assert.equal(earlierMatch(hospital,gapped,'2026-01-17').week,53);
  const short={...first,rows:first.rows.slice(2)};
  assert.equal(earlierMatch(hospital,short,'2026-01-17'),null);
  assert.equal(earlierMatch(hospital,{...first,area:'Alberta'},'2026-01-17'),null);
});
