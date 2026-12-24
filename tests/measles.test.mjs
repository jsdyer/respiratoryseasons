import test from 'node:test'
import assert from 'node:assert/strict'
import {bounds,compare,csv} from '../web/measles/model.mjs'
const first={year:2025,start:'2024-12-29',curves:{Additional:[0,2,7]},captured:'A',updated:'A'}
const second={...first,curves:{Additional:[3,2,8]},captured:'B',updated:'B'}
test('calendar year boundary',()=>{
 assert.deepEqual(bounds(first,0),['2024-12-29','2025-01-04'])
 assert.deepEqual(bounds(first,52),['2025-12-28','2026-01-03'])
})
test('new area and dated revision compare matching weeks only',()=>{
 const result=compare(second,first,'Additional',2,3)
 assert.equal(result.diff,1)
 assert.equal(result.spans[0].week,3)
 assert.equal(csv(first,second,'Additional',2,3).split('\n').length,5)
})
