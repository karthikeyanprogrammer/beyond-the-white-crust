import { zoneIndex } from './field-characterisation.js'
import { concentrationPercentile } from './field-instruments.js'
const configured=new WeakMap()
export function rememberManagementBounds(grid,bounds){configured.set(grid,[...bounds])}
export function managementZones(grid,tiles){
  const bounds=configured.get(grid)??[1/3,2/3].map(p=>concentrationPercentile(tiles,p))
  const source=tiles.filter(t=>Number.isFinite(t.tds))
  const span=Math.max(...source.map(t=>t.tds))-Math.min(...source.map(t=>t.tds))
  const resolved=span>.01&&bounds[0]<bounds[1]
  const classify=v=>resolved?zoneIndex(v,bounds):1
  const zones=Array.from({length:3},()=>({area:0,sum:0,min:Infinity,max:-Infinity}))
  for(const t of source){
    const z=zones[classify(t.tds)]
    z.area+=t.area;z.sum+=t.tds*t.area;z.min=Math.min(z.min,t.tds);z.max=Math.max(z.max,t.tds)
  }
  return {bounds,classify,resolved,zones:zones.map(z=>({...z,mean:z.area?z.sum/z.area:null})),
    area:tiles.reduce((s,t)=>s+t.area,0)}
}
export function surveyCandidates(grid,model,strategy){
  let pool=grid.supported
  if(strategy==='higher')pool=model.resolved?pool.filter(c=>model.classify(c.tds)===2):[]
  if(strategy==='boundaries')pool=model.resolved?pool.filter(c=>c.corners.some(p=>Number.isFinite(p.tds)&&model.classify(p.tds)!==model.classify(c.tds))):[]
  const selected=[]
  while(pool.length&&selected.length<3){
    const score=c=>Math.min(c.coverage,...selected.map(p=>Math.hypot(p.x-c.x,p.y-c.y)))
    const next=pool.reduce((a,b)=>score(a)>=score(b)?a:b)
    if(score(next)<=0)break
    selected.push(next)
    pool=pool.filter(c=>c!==next)
  }
  return selected
}


export const conditionFields = [
  ['salinity','Excess soluble salts confirmed'], ['water','Suitable leaching water confirmed'],
  ['drainage','Drainage assessed'], ['source','Irrigation source confirmed as a significant salt input'],
  ['evaporation','Surface evaporation contributes to accumulation'], ['crops','Crop selection is being evaluated']
]

export function managementActions(findings = {}, band = 'whole') {
  const actions=[]
  const add=(title,summary,why,requires,effect,accent)=>actions.push({title,summary,why,requires,effect,accent})
  if(findings.drainage==='restricted')add('Investigate and improve drainage','Provide a route for salt-containing water to leave the root zone.','Restricted drainage was recorded.','Assess a suitable outlet and drainage-water disposal.',1,'#177c71')
  if(findings.source==='yes')add('Improve irrigation water management','Reduce the salt entering from irrigation water.','The irrigation source was confirmed as a significant salt input.','Verify a suitable source or management change before use.',3,'#17667b')
  if(findings.salinity==='yes'&&findings.water==='yes'&&findings.drainage==='adequate')add('Consider salt leaching','Carry excess soluble salts below the root zone.','Excess salts, suitable water and adequate drainage were confirmed.','Verify a suitable drainage outlet and confirm the plan locally.',0,'#1675a3')
  if(findings.evaporation==='yes')add('Consider mulching','Cover exposed soil to reduce evaporation.','Surface evaporation was identified as a contributor.','Choose suitable cover for the site. Cover does not remove existing salts.',2,'#9b6036')
  if(findings.salinity==='yes'&&findings.crops==='yes')add('Consider salt-tolerant crops','Compare crop tolerance for confirmed saline conditions.','Salinity was confirmed and crop choice is being evaluated.','Use crop-specific guidance and standard soil salinity measurements.',null,'#356a4d')
  if(actions.length)return actions
  if(findings.salinity==='yes')add('Check leaching prerequisites','Verify suitable water and effective drainage before choosing leaching.','Excess salts were confirmed; suitability for leaching remains unverified.','Confirm both water quality and adequate drainage.',null,'#a06522')
  else if(band==='higher'&&findings.salinity!=='no')add('Confirm salinity through testing','Retest the higher estimates and obtain a standard soil salinity assessment.','This region ranks higher on the reconstructed extract-TDS map.','Confirm excessive salinity before treating.',null,'#a06522')
  else if(band==='whole')add('Retest representative locations','Repeat comparable samples before assigning different treatments.','The current map has little variation or unresolved bands.','Use the same extract procedure and document field conditions.',null,'#a06522')
  else add('Maintain and monitor','Continue monitoring without unnecessary salt amendments.','The current evidence does not establish a management issue in this band.','Repeat comparable measurements over time.',null,'#356a4d')
  return actions
}

export function matchedSurveyChanges(current, previous) {
  const boundary=f=>f.boundary??[{x:0,y:0},{x:f.width,y:0},{x:f.width,y:f.height},{x:0,y:f.height}]
  if(!previous||current.followUpOf!==previous.id||current.demo!==previous.demo||
    current.quantity!==previous.quantity||current.unit!==previous.unit||
    current.width!==previous.width||current.height!==previous.height||
    JSON.stringify(boundary(current))!==JSON.stringify(boundary(previous)))return []
  return current.points.flatMap(p=>{
    const old=previous.points.find(q=>q.source===p.source&&Math.hypot(p.x-q.x,p.y-q.y)<1e-6)
    return Number.isFinite(p.tds)&&Number.isFinite(old?.tds)?[{...p,before:old.tds,change:p.tds-old.tds}]:[]
  })
}
