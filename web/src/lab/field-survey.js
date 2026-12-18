import {withinField} from './field-geometry.js'
const fmt=n=>Number(n.toFixed(2))
const surveyUI=(function surveyUI(){
function makeSurvey(){
 return {id:crypto.randomUUID(),stage:'outline',cells:new Set(),edges:[],lengths:[],edge:0,name:'Survey field',points:[],index:0,field:null,cursor:null,tool:'draw',undo:[],redo:[],editingEdge:false}
}
const alphabet=i=>{let s='';for(i++;i;i=Math.floor((i-1)/26))s=String.fromCharCode(65+(i-1)%26)+s;return s}
function planProjection(field){
 const scale=Math.min(650/field.width,320/field.height)
 return {scale,ox:400-field.width*scale/2,oy:195-field.height*scale/2}
}
const labels={outline:'Draw',lengths:'Dimension',points:'Sample',measure:'Measure'}
const action=(id,label,attrs='')=>`<button type="button" data-survey="${id}" ${attrs}>${label}</button>`
function outlineArt(s){
 return `<div class="fs-grid-stack"><div class="fs-tiles">${Array.from({length:84},(_,i)=>{
  const x=i%12,y=Math.floor(i/12),key=x+','+y
  return `<button type="button" data-tile="${key}" aria-label="Square ${x+1}, ${y+1}" aria-pressed="${s.cells.has(key)}"></button>`
 }).join('')}</div></div>`
}
function dimensionArt(s){
 const points=s.edges.map(e=>e.a),minX=Math.min(...points.map(p=>p[0])),minY=Math.min(...points.map(p=>p[1]))
 const w=Math.max(...points.map(p=>p[0]))-minX,h=Math.max(...points.map(p=>p[1]))-minY
 const fit=Math.min(560/w,255/h)
 const at=([x,y])=>[400+(x-minX-w/2)*fit,190+(y-minY-h/2)*fit]
 let editor=''
 const lines=s.edges.map(({a,b},i)=>{
  const [x1,y1]=at(a),[x2,y2]=at(b)
  const x=(x1+x2)/2,y=(y1+y2)/2
  if(s.editingEdge&&s.edge===i){
   const left=Math.max(4,Math.min(655,x+12)),top=Math.max(4,Math.min(335,y-53))
   editor=`<foreignObject x="${left}" y="${top}" width="140" height="55"><form class="fs-edge-pop" data-side-form><input aria-label="Side ${i+1} length in metres" name="length" type="number" min=".001" step="any" required value="${s.lengths[i]??''}"><span>m</span><button type="submit" aria-label="Confirm length">✓</button></form></foreignObject>`
  }
  return `<g data-edge="${i}" tabindex="0" role="button" aria-label="Side ${i+1}${s.lengths[i]?' · '+s.lengths[i]+' metres':''}" class="${s.editingEdge&&i===s.edge?'chosen':''}">
    <line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/><line class="fs-edge-hit" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>
    <text x="${x}" y="${y-9}" text-anchor="middle">${s.lengths[i]?s.lengths[i]+' m':'Set length'}</text></g>`
 }).join('')
 return `<svg class="fs-dimension" viewBox="0 0 800 390" role="group" aria-label="Click a boundary edge to set its length"><polygon points="${points.map(p=>at(p).join(',')).join(' ')}" fill="#cee1ce"/>${lines}${editor}</svg>`
}
function planArt(s){
 const {scale,ox,oy}=planProjection(s.field),xy=p=>[ox+p.x*scale,oy+p.y*scale]
 const sampling=s.stage==='points'
 const selected=s.points.find(p=>p.id===s.selectedPoint)
 let pop=''
 if(sampling&&selected){const[x,y]=xy(selected);pop=`<foreignObject x="${Math.min(630,x+10)}" y="${Math.max(0,y-49)}" width="160" height="45"><div class="fs-edge-pop">${action('remove-marker','Remove '+selected.label)}${action('close-marker','×','aria-label="Close point controls"')}</div></foreignObject>`}
 const cursor=xy(s.cursor??{x:0,y:0})
 return `<svg class="fs-plan" viewBox="0 0 800 390" tabindex="0" role="group" aria-label="Overhead field">
  <defs><pattern id="fs-ridges" width="18" height="12" patternUnits="userSpaceOnUse"><rect width="18" height="12" fill="#639476"/><path d="M0 4H18" stroke="#294d37" opacity=".45"/></pattern></defs>
  <polygon points="${s.field.boundary.map(p=>xy(p).join(',')).join(' ')}" fill="url(#fs-ridges)" stroke="#244634" stroke-width="2"/>
  ${s.points.map((p,i)=>{const[x,y]=xy(p),done=p.tds!==undefined;return `<g ${sampling?`data-remove-point="${p.id}" tabindex="0" role="button"`:done&&s.stage==='measure'?`data-remeasure="${i}" tabindex="0" role="button"`:''} class="fs-marker ${done?'done':''} ${s.stage==='measure'&&s.index===i?'current':''}" aria-label="Point ${p.label}, ${fmt(p.x)}, ${fmt(p.y)} metres${done?', '+fmt(p.tds)+' ppm':''}" transform="translate(${x},${y})"><title>${p.label} · ${fmt(p.x)}, ${fmt(p.y)} m${done?' · '+fmt(p.tds)+' ppm':''}</title><circle r="12"/><text y="4" text-anchor="middle">${p.label}</text>${done?`<text x="16" y="4">${fmt(p.tds)} ppm</text>`:''}</g>`}).join('')}
  <circle class="fs-cursor" r="6" cx="${cursor[0]}" cy="${cursor[1]}" ${sampling&&s.cursor?'':'hidden'}/>${pop}</svg>`
}
function surveyMarkup(s,esc){
 const progress=Object.entries(labels).map(([key,label])=>`<span ${key===s.stage||key==='measure'&&s.stage==='complete'?'aria-current="step"':''}>${label}</span>`).join('')
 let art,tools,heading
 if(s.stage==='outline'){
  art=outlineArt(s);heading='Drag to draw your field.'
  tools=action('draw','Draw',`aria-pressed="${s.tool==='draw'}"`)+action('erase','Erase',`aria-pressed="${s.tool==='erase'}"`)+action('undo','Undo',s.undo.length?'':'disabled')+action('redo','Redo',s.redo.length?'':'disabled')+action('clear','Clear',s.cells.size?'':'disabled')+action('outline-next','Dimension','class="lab-primary"')
 }else if(s.stage==='lengths'){
  art=dimensionArt(s);heading='Select a boundary edge to enter its length.'
  tools=action('back-outline','Edit outline')+action('lengths-next','Choose sampling points','class="lab-primary"')
 }else if(s.stage==='points'){
  art=planArt(s);heading=`${s.points.length} locations selected · ${fmt(s.field.area)} m²`
  tools=(s.followUp?'':action('back-lengths','Edit lengths'))+action('points-next','Begin survey',`class="lab-primary" ${s.points.length<3?'disabled':''}`)
 }else{
  art=planArt(s);heading=s.stage==='complete'?'Field survey complete':'Measure Point '+s.points[s.index].label
  tools=s.stage==='complete'?action('explore','Explore Spatial Model →','class="lab-primary"'):`<span>${s.points.filter(p=>p.tds!==undefined).length} of ${s.points.length} measured</span>`
 }
 return `<div class="fs-steps">${progress}</div><section class="fs-stage fs-${s.stage}" aria-label="${heading}"><div class="fs-caption"><strong>${heading}</strong>${s.stage==='outline'?(s.editName?`<input aria-label="Field name" data-field="field-name" maxlength="80" value="${esc(s.name)}">`:action('rename-field',esc(s.name),'title="Rename field"')):''}</div><div class="fs-art">${art}</div><div class="fs-controls">${tools}</div></section>`
}function pointAt(s,event,board){
 const matrix=board.getScreenCTM()?.inverse()
 if(!matrix)return null
 const p=new DOMPoint(event.clientX,event.clientY).matrixTransform(matrix)
 const {scale,ox,oy}=planProjection(s.field)
 return {x:(p.x-ox)/scale,y:(p.y-oy)/scale}
}
function selectSurveyPoint(s,p){
 if(!withinField(s.field,p.x,p.y))throw Error('Choose a location inside the field outline.')
 if(s.points.some(q=>Math.hypot(p.x-q.x,p.y-q.y)<.001))throw Error('That location already has a sampling point.')
 s.points.push({...p,id:crypto.randomUUID(),label:alphabet(s.points.length)})
}
function removeSurveyPoint(s,id){
 s.points=s.points.filter(p=>p.id!==id)
 s.points.forEach((p,i)=>p.label=alphabet(i))
}
return {makeSurvey,surveyMarkup,pointAt,selectSurveyPoint,removeSurveyPoint,planProjection}
})();
export const {makeSurvey,surveyMarkup,pointAt,selectSurveyPoint,removeSurveyPoint,planProjection}=surveyUI;
