import { nearestRegions } from './spatial-model.js'
const palette=[[20,79,78],[51,114,105],[166,163,104],[201,126,65],[153,58,46]]
export const markerColors=['#174c48','#375f8c','#885823','#603c70','#993f37','#47703e','#744b32']
export const number=(n,d=2)=>Number(n).toFixed(d)
export const escapeText=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
export const color=(index)=>markerColors[index%markerColors.length]

export function shade(value,min,max) {
  const t=max>min?Math.max(0,Math.min(1,(value-min)/(max-min)))*4:2
  const a=Math.min(3,Math.floor(t)), f=t-a
  return 'rgb('+palette[a].map((v,i)=>Math.round(v+(palette[a+1][i]-v)*f)).join(',')+')'
}

export function projection(field,view,grid) {
const surface=Boolean(view.camera3d),raised=view.kind==='surface'
const cos=Math.cos(view.yaw),sin=Math.sin(view.yaw)
const vertical=Math.cos(view.pitch),depth=Math.sin(view.pitch)
const span=Math.hypot(field.width,field.height)
const flat=Math.min(930/field.width,420/field.height)
const scale=735/span*view.zoom
const min=grid?.min??0,max=grid?.max??min
const dz=max>min?span*.24*(view.elevation??1)/(max-min):0
return {
 surface,
 at(x,y,tds=min,soilDepth=0){
  const a=x-field.width/2,b=y-field.height/2
  if(!surface)return[510+a*flat,269+b*flat]
  const u=a*cos-b*sin,v=a*sin+b*cos
  const z=(raised?(tds-(grid?.base??min))*dz:0)-soilDepth
  const perspective=(span*2.7)/(span*2.7-v*depth-z*vertical)
  return[510+(view.panX??0)+u*scale*perspective,250+(view.panY??0)+(v*vertical-z*depth)*scale*perspective]
 },
 depth(x,y){return x*sin+y*cos},
 flatInverse(px,py){return{x:(px-510)/flat+field.width/2,y:(py-269)/flat+field.height/2}},
}
}

const coord=p=>p.map(v=>number(v,2)).join(',')
export const polygon=points=>points.map(coord).join(' ')
export const segment=(a,b,cls='')=>`<path class="${cls}" d="M${coord(a)}L${coord(b)}"/>`

