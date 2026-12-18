import {virtualField,createVirtualTest,validLocation} from './virtual-field-model.js'
export const intelligenceConfig=Object.freeze({match:2.5,support:32,decay:.17,power:2,ec:2,moisture:24,minimumPersistence:3})
export const keys=['ec','moisture','ph','temperature']
export const mean=values=>values.length?values.reduce((a,b)=>a+b,0)/values.length:null
export const distance=(a,b)=>Math.hypot((a.x-b.x)*virtualField.width,(a.y-b.y)*virtualField.height)
const located=p=>p&&validLocation(p)
export function matchLocations(a,b) {
  const usedA=new Set(),usedB=new Set()
  return a.flatMap((p,i)=>located(p)?b.flatMap((q,j)=>located(q)&&distance(p,q)<=intelligenceConfig.match?[{p,q,i,j,d:distance(p,q)}]:[]):[])
    .sort((a,b)=>a.d-b.d).filter(({i,j})=>{
      if(usedA.has(i)||usedB.has(j))return false
      usedA.add(i);usedB.add(j);return true
    })
}
export const compatible=(a,b)=>Boolean(a&&b&&a.fieldId===b.fieldId&&a.source===b.source&&a.source==='virtual'&&
  a.modelVersion===b.modelVersion&&a.configurationId===b.configurationId&&a.scenario===b.scenario)
