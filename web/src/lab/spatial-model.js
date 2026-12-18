import { withinField } from './field-geometry.js'
import { triangleWeights } from './spatial-interpolation.js'
export const demoPoints = [[2,2,180],[16,3,340],[9,8,460],[4,13,260],[17,12,780]]

export function makeField(demo) {
  const now = new Date().toISOString()
  return { id:crypto.randomUUID(), name:demo?'Exhibition field':'Untitled field', width:20, height:15,
    method:'idw', power:2, quantity:'tds', unit:'ppm', demo, createdAt:now, updatedAt:now,
    points:demo?demoPoints.map(([x,y,tds],i)=>({id:crypto.randomUUID(),label:'ABCDE'[i],x,y,tds,quantity:'tds',unit:'ppm',source:'synthetic'})):[] }
}

export function samplingSites(points) {
  const sites = new Map()
  for (const point of points) {
    if (!Number.isFinite(point.tds) || point.tds < 0) continue
    const key = point.x+','+point.y
    if (!sites.has(key)) sites.set(key, {...point, observations:[], tds:0})
    const site = sites.get(key)
    site.observations.push(point)
    site.tds += (point.tds-site.tds)/site.observations.length
  }
  return [...sites.values()]
}

export function estimateAt(sites,x,y,method='idw',power=2,sigma=5) {
  if (!sites.length) return null
  const distances = sites.map(site=>Math.hypot(x-site.x,y-site.y))
  const nearest = Math.min(...distances)
  const exact = method==='gaussian'?-1:distances.indexOf(0)
  const barycentric=method==='triangular'&&exact<0?triangleWeights(sites,x,y):null
  if(method==='triangular'&&exact<0&&!barycentric)return null
  const scale=Math.max(.01,Number.isFinite(sigma)?sigma:5)
  // Scaling by the shortest distance keeps normalized IDW stable at close points.
  const weights = distances.map((d,i)=>exact>=0?Number(i===exact):
    method==='mean'?1:method==='nearest'?Number(i===distances.indexOf(nearest)):
    method==='gaussian'?Math.exp(-((d-nearest)*(d+nearest))/(2*scale**2)):
    method==='triangular'?(barycentric.get(sites[i])??0):(nearest/d)**power)
  const total=weights.reduce((a,b)=>a+b,0)
  const terms=sites.map((site,i)=>({site,distance:distances[i],alpha:weights[i]/total,
    raw:method==='gaussian'?Math.exp(-(distances[i]**2)/(2*scale**2)):distances[i]>0?distances[i]**(-power):null,contribution:weights[i]/total*site.tds}))
  return { tds:terms.reduce((sum,term)=>sum+term.contribution,0),terms,exact:exact>=0,nearest }
}

export function spatialGrid(field, columns=44, rows=33) {
  const sites=samplingSites(field.points)
  if (!sites.length) return null
  const mean=sites.reduce((sum,site)=>sum+site.tds,0)/sites.length
  const at=(x,y)=>{
    const result=estimateAt(sites,x,y,field.method,field.power,field.sigma)
    return field.method==='mean'?{...result,tds:mean}:result
  }
  const dx=field.width/columns, dy=field.height/rows
  const vertices=Array.from({length:rows+1},(_,j)=>Array.from({length:columns+1},(_,i)=>{
    const x=i*dx,y=j*dy
    return {x,y,tds:at(x,y)?.tds??null}
  }))
  const cells=Array.from({length:columns*rows},(_,n)=>{
    const i=n%columns,j=Math.floor(n/columns),x=(i+.5)*dx,y=(j+.5)*dy
    const inside=withinField(field,x,y)
    const result=inside?at(x,y):null
    return {x,y,inside,tds:result?.tds??null,coverage:result?.nearest??Math.min(...sites.map(p=>Math.hypot(p.x-x,p.y-y))),i,j,
      corners:[vertices[j][i],vertices[j][i+1],vertices[j+1][i+1],vertices[j+1][i]]}
  })
  const supported=cells.filter(c=>Number.isFinite(c.tds))
  const raw=field.points.filter(p=>Number.isFinite(p.tds)).map(p=>p.tds)
  return {vertices,cells,supported,insideCells:cells.filter(c=>c.inside),columns,rows,sites,dx,dy,min:Math.min(...raw),max:Math.max(...raw),
    measuredMean:raw.reduce((a,b)=>a+b,0)/raw.length, measuredCount:raw.length,
    fieldMean:supported.length?supported.reduce((sum,c)=>sum+c.tds,0)/supported.length:null}
}

