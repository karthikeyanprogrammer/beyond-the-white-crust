import {estimate} from './spatial-lenses.js'
import {triangulate} from './spatial-interpolation.js'
import {projection,segment,polygon,number,color} from './spatial-graphics.js'
const layers=(function overlay(){
function lensGeometry(state,data){
 const {field,view,grid:g,lens}=state
 if(!data||!g)return ''
 const p=projection(field,view,g),at=p.at
 const place=q=>at(q.x,q.y,q.tds??estimate(field,g,q.x,q.y)?.tds??g.min)
 const cellOutline=(cells,cls)=>{
  const set=new Set(cells.map(c=>c.i+','+c.j))
  return cells.flatMap(c=>[[0,-1,0,1],[1,0,1,2],[0,1,2,3],[-1,0,3,0]].map(([dx,dy,a,b])=>
   set.has((c.i+dx)+','+(c.j+dy))?'':segment(place(c.corners[a]),place(c.corners[b]),cls))).join('')
 }
 let out=''
 if(state.exploredRegion?.cells)out+=cellOutline(state.exploredRegion.cells,'sp-boundary active')
 if(lens==='hotspots')out+=data.regions.map((r,i)=>cellOutline(r.cells,'sp-boundary '+(i===state.regionIndex?'active':''))).join('')
 if(lens==='threshold')out+=cellOutline(data.supported.filter(c=>c.tds>=data.threshold),'sp-boundary')
 if(lens==='gradient'){
  const top=data.top?.magnitude||1
  out+=data.arrows.map(a=>{
   const length=.6+1.2*a.magnitude/top
   const start=place(a),end=place({x:a.x+a.dx/a.magnitude*length,y:a.y+a.dy/a.magnitude*length})
   return `<path class="sp-gradient-arrow" d="M${start.join(' ')}L${end.join(' ')}" marker-end="url(#sp-arrow)"/>`
  }).join('')
  if(data.top)out+=pin(place(data.top),'Sharpest sampled change',number(top,0)+' ppm/m')
 }
 if(['coverage','optimal'].includes(lens)&&data.hull.length>=3)out+=`<polygon class="sp-hull" points="${polygon(data.hull.map(place))}"/>`
 if(lens==='optimal')out+=pin(place(data.candidate),'Suggested next measurement',number(data.candidate.coverage,1)+' m to nearest sample')
 if(field.method==='triangular'){
  out+=triangulate(g.sites).map(v=>`<polygon points="${polygon(v.map(place))}" class="sp-triangle-mesh"/>`).join('')
  if(state.locked&&state.probe){
   const result=estimate(field,g,state.probe.x,state.probe.y)
   const vertices=result?.terms.filter(t=>t.alpha>0).map(t=>t.site)
   if(vertices?.length===3)out+=vertices.map((v,i)=>`<polygon class="sp-triangle-part" style="--part:${color(i)}" points="${polygon([place(state.probe),place(v),place(vertices[(i+1)%3])])}"/>`).join('')
  }
 }
 if(lens==='profile'){
  if(state.transect?.length===1){const a=place(state.transect[0]);out+=`<circle class="sp-profile-dot" cx="${a[0]}" cy="${a[1]}" r="7"/>`}
  else out+=profileGeometry(state,place)
 }
 return `<defs><marker id="sp-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M0 0L10 5L0 10Z" fill="#173f31"/></marker></defs>${out}`
}
function pin([x,y],title,value){
 const bx=Math.max(18,Math.min(798,x+14)),by=Math.max(85,y-64)
 return `<g class="sp-callout" style="--callout:#795c2f"><path class="leader" d="M${x} ${y}L${bx} ${by+26}"/><circle class="anchor" cx="${x}" cy="${y}" r="5"/><rect x="${bx}" y="${by}" width="200" height="47" rx="9"/><text x="${bx+10}" y="${by+17}">${title}</text><text class="sub" x="${bx+10}" y="${by+35}">${value}</text></g>`
}
function profileSamples(state){
 const {field,grid:g}=state
 const [a,b]=state.transect?.length===2?state.transect:[{x:field.width*.12,y:field.height*.26},{x:field.width*.88,y:field.height*.74}]
 const length=Math.hypot(b.x-a.x,b.y-a.y)
 return Array.from({length:41},(_,i)=>{
  const f=i/40,x=a.x+(b.x-a.x)*f,y=a.y+(b.y-a.y)*f
  return {x,y,tds:estimate(field,g,x,y)?.tds??null,distance:length*f}
 })
}
function profileGeometry(state,place){
 const {field,grid:g,view}=state,points=profileSamples(state)
 const p=projection(field,view,g)
 const scale=Math.hypot(field.width,field.height)*.22
 const height=t=>scale*((t-g.min)/Math.max(1,g.max-g.min))
 const [a,b]=[points[0],points.at(-1)]
 const base=q=>p.at(q.x,q.y,g.min)
 const point=(q)=>view.camera3d?p.at(q.x,q.y,g.min,-height(q.tds)):[base(q)[0],base(q)[1]-height(q.tds)*25]
 const path=points.map((q,i)=>q.tds===null?'':`${i&&points[i-1].tds!==null?'L':'M'}${point(q).join(' ')}`).join('')
 const top=q=>point({...q,tds:g.max})
 const chosen=(state.profilePicked??[]).map(i=>points[i]).filter(q=>q?.tds!==null)
 const marks=points.filter((q,i)=>i%2===0&&q.tds!==null).map(q=>{
  const [x,y]=point(q)
  return `<circle class="sp-profile-dot" cx="${x}" cy="${y}" r="5" data-profile="${points.indexOf(q)}" tabindex="0" role="button" aria-label="${number(q.distance,1)} metres, ${number(q.tds,0)} ppm"><title>${number(q.distance,1)} m · ${number(q.tds,0)} ppm</title></circle>`
 }).join('')
 const slope=chosen.length===2?(()=>{
  const [u,v]=chosen,A=point(u),B=point(v),corner=point({...v,tds:u.tds})
  const change=v.distance-u.distance
  return segment(A,corner,'sp-profile-slope')+segment(corner,B,'sp-profile-slope')+
   pin(B,'Change along the transect',change?number((v.tds-u.tds)/change,1)+' ppm/m':'Choose a different distance')
 })():''
 return `<polygon points="${polygon([base(a),base(b),top(b),top(a)])}" class="sp-profile-plane"/>
  ${segment(base(a),base(b),'sp-profile-base')}${segment(base(a),top(a),'sp-profile-base')}
  <text class="sp-profile-label" x="${top(a)[0]}" y="${top(a)[1]-8}">${g.max.toFixed(0)} ppm</text>
  <text class="sp-profile-label" x="${base(b)[0]}" y="${base(b)[1]+18}">${number(b.distance,1)} m</text>
  <path class="sp-profile-trace" d="${path}"/>${marks}${slope}`
}
return {lensGeometry,profileSamples}
})();
export const {lensGeometry,profileSamples}=layers;
