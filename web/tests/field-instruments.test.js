import test from 'node:test'
import assert from 'node:assert/strict'
import { integrationTiles, thresholdArea, finiteGradient, sampleTransect, weightedStats, histogram, thresholdPatches, concentrationPercentile } from '../src/lab/field-instruments.js'
const field={width:4,height:4,boundary:[{x:0,y:0},{x:4,y:0},{x:4,y:1},{x:1,y:1},{x:1,y:4},{x:0,y:4}]}
const grid={columns:2,rows:2,dx:2,dy:2}
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-10,`${a} ≈ ${b}`)

test('threshold area splits irregular boundary tiles, excludes equality and is monotonic',()=>{
  const tiles=integrationTiles(field,grid,x=>x)
  assert.equal(thresholdArea(tiles,-1).above,7)
  assert.equal(thresholdArea(tiles,4).above,0)
  assert.equal(thresholdArea(tiles,2).above,2)
  const levels=[-1,0,.5,1,2,3,4].map(v=>thresholdArea(tiles,v).percentage)
  assert.deepEqual(levels,[...levels].sort((a,b)=>b-a))
  assert.equal(thresholdArea(integrationTiles(field,grid,()=>10),10).above,0)
})

test('derivatives handle a linear surface, one-sided boundaries and missing support',()=>{
  const estimate=(x,y)=>x<0||y<0?null:3*x+4*y
  assert.deepEqual(finiteGradient(estimate,0,0,1),{dx:3,dy:4,magnitude:5})
  assert.deepEqual(finiteGradient(()=>2,1,1,.5),{dx:0,dy:0,magnitude:0})
  assert.equal(finiteGradient((x,y)=>x===1&&y===1?5:null,1,1,1),null)
})

test('transects preserve unsupported intervals and avoid dividing by zero',()=>{
  const line=sampleTransect((x,y)=>x===1?null:3*x+4*y,{x:0,y:0},{x:3,y:4},12)
  assert.equal(line.length,5)
  assert.equal(line.points[4].tds,null)
  assert.equal(line.points.at(-1).tds,25)
  assert.equal(line.slope,5)
  assert.ok(line.validDistance<5)
  assert.equal(sampleTransect(()=>2,{x:0,y:0},{x:0,y:0}).slope,null)
})

test('distribution conserves area and weighted statistics clip selected regions',()=>{
  const tiles=integrationTiles(field,grid,x=>x<1?2:9)
  const original=JSON.stringify(tiles)
  const bins=histogram(tiles,2,9)
  assert.equal(bins.bins.reduce((sum,b)=>sum+b.area,0),7)
  assert.equal(bins.bins.at(-1).area,3)
  const all=weightedStats(tiles)
  near(all.mean,5)
  near(all.variance,12)
  near(all.sd,Math.sqrt(12))
  assert.equal(all.median,2)
  assert.deepEqual(histogram(integrationTiles(field,grid,()=>8),8,8).bins,[{min:8,max:8,area:7}])
  const a=weightedStats(tiles,{x0:.5,x1:2,y0:0,y1:2}),b=weightedStats(tiles,{x0:3,x1:4,y0:0,y1:1})
  near(a.area,2)
  near(a.mean,5.5)
  near(a.mean-b.mean,-3.5)
  assert.equal(weightedStats(tiles,{x0:2,x1:4,y0:2,y1:4}),null)
  assert.equal(JSON.stringify(tiles),original)
})

test('weighted percentiles and connected patches use physical tile area',()=>{
  const tiles=integrationTiles({width:4,height:1},{columns:4,rows:1,dx:1,dy:1},x=>x<1?10:x<2?2:12)
  assert.equal(concentrationPercentile(tiles,.5),10)
  assert.equal(concentrationPercentile(tiles,.75),12)
  assert.deepEqual(thresholdPatches(tiles,8).map(p=>p.area),[2,1])
  assert.deepEqual(thresholdPatches(tiles,12),[])
})
import { zoneAreas, patchGeometry, contributionCurve } from '../src/lab/field-characterisation.js'

