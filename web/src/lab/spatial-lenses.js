import { fieldEstimator, finiteGradient, integrationTiles, thresholdArea } from './field-instruments.js'
import {estimateAt} from './spatial-model.js'
import {shade,number} from './spatial-graphics.js'
import {fieldFindings} from './spatial-findings.js'
const tileCache = new WeakMap()
const science=(function lensSource(){
const lenses={
 distribution:['TDS distribution','Estimate the entire field from a limited set of measurements.'],
 point:['Point estimation','Inspect how nearby readings contribute to an unmeasured location.'],
 hotspots:['Hotspots','Find connected regions in the upper tenth of modelled TDS.'],
 threshold:['Threshold area','Find how much of the field exceeds a selected TDS value.'],
 gradient:['Spatial gradient','See where and in which direction estimated TDS increases fastest.'],
 profile:['Spatial profile','Choose two points to see how estimated TDS varies along a path.'],
 coverage:['Sampling coverage','Find locations far from the nearest recorded sample.'],
 optimal:['Next sample','Preview filling the largest geometric gap in the sampling grid.'],
 sensitivity:['Model sensitivity','Explore how a hypothetical change to one reading affects the IDW field.'],
 compare:['Model comparison','Compare estimates at the same physical location.'],
}
const methodNames={idw:'Inverse distance weighting',mean:'Global mean',nearest:'Nearest neighbour',gaussian:'Gaussian weighting',triangular:'Triangulated linear'}
const estimate=(field,grid,x,y,method=field.method)=>estimateAt(grid.sites,x,y,method,field.power,field.sigma)
const pack=(i,j)=>i+','+j
function hull(sites){
 const sorted=[...sites].sort((a,b)=>a.x-b.x||a.y-b.y)
 const side=(a,b,c)=>(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x)
 const half=items=>items.reduce((out,p)=>{while(out.length>1&&side(out.at(-2),out.at(-1),p)<=0)out.pop();out.push(p);return out},[])
 return [...half(sorted).slice(0,-1),...half(sorted.reverse()).slice(0,-1)]
}
const inside=(polygon,p)=>polygon.length>=3&&polygon.every((a,i)=>{
 const b=polygon[(i+1)%polygon.length]
 return (b.x-a.x)*(p.y-a.y)-(b.y-a.y)*(p.x-a.x)>=-1e-8
})
function derivatives(field,g,p){
 if(field.method==='nearest')return null
 return finiteGradient(fieldEstimator(field,g),p.x,p.y,g.dx/2,g.dy/2)
}

function analyze(state){
 const {field,grid:g}=state
 if(!g)return null
 const lens=state.lens
 const supported=g.supported??g.cells
 const fieldCells=g.insideCells??g.cells
 const scaleMax=Math.max(1,...fieldCells.map(c=>c.coverage))
 const cells=new Map()
 const data={cells,supported,scaleMax}
 if(lens==='hotspots'){
  const high=fieldFindings(g)
  data.regions=high.highRegions??[]
  data.regions.forEach((r,i)=>r.cells.forEach(c=>cells.set(pack(c.i,c.j),i)))
 }
 if(lens==='threshold'){
  data.threshold=state.threshold??Math.round((g.min+g.max)/2)
  if(!tileCache.has(g))tileCache.set(g,integrationTiles(field,g))
  const result=thresholdArea(tileCache.get(g),data.threshold)
  Object.assign(data,{count:result.count,area:result.above,percentage:result.percentage})
 }
 if(lens==='coverage'||lens==='optimal'){
  data.hull=hull(g.sites)
  data.candidate=fieldCells.reduce((a,b)=>a.coverage>=b.coverage?a:b)
  const withCandidate=p=>Math.min(p.coverage,Math.hypot(p.x-data.candidate.x,p.y-data.candidate.y))
  if(state.previewCoverage){
   fieldCells.forEach(c=>cells.set(pack(c.i,c.j),withCandidate(c)))
   data.after=Math.max(...cells.values())
  }
 }
 if(lens==='gradient'){
  data.arrows=fieldCells.filter(c=>c.i%5===2&&c.j%5===2).map(c=>({...c,...derivatives(field,g,c)})).filter(c=>c.magnitude>0)
  data.top=data.arrows.reduce((a,b)=>!a||a.magnitude<b.magnitude?b:a,null)
 }
 if(lens==='sensitivity'){
  data.site=g.sites.find(p=>p.id===state.sensitivityId)??g.sites[0]
  data.delta=state.sensitivityDelta??0
  supported.forEach(c=>{
   const alpha=estimate(field,g,c.x,c.y,'idw').terms.find(t=>t.site===data.site)?.alpha??0
   cells.set(pack(c.i,c.j),alpha)
  })
 }
 if(lens==='compare'&&state.showDifference){
  data.other=state.compareMethod&&state.compareMethod!==field.method?state.compareMethod:field.method==='idw'?'nearest':'idw'
  let maximum=0
  supported.forEach(c=>{
   const b=estimate(field,g,c.x,c.y,data.other)
   if(b){const difference=Math.abs(c.tds-b.tds);cells.set(pack(c.i,c.j),difference);maximum=Math.max(maximum,difference)}
  })
  data.maximum=maximum
 }
 return data
}
function paintCell(c,state,data){
 if(!data)return undefined
 const value=data.cells.get(pack(c.i,c.j))
 const {grid:g,lens}=state
 if(lens==='coverage'||lens==='optimal'){
  const t=(value??c.coverage)/data.scaleMax
  return 'hsl('+Math.round(204+47*t)+' 45% '+Math.round(90-53*t)+'%)'
 }
 if(c.tds===null)return '#8e907c'
 if(lens==='hotspots')return value===undefined?'#8d9a88':shade(c.tds,g.min,g.max)
 if(lens==='threshold'&&c.tds<=data.threshold)return '#abb5a4'
 if(lens==='sensitivity')return value===undefined?'#899887':
  'hsl('+Math.round(data.delta<0?202:153)+' 51% '+Math.round(88-55*value*(data.delta===0?1:Math.min(1,Math.abs(data.delta)/300)))+'%)'
 if(lens==='compare'&&state.showDifference)return value===undefined?'#899887':'hsl(28 65% '+Math.round(91-58*value/Math.max(1,data.maximum))+'%)'
 return undefined
}

function regionAt(data,g,p){
 const i=Math.min(g.columns-1,Math.floor(p.x/g.dx)),j=Math.min(g.rows-1,Math.floor(p.y/g.dy))
 return data?.regions?.[data.cells.get(pack(i,j))]
}

function insight(state,data,p){
 const {field,grid:g,lens}=state
 if(!g||!data||!p)return ''
 const model=estimate(field,g,p.x,p.y)
 if(lens==='hotspots'){
  const r=regionAt(data,g,p)
  return r?`Elevated region · ${number(r.average,0)} ppm mean · ${number(r.min,0)}–${number(r.max,0)} ppm · ${number(r.area,1)} m² · ${number(100*r.area/((field.area??field.width*field.height)),1)}% of field`:'Outside the elevated regions.'
 }
 if(lens==='coverage'||lens==='optimal'){
  const nearest=g.sites.reduce((a,b)=>Math.hypot(p.x-a.x,p.y-a.y)<=Math.hypot(p.x-b.x,p.y-b.y)?a:b)
  return `${number(Math.hypot(p.x-nearest.x,p.y-nearest.y),1)} m to ${nearest.label} · ${data.hull.length<3?'Convex hull unavailable':inside(data.hull,p)?'Inside sampled hull':'Outside sampled hull'}`
 }
 if(lens==='gradient'){
   if(field.method==='nearest')return 'TDS jumps at nearest-neighbour boundaries.'
   const value=derivatives(field,g,p)
   return value?`Estimated TDS changes at ${number(value.magnitude,1)} ppm/m here.`:field.method==='mean'?'The global mean is spatially uniform.':'The local gradient is unsupported here.'
 }
 if(lens==='sensitivity'){
  const alpha=estimate(field,g,p.x,p.y,'idw').terms.find(t=>t.site===data.site)?.alpha??0
  return `${data.site.label} supplies ${number(100*alpha,1)}% of the IDW estimate · ΔT = ${number(alpha,3)} × ${data.delta} = ${number(alpha*data.delta,1)} ppm`
 }
 if(lens==='compare'){
  return Object.entries(methodNames).map(([key,name])=>{
   const value=estimate(field,g,p.x,p.y,key)
   return name+' '+(value?number(value.tds,0)+' ppm':'outside support')
  }).join(' · ')
 }
 if(!model)return 'Outside the triangulated area.'
 return `${model.exact?'Sample location':'Estimated extract TDS'} · ${number(model.tds,0)} ppm`
}
return {lenses,methodNames,estimate,analyze,paintCell,insight,regionAt}
})();
export const {lenses,methodNames,estimate,analyze,paintCell,insight,regionAt}=science;
