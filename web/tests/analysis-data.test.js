import test from 'node:test'
import assert from 'node:assert/strict'
import {analysisData, exhibitionSample, interpolation, populationStats, classIndex} from '../src/analysis-data.js'
test('shared demo means, gradient, midpoint and ECe bands',()=>{
 const d=analysisData(null,[],true)
 for (const key of Object.keys(exhibitionSample)) assert.ok(Math.abs(d.readings[key]-exhibitionSample[key])<1e-10)
 assert.equal(d.segments.length,0)
 assert.equal(d.intelligence.series.ec.rows.length,6)
 const segment={start:{ec:2,distance:0},end:{ec:4,distance:10},slope:.2}
 assert.equal(interpolation(segment,5),3)
 assert.equal(interpolation(segment,11),null)
 assert.deepEqual([1.99,2,4,8,16,16.1].map(v=>classIndex('ec',v)),[0,1,2,3,3,4])
 assert.equal(populationStats([2,4]).sd,1)
})
test('empty, single, unknown distance and incompatible samples do not invent interpolation',()=>{
 const p={ec:3, moisture:22,temperature:31,method:'bulk-soil-probe',distance:4}
 for(const points of [[],[p],[p,{...p,distance:undefined}],[p,{...p,distance:5,temperature:38}]]){
  const d=analysisData({points},[],false)
  assert.equal(d.segments.length,0);assert.equal(d.ece,false);assert.equal(d.readings.ph,null)
 }
})
test('historical percentage requires matched readings and a positive baseline',()=>{
 const p={ec:3,distance:0,moisture:22,temperature:31}
 const survey={id:'new',fieldId:'a',created:'2026-02-01',mode:'live',details:{field:'a'},points:[p]}
 const old={...survey,id:'old',created:'2026-01-01',points:[{...p,ec:2}]}
 assert.equal(analysisData(survey,[old],false).change,50)
 assert.equal(analysisData(survey,[{...old,points:[{...p,ec:0}]}],false).change,null)
})

