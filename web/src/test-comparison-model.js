import {compatible,keys,matchLocations,mean} from './soil-intelligence.js'
import {sampledValue} from './analysis-data.js'

export function compareSoilTests(first,second) {
  const [earlier,later]=[first,second].sort((a,b)=>a.created.localeCompare(b.created)||((a.cycle??0)-(b.cycle??0)))
  const sameBasis=compatible(earlier,later)&&Number.isFinite(earlier.cycle)&&Number.isFinite(later.cycle)&&earlier.cycle<=later.cycle
  const pairs=sameBasis?matchLocations(earlier.points,later.points).filter(({p,q})=>p.method===q.method):[]
  const all={}, matched={}
  for(const key of keys){
    const aggregate=t=>mean(t.points.map(p=>sampledValue(p,key)).filter(Number.isFinite))
    const a=aggregate(earlier),b=aggregate(later)
    all[key]={a,b,delta:a==null||b==null?null:b-a}
    const rows=pairs.flatMap(({p,q},i)=>{
      const a=sampledValue(p,key),b=sampledValue(q,key)
      return a==null||b==null?[]:[{i,a,b,delta:b-a}]
    })
    const m=mean(rows.map(r=>r.a)),n=mean(rows.map(r=>r.b))
    matched[key]={a:m,b:n,delta:m==null||n==null?null:n-m,rows,
      percent:key==='ec'&&m>0?(n-m)/m*100:null}
  }
  const found=Object.values(matched).some(m=>m.rows.length)
  const status=found?(pairs.length===Math.max(earlier.points.length,later.points.length)?'Matching locations available':'Partially comparable'):
    sameBasis&&earlier.points.some(p=>Number.isFinite(p.x)&&Number.isFinite(p.y))&&later.points.some(p=>Number.isFinite(p.x)&&Number.isFinite(p.y))
      ?'Different sampling locations':'Insufficient comparison data'
  return {earlier,later,pairs,all,matched,status}
}