export function terrain(field,view,grid,contourValues,intervalSelected,cellColor) {
  const project=projection(field,view,grid), at=project.at
  const bounds=[[0,0],[field.width,0],[field.width,field.height],[0,field.height]].map(([x,y])=>at(x,y))
  const [tl,tr,br,bl]=bounds
 const thickness=Math.hypot(field.width,field.height)*.075
 const corners=field.boundary?.map(({x,y})=>[x,y])??[[0,0],[field.width,0],[field.width,field.height],[0,field.height]]
 const outline=corners.map(([x,y])=>at(x,y))
 const clipping=field.boundary&&view.kind!=='surface'?' clip-path="url(#sp-survey-boundary)"':''
 const foot=corners.map(([x,y])=>at(x,y,grid?.min,thickness))
 const faces=project.surface?corners.map((_,i)=>[i,(i+1)%corners.length]).sort(([a,b],[c,d])=>project.depth(...corners[a])+project.depth(...corners[b])-project.depth(...corners[c])-project.depth(...corners[d])).map(([a,b])=>`<polygon points="${polygon([outline[a],outline[b],foot[b],foot[a]])}" fill="${['url(#sp-clay-a)','url(#sp-clay-b)','url(#sp-clay-a)','url(#sp-clay-b)'][a%4]}"/>`).join(''):''
 const shadow=project.surface?`<polygon points="${polygon(foot.map(([x,y])=>[x+8,y+15]))}" fill="#23362a" opacity=".26" style="filter:blur(8px)"/>`:''
  const furrows=Array.from({length:16},(_,i)=>{
    const y=field.height*(i+1)/17
    return segment(at(0,y),at(field.width,y),'sp-furrow')
  }).join('')
  const geometric=view.grid?Array.from({length:9},(_,i)=>{
    const fraction=(i+1)/10
    return segment(at(field.width*fraction,0),at(field.width*fraction,field.height),'sp-grid')+
      segment(at(0,field.height*fraction),at(field.width,field.height*fraction),'sp-grid')
  }).join(''):''
  const coverageMax=grid?Math.max(.001,...grid.cells.map(c=>c.coverage)):1
  const cells=grid?(project.surface?[...grid.cells].sort((a,b)=>project.depth(a.x,a.y)-project.depth(b.x,b.y)):grid.cells):[]
  const exactRegions=grid&&field.method==='nearest'&&!project.surface&&view.kind!=='coverage'&&!cellColor?nearestRegions(field,grid.sites):null
  const mesh=exactRegions?exactRegions.map(({site,shape})=>{
    const fill=shade(site.tds,grid.min,grid.max)
    return `<polygon style="--reveal:90ms" points="${polygon(shape.map(p=>at(p.x,p.y)))}" fill="${fill}" stroke="${fill}" stroke-width=".7"/>`
  }).join(''):(view.kind==='surface'?cells.filter(c=>c.inside!==false):cells).map(cell=>{
    const points=cell.corners.map(p=>at(p.x,p.y,project.surface&&field.method!=='nearest'?(p.tds??grid.min):(cell.tds??grid.min)))
    const fill=cellColor?.(cell)??(view.kind==='coverage'?shade(cell.coverage,0,coverageMax):shade(cell.tds,grid.min,grid.max))
    const delay=Math.round(Math.min(640,cell.coverage*88))
    return `<polygon data-cell="${cell.i},${cell.j}" style="--reveal:${delay}ms" points="${polygon(points)}" fill="${fill}" stroke="${fill}" stroke-width=".8"/>`
  }).join('')
  const contours=contourValues.map(({level,segments})=>{
    const d=segments.map(([a,b])=>'M'+coord(at(a.x,a.y))+'L'+coord(at(b.x,b.y))).join('')
    if(!d)return ''
    const [label]=segments[Math.floor(segments.length*.57)]
    const [lx,ly]=at(label.x,label.y)
    return `<g class="sp-isoline ${level===intervalSelected?'selected':''}"><path d="${d}"/>
      <path d="${d}" data-contour="${level}" class="sp-contour-hit" tabindex="0" role="button" aria-label="Contour ${number(level)} ppm"/>
      <text x="${lx+4}" y="${ly-4}">${number(level,1)}</text></g>`
  }).join('')
  return `<svg class="sp-field ${project.surface?'sp-surface':''}" viewBox="0 0 1020 544" role="group" aria-label="TDS field, use arrow keys to explore" tabindex="0">
    <defs>
      <clipPath id="sp-survey-boundary"><polygon points="${polygon(outline)}"/></clipPath>
      <linearGradient id="sp-clay-a" x2="0" y2="1" gradientUnits="objectBoundingBox"><stop stop-color="#b28d61"/><stop offset=".35" stop-color="#926840"/><stop offset=".43" stop-color="#a2754e"/><stop offset="1" stop-color="#694635"/></linearGradient>
      <linearGradient id="sp-clay-b" x2="0" y2="1" gradientUnits="objectBoundingBox"><stop stop-color="#936642"/><stop offset=".43" stop-color="#654935"/><stop offset="1" stop-color="#483527"/></linearGradient>
      <pattern id="sp-soil" width="33" height="24" patternUnits="userSpaceOnUse"><rect width="33" height="24" fill="#928c60"/><path d="M3 4h4m10 12h3m6-9h4M6 21h3" stroke="#dbd2a0" opacity=".42"/><circle cx="12" cy="9" r="1" fill="#575436" opacity=".4"/></pattern>
      <pattern id="sp-surround" width="25" height="25" patternUnits="userSpaceOnUse"><path d="M25 0H0V25" fill="none" stroke="#476555" stroke-width=".55" opacity=".24"/></pattern>
    </defs>
    <rect x="60" y="38" width="900" height="442" rx="24" fill="url(#sp-surround)"/>
    ${shadow}${faces}
    <polygon data-plane="true" points="${polygon(outline)}" fill="url(#sp-soil)" stroke="#686748" stroke-width="1.4"/>
    <g pointer-events="none"${clipping}>${furrows}</g>
    <g class="sp-mesh ${view.animate?'revealing':''}"${clipping}>${mesh}</g>
    <g pointer-events="none"${clipping}>${geometric}</g>
    <g class="sp-axis" pointer-events="none">
      ${segment([bl[0],bl[1]+24],[br[0],br[1]+24])}
      <text x="${(bl[0]+br[0])/2}" y="${(bl[1]+br[1])/2+43}" text-anchor="middle">x · ${field.width} m</text>
      <text x="${tl[0]-12}" y="${(tl[1]+bl[1])/2}" text-anchor="end">y · ${field.height} m</text>
    </g>
    ${view.kind==='surface'?`<g class="sp-axis"><path d="M${tl[0]} ${tl[1]}v-76m-4 6 4-6 4 6"/><text x="${tl[0]+8}" y="${tl[1]-66}">z · TDS (ppm)</text></g>`:''}
    <g${clipping}>${contours}</g>
    <g class="sp-annotations"></g>
    <g class="sp-lens-geometry"></g>
    <g class="sp-inspect"></g>
    <g class="sp-markers"></g>
  </svg>`
}

