import test from 'node:test'
import assert from 'node:assert/strict'
import {demoTimeline,soilIntelligence,estimateEC,matchLocations} from '../src/soil-intelligence.js'
import {projectSamples,recoveryConfig} from '../src/recovery-model.js'
test('timeline uses matched cohorts and distinct environmental cycles',()=>{
 const history=demoTimeline(), latest=history.at(-1)
 const engine=soilIntelligence(latest,history)
 assert.equal(engine.series.ec.rows.length,6)
 assert.equal(engine.series.ec.moving.filter(Number.isFinite).length,4)
 assert.ok(engine.series.ec.fit.slope>0)
 assert.equal(soilIntelligence(history[1],history).series.ec.rows.length,2)
 assert.equal(soilIntelligence({...latest,modelVersion:'other'},history).series.ec.rows.length,0)
 assert.equal(soilIntelligence(latest,[{...history[0],cycle:latest.cycle}]).series.ec.rows.length,0)
 assert.equal(matchLocations([{x:0,y:0},{x:.01,y:0}],[{x:0,y:0}]).length,1)
 assert.equal(estimateEC({x:0,y:0},engine),null)
 const point=engine.locations[0]
 assert.equal(estimateEC(point,engine).nearest,0)
})
test('targeted recovery aggregates absolute ECe before computing reduction',()=>{
 const samples=[{id:'a',ec:.4},{id:'b',ec:4}]
 const r=projectSamples({ece:true,samples},['leach'],recoveryConfig.assumptions,1,['b'])
 assert.ok(Math.abs(r.ec-(.4+3.36)/2)<1e-12)
 assert.ok(Math.abs(r.reduction-100*(2.2-r.ec)/2.2)<1e-12)
})

