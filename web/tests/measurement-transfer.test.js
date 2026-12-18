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

import { openRawSensor } from '../src/lab/live-tds.js'

test('portal serial path requests a port and reads the raw Arduino protocol at 9600 baud', async t=>{
  const readings=[]
  let baud, closed=0, requested=0
  const readable=new ReadableStream({start(controller){
    for(const chunk of ['24','0\r\n1024\n','12,0.05\n'])controller.enqueue(new TextEncoder().encode(chunk))
    controller.close()
  }})
  const descriptor=Object.getOwnPropertyDescriptor(globalThis,'navigator')
  Object.defineProperty(globalThis,'navigator',{configurable:true,value:{serial:{
    async requestPort(){requested++;return {readable,async open(options){baud=options.baudRate},async close(){closed++}}}
  }}})
  t.after(()=>{if(descriptor)Object.defineProperty(globalThis,'navigator',descriptor);else delete globalThis.navigator})
  let finish
  const ended=new Promise(resolve=>{finish=resolve})
  await openRawSensor(9600, value=>readings.push(value), finish)
  assert.equal(await ended,undefined)
  assert.deepEqual(readings,[240,12])
  assert.equal(baud,9600)
  assert.equal(requested,1)
  assert.equal(closed,1)
})