export function weightedOverlay(field,view,grid,position,result,active,locked=true) {
  if(!position||!result)return ''
  const p=projection(field,view,grid), at=p.at, center=at(position.x,position.y,result.tds)
  const wires=result.terms.map((term,i)=>{
    const end=at(term.site.x,term.site.y,term.site.tds)
    return `<path d="M${coord(center)}L${coord(end)}" style="--wire:${color(field.points.indexOf(field.points.find(s=>s.id===term.site.id)))};--strength:${term.alpha}" class="sp-wire ${i===active?'selected':''}"/>
      <path d="M${coord(center)}L${coord(end)}" class="sp-wire-hit" data-weight="${i}" tabindex="0" role="button" aria-label="Inspect ${escapeText(term.site.label)} influence"/>`
  }).join('')
  const term=result.terms[active]
  let triangle=''
  if(term&&!p.surface){
    const a=term.site,b=position,k=at(a.x,b.y),end=at(a.x,a.y)
    const x=(center[0]+k[0])/2,y=(center[1]+k[1])/2
    triangle=`<g class="sp-triangle">${segment(center,k)}${segment(k,end)}
      <text x="${x}" y="${y-8}">Δx ${number(Math.abs(a.x-b.x))} m</text>
      <text x="${(k[0]+end[0])/2+8}" y="${(k[1]+end[1])/2}">Δy ${number(Math.abs(a.y-b.y))} m</text></g>`
  }
  return (locked?wires+triangle:'')+`<g class="sp-cross" transform="translate(${coord(center)})">
    <circle r="12"/><path d="M-20 0H20M0-20V20"/><circle r="3" class="sp-cross-core"/>
    <text y="-24" text-anchor="middle">${result.exact?'Sample':'Est.'} ${number(result.tds,0)} ppm</text></g>`
}

export function fieldAnnotations(field,view,grid,findings){
 const showCoverage=view.kind==='coverage'
 const p=projection(field,view,grid)
 const entries=showCoverage?[{label:'Suggested sampling location',detail:number(findings.coverage.coverage,1)+' m to nearest sample',sub:'Limited sampling coverage',anchor:findings.coverage,hue:'#9c6328'}]:
  [{id:'low',label:'Lower TDS',region:findings.low,hue:'#27645d'},{id:'high',label:'Elevated TDS',region:findings.high,hue:'#974632'}].filter(e=>e.region)
    .map(e=>({...e,anchor:e.region.anchor,detail:number(e.region.min,0)+'–'+number(e.region.max,0)+' ppm',sub:'Relative to this modelled field'}))
 if(!entries.length)return `<g class="sp-callout uniform"><rect x="24" y="210" width="177" height="58" rx="10"/><text x="38" y="235">Little spatial variation</text><text class="sub" x="38" y="253">Across the modelled field</text></g>`
 return entries.map(e=>({...e,xy:p.at(e.anchor.x,e.anchor.y,e.anchor.tds)})).sort((a,b)=>a.xy[0]-b.xy[0]).map((e,i)=>{
   const [x,y]=e.xy,left=i===0,boxWidth=180,bx=left?20:820,by=Math.min(378,Math.max(101,y-36))
   const end=left?bx+boxWidth:bx,elbow=end+(left?18:-18),middle=by+36
   return `<g class="sp-callout" ${e.id?`data-region-callout="${e.id}" tabindex="0" role="button" aria-label="${e.label}, ${e.detail}"`:''} style="--callout:${e.hue}"><path class="leader" d="M${x} ${y}L${elbow} ${middle}H${end}"/><circle class="anchor" cx="${x}" cy="${y}" r="5"/><rect x="${bx}" y="${by}" width="${boxWidth}" height="72" rx="11"/><text x="${bx+12}" y="${by+19}">${e.label}</text><text class="value" x="${bx+12}" y="${by+43}">${e.detail}</text><text class="sub" x="${bx+12}" y="${by+61}">${e.sub}</text></g>`
 }).join('')
}