import test from 'node:test';
import assert from 'node:assert/strict';
import {weekly,segments} from '../web/model.mjs';
import {metricValue,metricSummary,metricScale} from '../web/metrics.mjs';

const rows=weekly({
  weeks:[[48,'a'],[49,'b'],[50,'c'],[51,'d'],[52,'e'],[53,'f'],[1,'g']],
  values:{A:{v:[[2,4],[5,20],[5,10],null,[0,0],[0,5],[null,9]]}}
},'A','v');

test('count and percentage highs keep their own ties and tested weeks',()=>{
  const positives=metricSummary(rows,'positive');
  assert.deepEqual(positives.peaks.map(r=>r.date),['b','c']);
  assert.equal(positives.valid,4);
  assert.equal(positives.total,7);
  assert.deepEqual(metricSummary(rows).peaks.map(r=>r.date),['a','c']);
  assert.equal(metricValue(rows[1]),25);
  assert.equal(metricValue(rows[1],'positive'),5);
});

test('gaps, missing counts and weeks without tests stay distinct from tested zero',()=>{
  for (const metric of ['percent','positive']) {
    assert.equal(metricValue(undefined,metric),null);
    assert.equal(metricValue({positive:0,tests:null},metric),null);
    assert.equal(metricValue(rows[4],metric),null);
    assert.equal(metricValue(rows[5],metric),0);
    assert.deepEqual(metricSummary(rows.slice(3,5),metric),{peaks:[],valid:0,total:2});
    assert.deepEqual(metricSummary(rows.slice(4),metric).peaks,[rows[5]]);
  }
  assert.deepEqual(segments(rows.map(r=>metricValue(r,'positive'))),[[[0,2],[1,5],[2,5]],[[5,0]]]);
});

test('scales include the high and zero, with whole ticks for specimen counts',()=>{
  for (const max of [0,1,2,4,9,501,1312,6384,50274,905354]) {
    const {ticks,ceiling}=metricScale(max,'positive');
    assert.ok(ticks.every(Number.isInteger));
    assert.equal(ticks[0],0);
    assert.equal(ticks.at(-1),ceiling);
    assert.ok(ceiling>=max && ceiling>0 && ticks.length<=6);
  }
  assert.ok(metricScale(.07).ceiling<1);
  assert.ok(metricScale(99.99).ceiling<=100);
});
