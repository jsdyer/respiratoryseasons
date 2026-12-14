import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {revisionWeeks,difference} from '../web/revisions.mjs';
import {weekly} from '../web/model.mjs';
const archive = JSON.parse(readFileSync(new URL('../web/data/index.json', import.meta.url)));
test('BC flu capture comparison for November 14 reproduces the two historical PHAC snapshots',()=>{
  const season = [archive.current,...archive.seasons].find(s=>s?.label==='2026-27');
  const area = 'British Columbia', virus='flu';
  const weeks = revisionWeeks(archive.revisions[season.label],{area,virus,rows:weekly(season,area,virus)});
  const row = weeks.get(45);
  assert.equal(row.date,'2026-11-14');
  assert.equal(row.changed,true);
  const before = row.entries.find(r=>r.checked==='2026-12-06T19:51:27Z');
  const after = row.entries.find(r=>r.checked==='2026-12-13T02:21:14Z');
  assert.deepEqual([before.positive,before.tests,before.percent.toFixed(2)],[934,4227,'22.10']);
  assert.deepEqual([after.positive,after.tests,after.percent.toFixed(2)],[1009,5091,'19.82']);
  const delta = difference(before,after);
  assert.deepEqual([delta.positive,delta.tests,delta.points.toFixed(2)],[75,864,'-2.28']);
  assert.equal(weeks.get(48).entries[0].checked,'2026-12-12T12:52:37Z');
});
test('withdrawals, changed series, reported zeroes and missing denominators',()=>{
  const example = {area:'BC',virus:'flu',rows:[{week:1,date:'2026-01-03'}]};
  const samples = [[],[['BC','rsv',[4,12]]],[['BC','flu',[0,11]]],[],[['BC','flu',[0,0]]],[['BC','flu',null]]];
  const editions = samples.map((sample,i)=>({checked:i,through:'2026-01-03',rows:sample.map(row=>['2026-01-03',...row])}));
  const {entries} = revisionWeeks(editions,example).get(1);
  assert.deepEqual(entries.map(e=>e.percent),[0,0,null,null]);
  assert.equal(difference(entries[0],entries[2]).points,null);
  assert.equal(difference(entries[0],entries[3]).tests,null);
});
test('the latest provisional capture reconciles across all places and viruses',()=>{
  const current=archive.current;
  if (!current) return;
  for(const area of archive.areas) for(const virus in archive.viruses) {
    const rows=weekly(current,area,virus);
    const weeks=revisionWeeks(archive.revisions[current.label],{area,virus,rows});
    for(const r of rows) {
      const last=weeks.get(r.week).entries.at(-1);
      assert.deepEqual([last.checked,last.positive,last.tests],[archive.checked_at,r.positive,r.tests]);
    }
  }
});
