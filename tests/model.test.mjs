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