test('zones conserve supported area and keep ties in the lower zone',()=>{
  const tiles=integrationTiles({width:3,height:1},{columns:3,rows:1,dx:1,dy:1},x=>x<1?2:x<2?5:10)
  assert.deepEqual(zoneAreas(tiles,[2,5]),[1,1,1])
  assert.deepEqual(zoneAreas(tiles,[5,5]),[2,0,1])
})

test('patch geometry uses exposed edges and the concentration index ranks by weighted area',()=>{
  const tiles=integrationTiles({width:3,height:1},{columns:3,rows:1,dx:1,dy:1},x=>x<1?1:4)
  const patch=patchGeometry(thresholdPatches(tiles,2)[0])
  assert.deepEqual(patch.centroid,{x:2,y:.5})
  assert.equal(patch.perimeter,6)
  assert.equal(patch.mean,4)
  near(patch.compactness,2*Math.PI/9)
  const result=contributionCurve(tiles)
  assert.equal(result.totalIndex,9)
  near(result.curve[0].index,4/9)
  near(result.curve.at(-1).area,1)
  near(result.curve.at(-1).index,1)
  assert.equal(contributionCurve(tiles.map(t=>({...t,tds:0}))).curve[0].index,null)
})
import { managementZones, rememberManagementBounds, surveyCandidates } from '../src/lab/management-model.js'

test('management keeps configured zones and collapses constant surfaces',()=>{
  const f={width:3,height:1},g={columns:3,rows:1,dx:1,dy:1}
  const tiles=integrationTiles(f,g,x=>x*100)
  rememberManagementBounds(g,[60,160])
  const report=managementZones(g,tiles)
  assert.deepEqual(report.zones.map(z=>z.area),[1,1,1])
  assert.equal(report.zones[2].mean,250)
  assert.equal(managementZones(g,integrationTiles(f,g,()=>100)).resolved,false)
})

test('follow-up ranking only uses supported cells and separates candidates',()=>{
  const points=[{x:1,y:1,coverage:9,tds:100},{x:1,y:2,coverage:8,tds:200},{x:8,y:1,coverage:6,tds:300}]
  assert.deepEqual(surveyCandidates({supported:points},{},'coverage'),[points[0],points[2],points[1]])
})
import { managementActions, matchedSurveyChanges } from '../src/lab/management-model.js'
test('management actions require independently recorded prerequisites',()=>{
  assert.equal(managementActions({},'higher')[0].title,'Reduce salinity if excess is confirmed')
  assert.equal(managementActions({},'lower')[0].title,'Maintain and monitor')
  assert.equal(managementActions({},'whole')[0].title,'Maintain and monitor')
  assert.equal(managementActions({cropRange:'yes'},'higher')[0].title,'Maintain healthy salinity')
  assert.equal(managementActions({cropRange:'yes',salinity:'yes'},'higher')[0].title,'Reduce salinity')
  assert.equal(managementActions({salinity:'yes',water:'yes'},'higher')[0].effect,null)
  assert.equal(managementActions({salinity:'yes',water:'yes',drainage:'adequate'},'higher')[0].effect,0)
  assert.deepEqual(managementActions({salinity:'yes',water:'yes',drainage:'restricted'},'higher').map(a=>a.effect),[1])
  assert.deepEqual(managementActions({source:'yes',evaporation:'yes'},'lower').map(a=>a.effect),[3,2])
})
test('historical comparisons only match linked geometry, units and same-source locations',()=>{
  const first={id:'original',width:3,height:4,demo:false,quantity:'tds',unit:'ppm',points:[{x:1,y:1,tds:120,source:'serial'}]}
  const second={...first,id:'next',followUpOf:'original',points:[{...first.points[0],tds:105},{x:2,y:1,tds:100,source:'serial'}]}
  assert.deepEqual(matchedSurveyChanges(second,first).map(p=>p.change),[-15])
  assert.deepEqual(matchedSurveyChanges({...second,width:4},first),[])
  assert.deepEqual(matchedSurveyChanges({...second,demo:true},first),[])
})