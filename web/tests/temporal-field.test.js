import test from 'node:test'
import assert from 'node:assert/strict'
import { spatialGrid } from '../src/lab/spatial-model.js'
import { dailyDefaults,dailyParameters,dailyValue,initialAt,locationSeries,temporalDomain } from '../src/lab/temporal-field.js'
import { trajectory } from '../src/lab/accumulation-model.js'

const field={width:10,height:10,method:'idw',power:2,
  boundary:[{x:0,y:0},{x:10,y:0},{x:10,y:5},{x:5,y:5},{x:5,y:10},{x:0,y:10}],
  points:[{x:1,y:1,tds:100},{x:8,y:2,tds:300},{x:3,y:8,tds:800}]}
const grid=spatialGrid(field,10,10)
const point={x:2,y:2,tds:200}
const near=(a,b)=>assert.ok(Math.abs(a-b)<=1e-9*Math.max(1,Math.abs(b)))

test('day zero reuses the spatial interpolation and respects irregular field boundaries',()=>{
  const source=JSON.stringify(field)
  for(const cell of grid.supported) {
    const p=dailyParameters(field,dailyDefaults,cell)
    assert.equal(dailyValue(p,0),cell.tds)
    assert.equal(initialAt(field,grid,cell),cell.tds)
  }
  assert.equal(initialAt(field,grid,{x:8,y:8}),null)
  assert.equal(JSON.stringify(field),source)
})

test('arbitrary daily scrubs and graph values match the recurrence without intermediate steps',()=>{
  for(const removal of [0,1e-12,.015,.6,1]) for(const input of [0,5]) {
    const config={...dailyDefaults,days:365,input,removal}
    const params=dailyParameters(field,config,point)
    const iterative=trajectory({...params,cycles:365})
    const series=locationSeries(field,config,point)
    for(const day of [365,7,0,27,180,1]) {
      near(series[day],iterative[day].mass)
      near(dailyValue(params,day,'accumulated'),series[day]-point.tds)
      assert.ok(series[day]>=0)
    }
  }
})

test('regional scenarios vary only in configured subsets and preserve missing equilibria',()=>{
  const config={...dailyDefaults,regional:true,zones:{0:{input:4,removal:0},1:{input:2,removal:.2}}}
  const p=dailyParameters(field,config,point)
  assert.equal(dailyValue(p,10),240)
  assert.equal(dailyValue(p,3,'equilibrium'),null)
  assert.equal(dailyValue(p,3,'distance'),null)
  const other=dailyParameters(field,config,{...point,x:8})
  near(dailyValue(other,1),161.6)
  near(dailyValue(other,3,'equilibrium'),8)
  near(dailyValue({...other,initial:8},95),8)
})

test('fixed domains contain both ends of a scenario and keep signed changes centred',()=>{
  for(const mode of ['concentration','daily','accumulated','equilibrium','distance']) {
    const d=temporalDomain(field,grid,dailyDefaults,mode)
    for(const point of grid.supported) for(const day of [0,1,45,90]) {
      const value=dailyValue(dailyParameters(field,dailyDefaults,point),day,mode)
      assert.ok(value>=d.min-1e-9 && value<=d.max+1e-9)
    }
    if(mode==='daily'||mode==='accumulated') assert.equal(d.min,-d.max)
  }
})
