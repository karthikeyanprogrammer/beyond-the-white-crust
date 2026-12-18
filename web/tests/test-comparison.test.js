import test from 'node:test'
import assert from 'node:assert/strict'
import {compareSoilTests} from '../src/test-comparison-model.js'
import {demoTimeline} from '../src/soil-intelligence.js'

test('chronology, overlap and paired percentage stay separate from whole-test means',()=>{
 const history=demoTimeline(), a=history[0], b=history.at(-1)
 const result=compareSoilTests(b,a)
 assert.equal(result.earlier,a)
 assert.equal(result.pairs.length,3)
 assert.equal(result.status,'Partially comparable')
 assert.notEqual(result.all.ec.delta,result.matched.ec.delta)
 assert.ok(result.matched.ec.percent>0)
 assert.equal(result.matched.ph.percent,null)
})

test('incompatible records and zero salinity baseline cannot establish a percentage',()=>{
 const [a,b]=demoTimeline()
 assert.equal(compareSoilTests(a,{...b,fieldId:'other'}).pairs.length,0)
 assert.equal(compareSoilTests({...a,cycle:undefined},b).status,'Insufficient comparison data')
 const zero={...a,points:a.points.map(p=>({...p,ec:0}))}
 assert.equal(compareSoilTests(zero,b).matched.ec.percent,null)
})

