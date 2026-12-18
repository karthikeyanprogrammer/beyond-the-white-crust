import test from 'node:test'
import assert from 'node:assert/strict'
import { surveyStats, surveyGradients, previousSurveyChange } from '../src/survey-model.js'
const point=(distance,ec,extra={})=>({distance,ec,source:'live',method:'bulk',group:'survey',depth:10,moisture:25,temperature:24,...extra})
test('summarises sampled points without manufacturing spread for an empty profile',()=>{
  assert.equal(surveyStats([],'ec'),null)
  assert.deepEqual(surveyStats([point(0,1),point(10,3),point(20,2)],'ec'),{n:3,min:1,max:3,mean:2,median:2,range:2,sd:1})
  assert.equal(surveyStats([point(0,1)],'ec').sd,null)
})
test('gradients use adjacent, ordered, comparable points, never unmatched segments',()=>{
  const a=point(0,1), b=point(10,2), c=point(20,4,{moisture:40})
  assert.deepEqual(surveyGradients([c,b,a]),[{start:a,end:b,slope:0.1}])
})
test('prior change only matches the same field, source and sampling positions',()=>{
  const details={field:'A',landmark:'Gate',direction:'North',depth:10}
  const old={id:'old',mode:'live',created:'2026-12-08',details,points:[point(0,1),point(10,3,{temp:24,moisture:35})]}
  const other={...old,id:'other',details:{...details,landmark:'Wall'}}
  const current={id:'new',mode:'live',created:'2026-12-09',details,points:[point(0,2),point(10,3)]}
  assert.equal(previousSurveyChange(current,[other]),null)
  assert.equal(previousSurveyChange(current,[other,old]).matched.length,1)
  assert.equal(previousSurveyChange(current,[other,old]).meanDelta,1)
})