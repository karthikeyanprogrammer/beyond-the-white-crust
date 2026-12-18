import test from 'node:test'
import assert from 'node:assert/strict'
import { mergeMeasurements } from '../src/lab/measurement-transfer.js'
const sample = {id:'s',name:'Demo sample',tds:42,quantity:'tds',unit:'ppm'}
const field = {id:'f',width:10,height:5,demo:true,method:'idw',quantity:'tds',unit:'ppm',points:[{...sample,x:2,y:1}]}
const pack = {format:'beyond-the-white-crust.measurements',version:1,samples:[sample],fields:[field]}
test('measurement transfer retains existing records and adds complete surveys',()=>{
  const existing={...sample,tds:10}
  const data=mergeMeasurements(pack,{samples:[existing],fields:[]})
  assert.deepEqual(data,{samples:[existing],fields:[field]})
  assert.deepEqual(mergeMeasurements(pack,data),data)
})
test('invalid versions and out-of-bounds samples are rejected before merge',()=>{
  const db={samples:[sample],fields:[]}
  assert.throws(()=>mergeMeasurements({...pack,version:0},db))
  assert.throws(()=>mergeMeasurements({...pack,fields:[{...field,points:[{...field.points[0],x:11}]}]},db))
  assert.deepEqual(db,{samples:[sample],fields:[]})
})
