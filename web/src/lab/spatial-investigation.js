import {estimateAt,spatialGrid,nearestRegions} from './spatial-model.js'
import {shade,color,number as n,escapeText as esc} from './spatial-graphics.js'
const investigation=(function moduleBody(){
const methods={mean:'Global mean',nearest:'Nearest neighbour',idw:'Inverse distance weighting'}
const axis=(f,p)=>[360*p.x/f.width,210*p.y/f.height]
const dot=(f,p,c,r=4)=>{const [x,y]=axis(f,p);return `<circle cx="${x}" cy="${y}" r="${r}" fill="${c}" stroke="#244d3a" stroke-width="1.5"/>`}
function mini(f,g,kind,probe,filter,transect,result,active){
 const regions=kind==='compare'&&g.method==='nearest'?nearestRegions(f,g.sites):null
 const cells=result?'':kind==='compare'&&g.method==='mean'?'<rect width="360" height="210" fill="'+shade(g.fieldMean,g.min,g.max)+'"/>':regions?regions.map(({site,shape})=>`<polygon points="${shape.map(p=>axis(f,p).join(',')).join(' ')}" fill="${shade(site.tds,g.min,g.max)}"/>`).join(''):g.cells.map(c=>`<rect shape-rendering="crispEdges" x="${c.i*360/g.columns}" y="${c.j*210/g.rows}" width="${360/g.columns+.15}" height="${210/g.rows+.15}" fill="${!filter||filter(c.tds)?shade(c.tds,g.min,g.max):'#dce4d9'}"/>`).join('')
 const p=probe&&axis(f,probe)
 const wires=result?result.terms.map((t,i)=>`<path d="M${p.join(' ')}L${axis(f,t.site).join(' ')}" stroke="${color(i)}" stroke-width="${1+4*t.alpha}"/>`).join(''):''
 const site=result?.terms[active]?.site
 const q=site&&axis(f,site)
 const triangle=q?`<path d="M${p.join(' ')}H${q[0]}V${q[1]}" fill="none" stroke="#a7672e" stroke-dasharray="5 3"/><text x="${(p[0]+q[0])/2}" y="${p[1]-6}">Δx</text><text x="${q[0]+5}" y="${(p[1]+q[1])/2}">Δy</text>`:''
 return `<svg viewBox="0 0 360 210" preserveAspectRatio="none" data-map="${kind}" tabindex="0" role="group" aria-label="${kind} field"><rect width="360" height="210" fill="#e7eddd"/>${cells}${wires}${triangle}${transect?`<path d="M${axis(f,transect[0]).join(' ')}L${axis(f,transect[1]).join(' ')}" stroke="#fff3c7" stroke-width="3"/>${transect.map(t=>dot(f,t,'#e9ad58',5)).join('')}`:''}${g.sites.map((s,i)=>dot(f,s,result?color(i):'#f7efd2',3)).join('')}${probe?dot(f,probe,'#fff7de',5):''}</svg>`
}
const block=(id,title,question,content)=>`<section class="sp-chapter" id="${id}"><h2>${title}</h2><p>${question}</p>${content}</section>`
function trail(field,sites,ends){
 const [a,b]=ends,length=Math.hypot(b.x-a.x,b.y-a.y)
 return {length,points:Array.from({length:81},(_,i)=>{const t=i/80,x=a.x+(b.x-a.x)*t,y=a.y+(b.y-a.y)*t;return{x,y,tds:estimateAt(sites,x,y,field.method,field.power).tds}})}
}
function refreshAnalysis(state){
 if(!state.grid)return
 const {field,grid}=state
 state.transect??=[{x:field.width*.12,y:field.height*.2},{x:field.width*.88,y:field.height*.8}]
 state.compare=Object.fromEntries(Object.keys(methods).map(method=>[method,{...(method===field.method?grid:spatialGrid({...field,method})),method}]))
}
function studies(state){
 const {field,grid:g}=state
 if(!g)return ''
 if(!state.compare)refreshAnalysis(state)
 const probe=state.probe??{x:field.width*.5,y:field.height*.5}
 const result=estimateAt(g.sites,probe.x,probe.y,'idw',field.power)
 const index=state.studyTerm??0, term=result.terms[index]??result.terms[0]
 const far=Math.max(1,...result.terms.map(t=>t.distance)), floor=.18
 const cx=d=>17+165*d/far,cy=d=>80-64*(floor/Math.max(floor,d))**field.power
 const curve=Array.from({length:40},(_,i)=>{const d=floor+(far-floor)*i/39;return `${i?'L':'M'}${cx(d)} ${cy(d)}`}).join('')
 const mechanism=`<div class="sp-mechanism ${state.replay?'sp-play':''}">
 <div><h3>Distance</h3>${mini(field,g,'distance',probe,null,null,result,index)}<small>d = √(${n(Math.abs(probe.x-term.site.x))}² + ${n(Math.abs(probe.y-term.site.y))}²) = ${n(term.distance)} m</small></div>
 <div><h3>Influence</h3><svg viewBox="0 0 195 95" aria-label="Inverse distance curve"><path d="M15 8V81H184" fill="none" stroke="#527864"/><path d="${curve}" fill="none" stroke="#14664c" stroke-width="2"/>${result.terms.map((t,i)=>t.distance?`<circle data-term-study="${i}" tabindex="0" role="button" aria-label="${esc(t.site.label)} weight" cx="${cx(t.distance)}" cy="${cy(t.distance)}" r="${index===i?5:3}" fill="${color(i)}"/>`:'').join('')}<text x="19" y="13">w = 1 / dᵖ</text><text x="135" y="93">Distance</text></svg>
 <label>Exponent <output>${n(field.power,1)}</output><input type="range" data-study="power" min=".5" max="5" step=".1" value="${field.power}"></label><small>${term.raw===null?'Exact sample location':`Raw weight ${n(term.raw,4)}`}</small></div>
 <div><h3>Normalisation</h3><div class="sp-normal">${result.terms.map((t,i)=>`<i style="flex:${t.alpha};background:${color(i)}"></i>`).join('')}</div>${result.terms.map((t,i)=>`<button data-term-study="${i}" aria-pressed="${index===i}">${esc(t.site.label)} ${n(t.alpha*100,1)}%</button>`).join('')}<small>αᵢ = wᵢ / Σwⱼ · Σαᵢ = 1</small></div>
 <div><h3>Estimate</h3>${result.terms.map(t=>`<small>${esc(t.site.label)} · ${n(t.alpha,3)} × ${n(t.site.tds)} = ${n(t.contribution,3)}</small>`).join('')}<strong>${n(result.tds)} ppm</strong></div></div><div class="sp-study-note"><span>${field.method==='idw'?'The probe and field use the same IDW estimate.':'This sequence shows IDW. The field uses '+methods[field.method]+'.'}</span><button data-study-action="replay">Replay calculation</button></div>`
 const domain=Math.max(.001,g.max-g.min),threshold=state.threshold??(g.min+g.max)/2,count=g.cells.filter(c=>c.tds>=threshold).length,area=count*g.dx*g.dy
 const bins=Array.from({length:12},(_,i)=>{const a=g.min+domain*i/12,b=g.min+domain*(i+1)/12+(i===11?1e-8:0);return {a,b,count:g.cells.filter(c=>c.tds>=a&&c.tds<b).length}})
 const binMax=Math.max(1,...bins.map(b=>b.count))
 const distribution=`<div class="sp-study-pair"><figure>${mini(field,g,'distribution',null,e=>state.band?e>=state.band[0]&&e<state.band[1]:e>=threshold)}<figcaption>${state.band?'Selected TDS interval':'Area at or above the threshold'}</figcaption></figure><div class="sp-findings"><div class="sp-hist">${bins.map((b,i)=>`<button data-bin="${i}" aria-label="${n(b.a)} to ${n(b.b)} ppm, ${n(b.count/g.cells.length*100,1)} percent" style="--fill:${shade((b.a+b.b)/2,g.min,g.max)};--bar:${b.count/binMax*100}%"></button>`).join('')}<i style="left:${(threshold-g.min)/domain*100}%"></i></div>
 <label>Threshold <output>${n(threshold)} ppm</output><input data-study="threshold" type="range" min="${g.min}" max="${g.min+domain}" step="any" value="${threshold}"></label>
 <strong>${n(area,1)} m² <small>· ${n(area/(field.width*field.height)*100,1)}%</small></strong><small>${count} equal-area cells × ${n(g.dx*g.dy,3)} m²</small><small>Measured mean ${n(g.measuredMean)} · Estimated spatial mean ${n(g.fieldMean)} ppm</small></div></div>`
 const track=trail(field,g.sites,state.transect), i=state.profile??40, q=track.points[i], a=Math.max(0,i-1),b=Math.min(80,i+1),ds=track.length*(b-a)/80
 const x=j=>32+310*j/80,y=e=>134-108*(e-g.min)/domain
 const trace=track.points.map((v,j)=>`${j?'L':'M'}${x(j)} ${y(v.tds)}`).join('')
 const variation=`<div class="sp-study-pair"><figure>${mini(field,g,'transect',q,null,state.transect)}<figcaption>Click two positions to set the transect. Next: ${(state.endpoint??0)?'finish':'start'}.</figcaption></figure>
 <div class="sp-findings"><svg class="sp-profile" viewBox="0 0 360 158" data-profile-chart aria-label="TDS along the transect"><path d="M32 22V134H342" fill="none" stroke="#839285"/><path d="${trace}" fill="none" stroke="#246953" stroke-width="2"/><path d="M${x(a)} ${y(track.points[a].tds)}H${x(b)}V${y(track.points[b].tds)}" fill="none" stroke="#a96523" stroke-width="2"/><circle cx="${x(i)}" cy="${y(q.tds)}" r="4" fill="#ab6929"/><text x="32" y="15">TDS (ppm)</text><text x="28" y="30" text-anchor="end">${n(g.max,1)}</text><text x="28" y="135" text-anchor="end">${n(g.min,1)}</text><text x="335" y="152" text-anchor="end">${n(track.length)} m</text></svg>
 <label>Distance along line <input type="range" min="0" max="80" data-study="profile" value="${i}"></label><strong>${n(track.length*i/80)} m · ${n(q.tds)} ppm</strong>
 <small>${field.method==='nearest'?'Neighbour boundaries are jumps, so a smooth slope does not apply.':ds>0?`ΔT / Δs ≈ ${n((track.points[b].tds-track.points[a].tds)/ds,3)} ppm/m`:'Choose two distinct endpoints.'} Distance describes spatial variation.</small></div></div>`
 const comparisons=Object.entries(methods).map(([key,title])=>`<figure>${mini(field,state.compare[key],'compare',probe)}<figcaption><button data-study-model="${key}">${title}</button><b>${n(estimateAt(g.sites,probe.x,probe.y,key,field.power).tds)} ppm</b></figcaption>${state.studyModel===key?`<small>${{mean:'T̂ = ΣTᵢ / n',nearest:'T̂ = TDS at the nearest sampling site',idw:'T̂ = ΣαᵢTᵢ'}[key]}</small>`:''}</figure>`).join('')
 return block('sp-algorithm','Distance becomes influence','How does proximity change the estimated TDS?',mechanism)
 +block('sp-distribution','Quantifying the distribution','How much of the field reaches a selected TDS threshold?',distribution)
 +block('sp-variation','Across the field','How does estimated TDS vary along a path?',variation)
 +block('sp-comparison','One dataset, three models','Compare estimates at the same location.',`<div class="sp-compare">${comparisons}</div><small>Model disagreement reflects different assumptions. True TDS between samples remains unknown.</small>`)
}
function mapPosition(element,event,field){
 const r=element.getBoundingClientRect()
 return {x:Math.max(0,Math.min(1,(event.clientX-r.left)/r.width))*field.width,y:Math.max(0,Math.min(1,(event.clientY-r.top)/r.height))*field.height}
}
return {studies,refreshAnalysis,mapPosition}
})();
export const {studies,refreshAnalysis,mapPosition}=investigation;
