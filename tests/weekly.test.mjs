import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {sumWeeks, movement, weekCSV} from '../web/weekly.mjs';
import {weekly} from '../web/model.mjs';

const rows=[
  {week:35,date:'2025-08-30',positive:0,tests:1,percent:0},
  {week:36,date:'2025-09-06',positive:25,tests:99,percent:2500/99}
];

test('weekly counts require adjacent weeks and usable specimens, including measured zero',()=>{
  assert.equal(movement(rows),25);
  for(const replace of [{positive:null},{tests:0},{date:'2025-09-13'}]){
    assert.equal(movement([rows[0],{...rows[1],...replace}]),null);
  }
  assert.equal(movement(rows.slice(0,1)),null);
});

test('season totals pool tests, never average percentages or impute absent weeks',()=>{
  assert.equal(sumWeeks(rows,36).percent,25);
  assert.equal(sumWeeks(rows,35).positive,0);
  assert.equal(sumWeeks(rows,53),null);
  assert.equal(sumWeeks(rows.slice(1),36).complete,false);
  for(const replace of [{positive:null},{tests:0},{tests:null},{date:'2025-09-13'}]){
    const sum=sumWeeks([rows[0],{...rows[1],...replace}],36);
    assert.equal(sum.complete,false);
    assert.equal(sum.positive,undefined);
  }
});

test('complete years include week 53 and never combine areas or virus columns',()=>{
  const data=JSON.parse(readFileSync(new URL('../web/data/index.json',import.meta.url)));
  const season=data.seasons.find(s=>s.label==='2025-26');
  const rows=weekly(season,'Canada','sarscov2');
  const total=sumWeeks(rows,34);
  assert.equal(total.total,53);
  assert.equal(total.positive,season.values.Canada.sarscov2.reduce((n,row)=>n+row[0],0));
  assert.equal(sumWeeks(rows,53).total,19);
  assert.equal(sumWeeks(rows,1).total,20);
  assert.equal(sumWeeks(weekly(season,'Nunavut','sarscov2'),34).complete,false);
});

test('chart CSV records separate measures, zeros, quote escapes and safe labels',()=>{
  const csv=weekCSV([{area:'=A, "B"',virusName:'Flu',season:'2025-26',edition:{partial:true,source:'demo.csv'},rows:[...rows,{week:37,date:'2025-09-13'}]}],'2025-09-20');
  assert.ok(csv.includes("\"'=A, \"\"B\"\"\""));
  assert.match(csv,/"0","1","0.0000"/);
  assert.match(csv,/"25","99","25.2525"/);
  assert.ok(csv.includes('"2025-09-13","","","","demo.csv"'));
});
