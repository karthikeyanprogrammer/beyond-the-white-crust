import test from 'node:test'
import assert from 'node:assert/strict'
import {virtualReadings,createVirtualTest,virtualTransect} from '../src/virtual-field-model.js'
import {analysisData} from '../src/analysis-data.js'
test('virtual samples are deterministic, bounded and retain full coordinates',()=>{
 assert.deepEqual(virtualReadings({x:0,y:0}),{ec:1.2,moisture:30,ph:6.8,temperature:27})
 assert.deepEqual(virtualReadings({x:1,y:0}),{ec:6,moisture:18,ph:7.6,temperature:33})
 assert.throws(()=>virtualReadings({x:-.1,y:0}))
 let id=0
 const testRecord=createVirtualTest({id:'field',name:'Field'},[{x:.123456,y:.4},{x:.9,y:.7}],()=>String(++id))
 assert.equal(testRecord.points[0].x,.123456)
 assert.equal(testRecord.points[1].label,'B')
 assert.equal(testRecord.aggregate.ec,(testRecord.points[0].ec+testRecord.points[1].ec)/2)
 assert.equal(testRecord.source,'virtual')
})
test('only collinear virtual points acquire distances and interpolation',()=>{
 const straight=[{x:0,y:0},{x:.5,y:.5},{x:1,y:1}]
 const bent=[...straight.slice(0,2),{x:.9,y:.1}]
 assert.equal(virtualTransect(bent),null)
 assert.ok(virtualTransect(straight)[1].distance>50)
 let id=0
 for (const [points,expected] of [[straight,2],[bent,0],[bent.slice(0,1),0]]) {
   const d=analysisData(createVirtualTest({id:'f',name:'Field'},points,()=>String(++id)),[],false)
   assert.equal(d.ece,true)
   assert.equal(d.segments.length,expected)
 }
})

