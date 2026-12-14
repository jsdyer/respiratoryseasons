import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {weekly, summary, orderedWeeks} from '../web/model.mjs';

const data = JSON.parse(readFileSync(new URL('../web/data/index.json',import.meta.url)));
test('archive peak uses tests as denominator', () => {
  const season = data.seasons.find(s => s.label === '2025-26');
  const {peaks} = summary(weekly(season, 'Canada', 'flu'));
  assert.equal(peaks[0].date, '2025-12-27');
  assert.equal(peaks[0].tests, 59729);
});
test('ignore unavailable counts, preserve true zero and equal peaks', () => {
  const season = {weeks:[[51,'a'],[52,'b'],[53,'c'],[1,'d'],[2,'e'],[3,'f']],
    values:{A:{v:[[0,4],[1,4],[2,8],[null,4],[0,0],null]}}};
  const rows = weekly(season, 'A', 'v');
  assert.equal(summary(rows).valid, 3);
  assert.deepEqual(summary(rows).peaks.map(r => r.date), ['b','c']);
  assert.equal(summary(weekly(season,'B','v')).valid, 0);
  assert.deepEqual(orderedWeeks([rows]), [51,52,53,1,2,3]);
});

import {align, comparisons, segments, peakGap} from '../web/model.mjs';

test('the order of national flu and RSV peaks changed between seasons',()=>{
  const pick = season => comparisons(data,{mode:'virus',season,area:'Canada',virus:'flu',otherVirus:'rsv'});
  assert.equal(peakGap(pick('2024-25')),-8);
  assert.equal(peakGap(pick('2025-26')),7);
  assert.equal(peakGap(pick('2025-26').map(s=>({...s,stats:{peaks:[]}}))),null);
});
test('area comparisons and identical selections',()=>{
  const values={mode:'area',season:'2024-25',area:'British Columbia',virus:'flu',otherArea:'Nova Scotia'};
  assert.equal(peakGap(comparisons(data,values)),3);
  assert.equal(comparisons(data,{...values,otherArea:values.area}).length,1);
});
test('break lines across missing weeks and preserve zero and isolated observations',()=>{
  assert.deepEqual(segments([0,null,1,2,undefined,0]),[[[0,0]],[[2,1],[3,2]],[[5,0]]]);
  const rows=align(['2025-26','2024-25'].map(label=>weekly(data.seasons.find(s=>s.label===label),'Canada','flu')));
  const extra=rows.find(w=>w.week===53);
  assert.equal(extra.rows[1],undefined);
  assert.ok(extra.rows[0].date);
});

import {adjacentSeason, recentComparison, throughLatest} from '../web/model.mjs';
test('compare adjacent seasons and keep the oldest distinct',()=>{
  const labels=['2026-27','2025-26','2024-25'];
  assert.deepEqual(labels.map(s=>adjacentSeason(labels,s)),[labels[1],labels[2],labels[1]]);
});
test('matching crosses New Year and uses calendar dates for changes',()=>{
  const row=(week,date,positive=1)=>({week,date,positive,tests:2,percent:positive*50});
  const a={season:'new',edition:{partial:true},rows:[row(51,'2020-12-26'),row(53,'2021-01-09'),row(1,'2021-01-16'),row(2,'2021-01-23',0)]};
  const b={season:'old',edition:{},rows:[row(52,'2019-12-28'),row(2,'2020-01-11'),row(3,'2020-01-18',2)]};
  const info=recentComparison([b,a]);
  assert.equal(info.latest.percent,0);
  assert.equal(info.previous.week,1);
  assert.equal(info.four.week,51);
  assert.equal(info.matched.week,2);
  assert.equal(throughLatest([a,b])[1].stats.peaks[0].percent,50);
  assert.equal(b.rows.length,3);
  a.rows.shift();
  assert.equal(recentComparison([a,b]).four,undefined);
  assert.equal(recentComparison([b]),null);
});

import {weekSnapshot} from '../web/model.mjs';
test('regional panel requires the exact week and valid tests seven days apart',()=>{
  const data={areas:['A','B'],viruses:{flu:'Influenza',rsv:'RSV'}};
  const season={weeks:[[52,'2023-12-30'],[1,'2024-01-06'],[3,'2024-01-20']],values:{A:{flu:[[1,10],[0,3],[7,11]],rsv:[[0,0],[1,2]]}}};
  assert.equal(weekSnapshot(data,season,2),null);
  const rows=weekSnapshot(data,season,1).rows;
  assert.equal(rows[0].items[0].change,-10);
  assert.equal(rows[0].items[1].change,null);
  assert.equal(rows[1].items[1].reported,false);
  assert.equal(weekSnapshot(data,season,3).rows[0].items[0].change,null);
});
