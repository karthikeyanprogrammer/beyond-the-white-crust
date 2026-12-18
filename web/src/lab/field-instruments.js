import { withinField } from './field-geometry.js'
import { estimateAt } from './spatial-model.js'

export function fieldEstimator(field, grid) {
  return (x,y) => withinField(field,x,y)
    ? estimateAt(grid.sites,x,y,field.method,field.power,field.sigma)?.tds ?? null
    : null
}

// Survey boundaries are orthogonal. Split the regular grid at each boundary
// coordinate so every integration tile is entirely within or outside the field.
export function integrationTiles(field, grid, estimate = fieldEstimator(field,grid)) {
  const cuts = (axis,count,step) => [...new Set([
    ...Array.from({length:count+1},(_,i)=>i*step), ...(field.boundary??[]).map(p=>p[axis])
  ])].sort((a,b)=>a-b)
  const xs=cuts('x',grid.columns,grid.dx), ys=cuts('y',grid.rows,grid.dy)
  const tiles=[]
  for(let j=1;j<ys.length;j++) for(let i=1;i<xs.length;i++) {
    const x0=xs[i-1],x1=xs[i],y0=ys[j-1],y1=ys[j],x=(x0+x1)/2,y=(y0+y1)/2
    const area=(x1-x0)*(y1-y0)
    if(area<=1e-12||!withinField(field,x,y))continue
    const tds=estimate(x,y)
    tiles.push({x,y,x0,x1,y0,y1,tds,area})
  }
  return tiles
}

export function thresholdArea(tiles, level) {
  let above=0,total=0,supported=0,count=0
  for(const {area,tds} of tiles) {
    total+=area
    if(!Number.isFinite(tds))continue
    supported+=area
    if(tds>level){above+=area;count++}
  }
  return {above,total,supported,count,percentage:total?100*above/total:0}
}

export function weightedStats(tiles, selection) {
  let area=0,sum=0
  const values=[]
  for(const t of tiles) {
    if(!Number.isFinite(t.tds))continue
    const weight=selection?Math.max(0,Math.min(selection.x1,t.x1)-Math.max(selection.x0,t.x0))*
      Math.max(0,Math.min(selection.y1,t.y1)-Math.max(selection.y0,t.y0)):t.area
    if(!weight)continue
    area+=weight;sum+=weight*t.tds;values.push({v:t.tds,weight})
  }
  if(!area)return null
  const mean=sum/area
  const variance=values.reduce((s,t)=>s+t.weight*(t.v-mean)**2,0)/area
  values.sort((a,b)=>a.v-b.v)
  let cumulative=0
  const median=values.find(t=>(cumulative+=t.weight)>=area/2).v
  return {area,mean,variance,sd:Math.sqrt(variance),median,min:values[0].v,max:values.at(-1).v}
}

export function histogram(tiles, min, max, count=9) {
  const width=(max-min)/count
  const bins=Array.from({length:width>0?count:1},(_,i)=>({min:min+i*width,max:i===count-1?max:min+(i+1)*width,area:0}))
  const index=value=>width>0?Math.max(0,Math.min(count-1,Math.floor((value-min)/width))):0
  for(const t of tiles) if(Number.isFinite(t.tds))bins[index(t.tds)].area+=t.area
  return {bins,index}
}

export function finiteGradient(estimate,x,y,hx,hy=hx) {
  const middle=estimate(x,y)
  if(!Number.isFinite(middle)||hx<=0||hy<=0)return null
  const diff=(a,b,h)=>Number.isFinite(a)&&Number.isFinite(b)?(b-a)/(2*h):
    Number.isFinite(b)?(b-middle)/h:Number.isFinite(a)?(middle-a)/h:null
  const dx=diff(estimate(x-hx,y),estimate(x+hx,y),hx)
  const dy=diff(estimate(x,y-hy),estimate(x,y+hy),hy)
  return dx===null||dy===null?null:{dx,dy,magnitude:Math.hypot(dx,dy)}
}

export function sampleTransect(estimate,a,b,steps=100) {
  const length=Math.hypot(b.x-a.x,b.y-a.y)
  const points=Array.from({length:steps+1},(_,i)=>{
    const u=i/steps,x=a.x+(b.x-a.x)*u,y=a.y+(b.y-a.y)*u
    return {x,y,distance:length*u,tds:estimate(x,y)}
  })
  let sum=0,validDistance=0
  for(let i=1;i<points.length;i++) {
    const a=points[i-1].tds,b=points[i].tds
    if(Number.isFinite(a)&&Number.isFinite(b)){sum+=(a+b)*length/steps/2;validDistance+=length/steps}
  }
  const a0=points[0].tds,b0=points.at(-1).tds
  return {points,length,validDistance,mean:validDistance?sum/validDistance:null,
    slope:length&&Number.isFinite(a0)&&Number.isFinite(b0)?(b0-a0)/length:null}
}

export function concentrationPercentile(tiles, fraction) {
  const supported=tiles.filter(t=>Number.isFinite(t.tds)).sort((a,b)=>a.tds-b.tds)
  const total=supported.reduce((sum,t)=>sum+t.area,0)
  let area=0
  return supported.find(t=>(area+=t.area)>=total*fraction)?.tds??null
}

export function thresholdPatches(tiles, level) {
  const edges=new Map(), adjacent=new Map()
  const valid=tiles.filter(t=>t.tds>level&&Number.isFinite(t.tds))
  for(const t of valid){
    adjacent.set(t,[])
    const sides=[['x',t.x0,t.y0,t.y1],['x',t.x1,t.y0,t.y1],['y',t.y0,t.x0,t.x1],['y',t.y1,t.x0,t.x1]]
    for(const side of sides){
      const key=side.join(','), other=edges.get(key)
      if(other){adjacent.get(t).push(other);adjacent.get(other).push(t)}
      else edges.set(key,t)
    }
  }
  const visited=new Set(), patches=[]
  for(const first of valid){
    if(visited.has(first))continue
    const group=[first];visited.add(first)
    let area=0
    for(const t of group){
      area+=t.area
      for(const next of adjacent.get(t))if(!visited.has(next)){visited.add(next);group.push(next)}
    }
    patches.push({area,tiles:group})
  }
  return patches.sort((a,b)=>b.area-a.area)
}
