import test from 'node:test'
import assert from 'node:assert/strict'
import { parseFrame } from '../src/sensor-protocol.js'
import { pointFromCapture, fieldFinding, saltCycles } from '../src/survey-model.js'
const sample = (ec, moisture=27) => ({ec,moisture,temperature:25})
const point = (r,d=0,simulated=false) => pointFromCapture({distance:d, label:'A', notes:'', depth:10,id:'ABC',
  result:{readings:r,count:5,samples:Array(5).fill(r),spread:{ec:0.02},provenance:{simulated,ecMethod:'bulk-soil-probe'}}})
test('probe frames accept the three actual readings; legacy extra fields are discarded',()=>{
  const id='0123456789abcdef'
  const frame={ id,v:1,type:'reading',seq:1,simulated:false,...sample(1) }
  assert.deepEqual(parseFrame(JSON.stringify(frame),id).readings,sample(1))
  assert.deepEqual(parseFrame(JSON.stringify({...frame,ph:8}),id).readings,sample(1))
  assert.equal(parseFrame(JSON.stringify({...frame,ec:null}),id).type,'invalid')
})
test('comparison flags only a distinguishable lead in similar conditions',()=>{
  assert.equal(fieldFinding([point(sample(1),0),point(sample(1.4),10)]).point.distance,10)
  assert.equal(fieldFinding([point(sample(1),0),point(sample(1.01),10)]).kind,'close')
  assert.equal(fieldFinding([point(sample(1),0),point(sample(1.4,38),10)]).kind,'conditions')
  assert.equal(fieldFinding([point(sample(1),0),point(sample(1.4),10,true)]).kind,'conditions')
  assert.equal(fieldFinding([point(sample(1),0)]).kind,'single')
})
test('the toy drainage mass balance stays separate from field readings',()=>{
  assert.deepEqual(saltCycles(3).at(-1),{cycle:3,poor:6,better:3})
})