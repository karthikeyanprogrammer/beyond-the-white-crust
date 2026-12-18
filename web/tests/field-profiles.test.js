import test from 'node:test'
import assert from 'node:assert/strict'
import { withFieldProfiles, surveysForField, previousSurveyChange } from '../src/survey-model.js'
const visit=(id,name,landmark,mode='live')=>({id,mode,details:{field:name,landmark,direction:'North',depth:10},points:[{}]})
test('migration retains readings, selection and separate ambiguous fields',()=>{
  let n=0;const next=()=>String(++n)
  const surveys=[visit('1','East','Gate'),visit('2','east','Gate'),visit('3','East','Road'),visit('4','East','Gate','demo')]
  const migrated=withFieldProfiles({surveys,activeId:'2'},next)
  assert.equal(migrated.fields.length,3)
  assert.deepEqual(surveysForField(migrated,migrated.selectedFieldId).map(s=>s.id),['1','2'])
  assert.equal(migrated.surveys[0].points,surveys[0].points)
  assert.deepEqual(withFieldProfiles(migrated,next),migrated)
})
test('same names do not mix explicitly separate field records',()=>{
  const surveys=[{...visit('a','East','Gate'),fieldId:'farm-a',created:'2026-12-07'},{...visit('b','East','Gate'),fieldId:'farm-b',created:'2026-12-09'}]
  const state=withFieldProfiles({fields:[{id:'farm-a',name:'East'},{id:'farm-b',name:'East'}],surveys,selectedFieldId:'farm-b'},()=>{throw Error('already migrated')})
  assert.deepEqual(surveysForField(state,'farm-b').map(s=>s.id),['b'])
  assert.equal(previousSurveyChange(surveys[1],surveys),null)
})