export function regression(rows) {
  if(new Set(rows.map(r=>r.cycle)).size<3)return null
  const x=mean(rows.map(r=>r.cycle)),y=mean(rows.map(r=>r.value))
  const xx=rows.reduce((s,r)=>s+(r.cycle-x)**2,0), yy=rows.reduce((s,r)=>s+(r.value-y)**2,0)
  const xy=rows.reduce((s,r)=>s+(r.cycle-x)*(r.value-y),0)
  return {slope:xy/xx,intercept:y-xy/xx*x,r2:yy?xy**2/(xx*yy):1}
}
export function soilIntelligence(active,history=[],followups=[]) {
  const tests=history.filter(t=>compatible(active,t)&&t.created<=active.created&&
    (!Number.isFinite(active.cycle)||!Number.isFinite(t.cycle)||t.cycle<=active.cycle))
    .filter(t=>t.id!==active.id).concat(active?[active]:[]).sort((a,b)=>a.created.localeCompare(b.created))
  const current=active?.points??[]
  const matches=tests.map(test=>({test,pairs:test===active?current.map(p=>({p,q:p,i:current.indexOf(p)})):matchLocations(current,test.points)}))
  const series=Object.fromEntries(keys.map(key=>{
    const prior=matches.filter(m=>m.test!==active&&Number.isFinite(m.test.cycle)&&Number.isFinite(active?.cycle)&&m.test.cycle<active.cycle)
    // Keep a fixed cohort and one observation per virtual cycle.
    const cohort=current.map((_,i)=>i).filter(i=>prior.filter(m=>m.pairs.some(({i:j,p,q})=>i===j&&Number.isFinite(p[key])&&Number.isFinite(q[key]))).length)
    const candidates=[...prior,{test:active,pairs:matches.find(m=>m.test===active)?.pairs??[]}]
    const rows=cohort.length?[...new Map(candidates.flatMap(({test,pairs})=>{
      const valid=pairs.filter(({i,p,q})=>cohort.includes(i)&&Number.isFinite(p[key])&&Number.isFinite(q[key]))
      return valid.length===cohort.length?[[test.cycle,{cycle:test.cycle,created:test.created,value:mean(valid.map(r=>r.q[key]))}]]:[]
    })).values()].sort((a,b)=>a.cycle-b.cycle):[]
    const latest=rows.at(-1), previous=rows.at(-2), delta=previous?latest.value-previous.value:null
    const weighted=rows.map(r=>({...r,weight:Math.exp(-intelligenceConfig.decay*(latest.cycle-r.cycle))}))
    return [key,{rows,delta,percent:key==='ec'&&previous?.value>0?delta/previous.value*100:null,
      rate:previous?delta/(latest.cycle-previous.cycle):null,average:mean(rows.map(r=>r.value)),
      weighted:weighted.length?weighted.reduce((s,r)=>s+r.value*r.weight,0)/weighted.reduce((s,r)=>s+r.weight,0):null,
      weights:weighted,min:rows.length?Math.min(...rows.map(r=>r.value)):null,max:rows.length?Math.max(...rows.map(r=>r.value)):null,
      moving:rows.map((r,i)=>i<2?null:mean(rows.slice(i-2,i+1).map(q=>q.value))),
      sd:rows.length?Math.sqrt(mean(rows.map(r=>(r.value-mean(rows.map(q=>q.value)))**2))):null,fit:regression(rows)}]
  }))
  const locations=[]
  for(const test of tests) for(const point of test.points.filter(located)){
    let group=locations.find(g=>distance(g,point)<=intelligenceConfig.match)
    if(!group){group={x:point.x,y:point.y,observations:[]};locations.push(group)}
    group.observations.push({...point,test})
  }
  const persistence=locations.filter(g=>new Set(g.observations.filter(p=>p.ec>=intelligenceConfig.ec).map(p=>p.test.cycle).filter(Number.isFinite)).size>=intelligenceConfig.minimumPersistence)
  const dryPersistence=locations.filter(g=>new Set(g.observations.filter(p=>p.moisture<intelligenceConfig.moisture).map(p=>p.test.cycle).filter(Number.isFinite)).size>=intelligenceConfig.minimumPersistence)
  const suggestions=[]
  function suggest(p,reason){if(p&&suggestions.length<5&&!suggestions.some(q=>distance(p,q)<9))suggestions.push({x:p.x,y:p.y,reason})}
  followups.filter(located).slice(0,2).forEach(p=>suggest(p,'Treatment follow-up'))
  persistence.forEach(g=>suggest(g,'Recurring salinity concern'))
  dryPersistence.forEach(g=>suggest(g,'Repeated low moisture'))
  current.filter(located).slice(0,2).forEach(p=>suggest(p,'Repeat previous sample'))
  const nearbyContrast=locations.flatMap((a,i)=>locations.slice(i+1).flatMap(b=>{
    const p=a.observations.at(-1),q=b.observations.at(-1)
    const gap=Math.abs(p.ec-q.ec), separation=distance(p,q)
    return p.test.cycle===q.test.cycle&&gap>=1&&separation>=9&&separation<=intelligenceConfig.support
      ?[{x:(p.x+q.x)/2,y:(p.y+q.y)/2,gap}]:[]
  })).sort((a,b)=>b.gap-a.gap)
  if(nearbyContrast.length)suggest(nearbyContrast[0],'Check nearby variation')
  if(locations.length) {
    const candidates=Array.from({length:36},(_,i)=>({x:(i%6+.5)/6,y:(Math.floor(i/6)+.5)/6}))
      .map(p=>({...p,gap:Math.min(...locations.map(q=>distance(p,q)))})).sort((a,b)=>b.gap-a.gap)
    candidates.forEach(p=>{if(p.gap>intelligenceConfig.match)suggest(p,'Previously unsampled')})
  }
  const coverageGrid=locations.length?Array.from({length:100},(_,i)=>({x:(i%10+.5)/10,y:(Math.floor(i/10)+.5)/10})).map(p=>({...p,covered:locations.some(q=>distance(p,q)<=intelligenceConfig.support/2)})):[]
  return {active,current,tests,matches,series,locations,persistence,dryPersistence,suggestions,coverageGrid}
}
export function estimateEC(point,engine) {
  const nearby=engine.locations.flatMap(g=>{
    const p=g.observations.at(-1),d=distance(point,p)
    return d<=intelligenceConfig.support&&Number.isFinite(p.ec)&&Number.isFinite(p.test.cycle)?[{p,d}]:[]
  })
  const exact=nearby.find(({d})=>d<1e-8)
  if(exact)return {value:exact.p.ec,nearest:0,weights:[]}
  if(nearby.length<3||!nearby.some((a,i)=>nearby.slice(i+1).some(b=>nearby.some(c=>
    Math.abs((b.p.x-a.p.x)*(c.p.y-a.p.y)-(b.p.y-a.p.y)*(c.p.x-a.p.x))>.008))))return null
  const weights=nearby.map(({p,d})=>({p,d,w:Math.exp(-intelligenceConfig.decay*(engine.active.cycle-p.test.cycle))/d**intelligenceConfig.power}))
  const sum=weights.reduce((s,r)=>s+r.w,0)
  return sum>0?{value:weights.reduce((s,r)=>s+r.w*r.p.ec,0)/sum,nearest:Math.min(...weights.map(r=>r.d)),weights}:null
}
export function demoTimeline(fieldId='exhibition') {
  return Array.from({length:6},(_,cycle)=>{
    let id=0
    return createVirtualTest({id:fieldId,name:'Exhibition field'},[{x:.28,y:.26},{x:.52,y:.62},{x:.76,y:.37},{x:.15+cycle*.08,y:.80}],()=>`preview-${cycle}-${id++}`,
      new Date(Date.UTC(2026,10,15+cycle)).toISOString(),{cycle,scenario:'dry'})
  })
}