function crossing(a,b,level) {
  const f=(level-a.tds)/(b.tds-a.tds)
  return {x:a.x+(b.x-a.x)*f,y:a.y+(b.y-a.y)*f}
}

export function contourSegments(grid,level,method) {
  if(method==='nearest') {
    const result=[]
    for(const cell of grid.cells) {
      const {i,j,tds,corners}=cell
      if(!cell.inside)continue
      if (i+1<grid.columns && (tds>=level)!==(grid.cells[j*grid.columns+i+1].tds>=level)) result.push([corners[1],corners[2]])
      if (j+1<grid.rows && (tds>=level)!==(grid.cells[(j+1)*grid.columns+i].tds>=level)) result.push([corners[2],corners[3]])
    }
    return result
  }
  return grid.cells.flatMap(cell=>{
    if(!cell.inside)return []
    const corners=cell.corners
    if(corners.some(p=>p.tds===null))return []
    const hits=corners.flatMap((a,i)=>{
      const b=corners[(i+1)%4]
      return (a.tds>=level)===(b.tds>=level)?[]:[crossing(a,b,level)]
    })
    if(hits.length===2)return [hits]
    if(hits.length!==4)return []
    return (cell.tds>=level)===(corners[0].tds>=level)?[[hits[0],hits[1]],[hits[2],hits[3]]]:[[hits[0],hits[3]],[hits[1],hits[2]]]
  })
}

export function readFields() {
  try {
    const data=JSON.parse(localStorage.getItem('bwc.spatial.tds-fields'))
    if(data?.version===1&&Array.isArray(data.fields)) return data.fields.filter(field=>field.quantity==="tds"&&field.unit==="ppm"&&Array.isArray(field.points)).map(field=>({...field,points:field.points.filter(point=>point.quantity==="tds"&&point.unit==="ppm")}))
  } catch { /* A blocked store still permits in-memory work. */ }
  return []
}

export function writeFields(fields) {
  localStorage.setItem('bwc.spatial.tds-fields',JSON.stringify({version:1,fields}))
}

export function getSpatialDataset(id) {
  const field=readFields().find(item=>item.id===id)
  return field?{field,grid:spatialGrid(field),provenance:[...new Set(field.points.filter(p=>p.tds!==null).map(p=>p.source))]}:null
}

export function nearestRegions(field,sites){
 return sites.map(site=>{
  let shape=[{x:0,y:0},{x:field.width,y:0},{x:field.width,y:field.height},{x:0,y:field.height}]
  for(const rival of sites){
   if(rival===site)continue
   const dx=rival.x-site.x,dy=rival.y-site.y
   const x0=(site.x+rival.x)/2,y0=(site.y+rival.y)/2
   const side=p=>dx*(p.x-x0)+dy*(p.y-y0)
   shape=shape.flatMap((a,i)=>{
    const b=shape[(i+1)%shape.length],fa=side(a),fb=side(b)
    const keep=fa<=0?[a]:[]
    if((fa<=0)===(fb<=0))return keep
    const t=fa/(fa-fb)
    return [...keep,{x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t}]
   })
  }
  return {site,shape}
 })
}

let activeFieldId
export function selectFieldDataset(field) {
 activeFieldId=field.id
 try{localStorage.setItem('bwc.spatial.active-'+field.demo,field.id)}catch{}
}
export function selectedFieldDataset(demo) {
 let stored
 try{stored=localStorage.getItem('bwc.spatial.active-'+demo)}catch{}
 const fields=readFields().filter(f=>f.demo===demo&&f.points.length>=3)
 return fields.find(f=>f.id===activeFieldId)||fields.find(f=>f.id===stored)
}
