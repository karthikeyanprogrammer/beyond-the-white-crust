import { withinField } from './field-geometry.js'
import { fieldFindings, localVariation } from './spatial-findings.js'
import { lenses, methodNames as methods, analyze, paintCell, estimate, insight, regionAt } from './spatial-lenses.js'
import { lensGeometry } from './spatial-lens-geometry.js'
import { makeField, spatialGrid, contourSegments, readFields, selectedFieldDataset, selectFieldDataset } from './spatial-model.js'
import { terrain, projection, fieldAnnotations, weightedOverlay, number, escapeText as esc, color } from './spatial-graphics.js'
import './spatial-lab.css'

const modes=new Map()
const camera={yaw:-.58,pitch:.76,zoom:1,panX:0,panY:0}
const reduced=()=>matchMedia('(prefers-reduced-motion: reduce)').matches
let root,state,mode,frame=0,drag

function getState(demo){
  if(!modes.has(demo))modes.set(demo,{field:makeField(demo),grid:null,lens:'distribution',view:{kind:'orbit',camera3d:true,grid:false,...camera},tool:'inspect',
    interval:100,probe:null,locked:false,panel:null,selected:null,active:null,message:''})
  const current=modes.get(demo)
  const chosen=selectedFieldDataset(demo)
  if(chosen&&chosen.id!==current.field.id)Object.assign(current,{field:chosen,grid:spatialGrid(chosen),probe:null,locked:false,panel:null,selected:null,active:null,threshold:null,transect:null,profilePicked:[],regionLock:null,exploredRegion:null})
  if(demo&&!current.grid)current.grid=spatialGrid(current.field)
  return current
}
const button=(action,label,attrs='')=>`<button type="button" data-action="${action}" ${attrs}>${label}</button>`
const selected=()=>state.field.points.find(p=>p.id===state.selected)
const active=(action,yes)=>`aria-pressed="${Boolean(yes)}" data-control="${action}"`
const valid=()=>state.field.points.some(p=>Number.isFinite(p.tds))
const bounded=(value,min,max)=>Math.min(max,Math.max(min,value))
const provenance=()=>[...new Set(state.field.points.filter(p=>p.tds!==null).map(p=>p.source==='synthetic'?'synthetic':'experimental'))]
const world=(x,y)=>({x:bounded(x,0,state.field.width),y:bounded(y,0,state.field.height)})
const colorFor=id=>color(Math.max(0,state.field.points.findIndex(p=>p.id===id)))
const selectItem=(val,label,current)=>`<option value="${esc(val)}" ${val===current?'selected':''}>${esc(label)}</option>`

function levels() {
  const g=state.grid
  if(!g||state.view.kind!=='contour'||g.max<=g.min)return []
  const spacing=Math.max(state.interval,(g.max-g.min)/20)
  const list=[]
  for(let value=Math.ceil(g.min/spacing)*spacing;value<g.max&&list.length<20;value+=spacing) {
    const level=Number(value.toPrecision(8))
    if(level>g.min)list.push({level,segments:contourSegments(g,level,state.field.method)})
  }
  return list
}
function recount() {
  if(state.grid)state.grid=spatialGrid(state.field)
  state.active=null
  state.contour=null
  if(!state.grid&&state.view.kind!=='field')state.view.kind='field'
}
function updateField() {
  const field=root?.querySelector('.sp-art')
  if(!field)return
  const custom=['hotspots','threshold','coverage','optimal','sensitivity'].includes(state.lens)||state.lens==='compare'&&state.showDifference
  field.innerHTML=terrain(state.field,state.view,state.grid,levels(),state.contour,custom?cell=>paintCell(cell,state,state.analysis):undefined)
  field.querySelector('.sp-lens-geometry').innerHTML=lensGeometry(state,state.analysis)
  paintOverlay()
}

const findingsCache=new WeakMap()
function findingsFor(grid){
  if(!findingsCache.has(grid))findingsCache.set(grid,fieldFindings(grid))
  return findingsCache.get(grid)
}
function paintOverlay(updateMarkers=true) {
  const board=root?.querySelector('.sp-field')
  if(!board)return
  const {field,grid,probe,active:term,view}=state
  const p=projection(field,view,grid)
  const result=grid&&probe?estimate(field,grid,probe.x,probe.y):null
  const callouts=board.querySelector('.sp-annotations')
  const showFindings=grid&&!state.locked&&state.panel!=='sample'&&['distribution','point'].includes(state.lens)
  if(callouts&&updateMarkers)callouts.innerHTML=showFindings?fieldAnnotations(field,view,grid,findingsFor(grid)):''
  const inspection=board.querySelector('.sp-inspect')
  inspection.innerHTML=state.lens==='profile'?'':weightedOverlay(field,view,grid,probe,['coverage','optimal','gradient','sensitivity'].includes(state.lens)?null:result,term,state.locked&&['point','distribution','compare'].includes(state.lens))
  if(updateMarkers)board.querySelector('.sp-markers').innerHTML=field.points.map((sample,i)=>{
    const projectedEc=p.surface&&grid&&field.method==='mean'?grid.fieldMean:p.surface&&grid?estimate(field,grid,sample.x,sample.y)?.tds:sample.tds
    const [x,y]=p.at(sample.x,sample.y,projectedEc??undefined)
    const value=sample.tds===null?'Unassigned':number(sample.tds,2)
    return `<g class="sp-marker ${sample.id===state.selected?'selected':''}" transform="translate(${x},${y})" tabindex="0" role="button"
      data-sample="${sample.id}" style="--sample:${color(i)}" aria-label="${esc(sample.label)}, ${value}${sample.tds===null?'':' ppm'}">
      <circle class="sp-anchor" r="7"/><rect x="11" y="-13" width="${sample.tds===null?42:78}" height="25" rx="8"/>
      <text x="19" y="4">${esc(sample.label.slice(0,5))}</text>${sample.tds===null?'':`<text class="sp-tag-value" x="42" y="4">${value}</text>`}</g>`
  }).join('')
  const readout=root.querySelector('.sp-readout')
  const details=probe&&state.lens!=='profile'?insight(state,state.analysis,probe):''
  const tip=root.querySelector('.sp-hover-value')
  if(tip)tip.textContent=state.locked?'':details
  const explain=['point','distribution'].includes(state.lens)
  readout.innerHTML=state.locked&&details?(result&&explain?readoutContent(result):`<p>${esc(details)}</p>${button('unlock','Dismiss')}`):''
}

function readoutContent(result) {
  const {field,probe,active:i}=state, selectedTerm=result.terms[i]
  const terms=result.terms
  const influence=terms.map((term,index)=>term.alpha>0?
    `<button type="button" data-term="${index}" style="flex:${term.alpha};--sample:${colorFor(term.site.id)}" title="${esc(term.site.label)} · ${number(term.alpha*100,1)}% influence" aria-label="Inspect ${esc(term.site.label)} influence, ${number(term.alpha*100,1)} percent">${term.alpha>.075?esc(term.site.label):''}</button>`:'').join('')
  const strongest=[...terms].sort((a,b)=>b.alpha-a.alpha)[0]
  const reason=strongest&&field.method==='idw'&&!result.exact?`${esc(strongest.site.label)} contributes most strongly · ${number(strongest.alpha*100,1)}% influence at ${number(strongest.distance,1)} m.`:''
  const pointEquation=selectedTerm?termEquation(selectedTerm):''
  const slope=result.exact?null:localVariation(field,state.grid,probe)
  const used=terms.filter(t=>t.alpha>0).length
  const sum=terms.filter(t=>t.alpha>0)
  const termsText=sum.slice(0,8).map(t=>number(t.alpha,3)+' × '+number(t.site.tds)).join(' + ')
  return `<div class="sp-readout-heading"><strong>${number(result.tds)} <small>ppm</small></strong>
    <div><b>${result.exact?'Sample location':'Estimated TDS'}</b>
      <span>(${number(probe.x,1)}, ${number(probe.y,1)}) m · ${methods[field.method]} · ${used} ${used===1?'location':'locations'}</span></div>
    ${button('unlock','×','aria-label="Dismiss exploration point"')}</div>
    <small>${reason}</small><div class="sp-influence" aria-label="Normalized influence">${influence}</div>
    <details ${state.showSum?'open':''} data-detail="sum"><summary>${result.exact?'Exact-location rule':'Show weighted sum'}</summary>
      <p>${result.exact?'The value comes directly from the observations at this location. Repeated observations are averaged.':`T̂ = ΣαᵢTᵢ = ${termsText}${sum.length>8?' + …':''} = ${number(result.tds)} ppm`}</p></details>
    ${pointEquation}${slope!==null?`<small class="sp-slope">Local spatial variation ≈ ${number(slope,1)} ppm/m</small>`:''}
    ${!result.exact?button('show-contributions','Animate contributions'):''}`
}

function termEquation(term) {
  const {x,y}=state.probe
  const dx=Math.abs(x-term.site.x),dy=Math.abs(y-term.site.y)
  const raw=term.raw===null?'exact location':number(term.raw,5)
  const curve=state.field.method==='idw'&&term.distance>0?inverseCurve(term.distance,state.field.power):''
  return `<div class="sp-term"><div><b>${esc(term.site.label)} · ${number(term.alpha*100,1)}% influence</b>
    <p>d = √(${number(dx)}² + ${number(dy)}²) = ${number(term.distance)} m</p>
    ${state.field.method==='idw'?`<p>Raw weight w = ${term.distance>0?'1 / '+number(term.distance)+'^'+number(state.field.power,1)+' = ':''}${raw}</p>`:''}
    <p>Contribution αT = ${number(term.alpha,3)} × ${number(term.site.tds)} = ${number(term.contribution)} ppm</p>
    ${term.site.observations.length>1?`<small>${term.site.observations.length} readings averaged at this location.</small>`:''}
    </div>${curve}</div>`
}

function inverseCurve(distance,power) {
  const max=Math.max(5,distance*1.3), floor=.35
  const x=d=>12+d/max*111, y=d=>49-38*(floor/d)**power
  const trace=Array.from({length:35},(_,i)=>{const d=floor+(max-floor)*i/34;return `${i?'L':'M'}${x(d)} ${y(d)}`}).join(' ')
  return `<svg class="sp-curve" viewBox="0 0 140 65" role="img" aria-label="Inverse weight decreases with distance">
    <path class="sp-curve-axis" d="M10 5V50H130"/><path class="sp-curve-line" d="${trace}"/>
    <circle cx="${x(Math.max(floor,distance))}" cy="${y(Math.max(floor,distance))}" r="3"/>
    <text x="14" y="11">1/dᵖ</text><text x="96" y="62">Distance</text></svg>`
}

function contextual() {
  const panel=state.panel, field=state.field, point=selected()
  if(panel==='sample'&&point)return `<h2>Sample ${esc(point.label)}</h2><dl><dt>Location</dt><dd>${number(point.x)} m, ${number(point.y)} m</dd><dt>Measured extract TDS</dt><dd>${point.tds===null?'Unassigned':number(point.tds)+' ppm'}</dd><dt>Source</dt><dd>${esc(point.source||'Unassigned')}</dd></dl>${point.timestamp?`<small>${esc(new Date(point.timestamp).toLocaleString())}</small>`:''}`
  if(panel==='datasets')return `<h2>Completed datasets</h2><label>Open field <select data-field="dataset"><option value="">Choose dataset</option>${readFields().filter(f=>f.demo===mode&&f.points.some(p=>Number.isFinite(p.tds))).map(f=>selectItem(f.id,f.name,'')).join('')}</select></label>`
  if(panel==='lenses')return `<h2>Modelling lens</h2><div class="sp-lens-menu">${Object.entries(lenses).map(([id,[label]])=>button('lens-'+id,label,active(id,state.lens===id))).join('')}</div>`
  if(panel==='options')return `<h2>Visualisation</h2><div class="sp-method-list">${button('method','Interpolation')}${button('contour','Contours',active('contour',state.view.kind==='contour'))}${button('coverage','Coverage',active('coverage',state.view.kind==='coverage'))}${button('replay','Replay reconstruction')}${button('summary','Field statistics')}<a class="sp-accumulation-link" href="#spatial/accumulation">Accumulation</a></div>${state.view.kind==='contour'?`<label>Contour interval <input type="number" data-field="interval" min="1" step="10" value="${state.interval}"> ppm</label>`:''}`
  if(panel==='method')return `<h2>Interpolation</h2><div class="sp-method-list">${Object.entries(methods).map(([key,label])=>button('method-'+key,label,active(key,key===field.method))).join('')}</div>`
  if(panel==='summary'&&state.grid){
    const g=state.grid
    return `<h2>Field inspection</h2><dl><dt>Measured readings</dt><dd>${g.measuredCount}</dd><dt>Measured range</dt><dd>${number(g.min)}–${number(g.max)} ppm</dd><dt>Measured mean</dt><dd>${number(g.measuredMean)} ppm</dd><dt>Estimated field mean</dt><dd>${number(g.fieldMean)} ppm</dd></dl>
      <small>The field mean averages equal-area cell estimates. Interpolation estimates unmeasured TDS and does not model salt movement.</small>`
  }
  return ''
}

function lensControls(){
 const {field,grid:g,lens}=state
 if(!g)return ''
 const d=state.analysis
 const notes=[]
 if(lens==='threshold')notes.push(`<label>Threshold <output data-value="threshold">${number(d.threshold,0)} ppm</output><input data-field="threshold" type="range" min="${g.min}" max="${Math.max(g.max,g.min+1)}" step="1" value="${d.threshold}"></label>`)
 if(lens==='point'&&field.method==='idw')notes.push(`<label>Distance exponent <output data-value="power">${number(field.power,1)}</output><input data-field="power" type="range" min=".5" max="5" step=".1" value="${field.power}"></label>`)
 if(lens==='sensitivity')notes.push(`<label>Reading <select data-field="sensitivity-site">${g.sites.map(s=>selectItem(s.id,s.label,d.site.id)).join('')}</select></label>
   <label>Hypothetical change <output data-value="delta">${d.delta} ppm</output><input data-field="delta" type="range" min="${-Math.floor(d.site.tds)}" max="300" value="${d.delta}" step="1"></label>${button('reset-delta','Reset')}`)
 if(lens==='optimal')notes.push(button('preview-coverage',state.previewCoverage?'Show current coverage':'Preview added sample',active('preview',state.previewCoverage)))
 if(lens==='compare'){
  notes.push(`<label>Model <select data-field="compare-model">${Object.entries(methods).map(([id,label])=>selectItem(id,label,field.method)).join('')}</select></label>`)
  if(field.method==='gaussian')notes.push(`<label>Gaussian scale <output data-value="sigma">${number(field.sigma??5,1)} m</output><input data-field="sigma" type="range" min=".25" max="${Math.max(field.width,field.height)}" step=".25" value="${field.sigma??5}"></label>`)
  notes.push(button('difference',state.showDifference?'Hide difference':'Show difference',active('difference',state.showDifference)))
  if(state.showDifference)notes.push(`<label>Compared with <select data-field="reference-model">${Object.entries(methods).filter(([id])=>id!==field.method).map(([id,label])=>selectItem(id,label,d.other)).join('')}</select></label>`)
 }
 if(lens==='profile')notes.push(button('reset-profile','Redraw transect'))
 return notes.join('')
}
function lensFinding(){
 const {lens,field,grid:g,analysis:d}=state
 if(!g||!d)return ''
 if(lens==='threshold')return `<strong>${number(d.area,1)} m² · ${number(d.percentage,1)}%</strong><span>Above ${number(d.threshold,0)} ppm</span>${button('area-math','Area calculation')}${state.showArea?`<small>${d.count} contributing tiles, weighted by surveyed area</small>`:''}`
 if(lens==='hotspots')return `<strong>${d.regions.length?d.regions.length+' elevated '+(d.regions.length===1?'region':'regions'):'Little spatial variation'}</strong><span>Upper tenth of modelled values</span>`
 if(lens==='gradient')return `<strong>${field.method==='nearest'?'Changes at boundaries':d.top?'Up to '+number(d.top.magnitude,0)+' ppm/m':'No supported gradient'}</strong><span>Spatial variation across distance</span>`
 if(lens==='optimal')return `<strong>${number(d.candidate.coverage,1)} m largest gap</strong><span>${state.previewCoverage?'Grid maximum with a hypothetical sample: '+number(d.after,1)+' m':'Proposed location from a grid search'}</span>`
 if(lens==='coverage')return `<strong>${number(d.scaleMax,1)} m maximum distance</strong><span>Geometric coverage of existing locations</span>`
 if(lens==='profile')return `<strong>${state.transect?.length===1?'Select the second endpoint':'TDS along a transect'}</strong><span>${state.transect?.length===1?'Click a second location on the field.':'Click two locations to draw a path and select two dots to compare.'}</span>`
 if(lens==='sensitivity')return `<strong>${esc(d.site.label)} · ${number(d.site.tds,0)} ppm recorded</strong><span>Hypothetical adjustment · original reading retained</span>`
 if(lens==='compare'&&field.method==='triangular')return `<strong>Triangulated linear</strong><span>${g.supported.length?'Only inside the sampled hull.':'Needs at least three non-collinear locations.'}</span>`
 if(lens==='compare'&&state.showDifference)return `<strong>Model disagreement</strong><span>${methods[field.method]} vs ${methods[d.other]} · absolute difference</span>`
 if(lens==='compare'&&field.method==='gaussian')return `<strong>Gaussian weighting</strong><span>Smaller σ concentrates influence more locally.</span>`
 return ''
}
function effectPoint(point){
 if(state.lens==='profile'){
  if(state.transect?.length===1)state.transect.push(point)
  else state.transect=[point]
  state.profilePicked=[]
  state.locked=false
  state.probe=null
  render()
  return
 }
 state.probe=point;state.locked=true;state.active=null;state.panel=null
 if(state.lens==='hotspots')state.regionIndex=state.analysis.regions.indexOf(regionAt(state.analysis,state.grid,point))
 if(state.lens==='point')state.showSum=false
 render()
}
function legend() {
  const g=state.grid
  if(!g)return ''
  const coverage=['coverage','optimal'].includes(state.lens)
  if(state.lens==='sensitivity'||state.lens==='compare'&&state.showDifference)return `<div class="sp-legend"><strong>${state.lens==='sensitivity'?'Lower → higher IDW influence':'Lower → higher difference (ppm)'}</strong></div>`
  return `<div class="sp-legend ${coverage?'sp-coverage-legend':''}"><div><strong>${coverage?'Sampling coverage':'Estimated TDS'}</strong><span>${coverage?'Nearest sample · m':'ppm'}</span></div>
    <i></i><div><span>${coverage?'0':number(g.min,1)}</span><span>${coverage?number(Math.max(...(g.insideCells??g.cells).map(c=>c.coverage)),1):number(g.max,1)}</span></div></div>`
}

function render({focus=false}={}) {
  if(!root?.isConnected)return
  const {field,grid,view}=state
  state.analysis=analyze(state)
  const sources=provenance()
  const dataset=sources.length>1?'Mixed sources':sources[0]==='synthetic'?'Synthetic dataset':sources[0]==='experimental'?'Experimental data':mode?'Demo field':'Live field'
  root.innerHTML=`<header class="sp-header"><h1 id="workspace-title" tabindex="-1">Spatial Modelling</h1></header>
    <div class="sp-stage">
      <div class="sp-kicker"><span class="sp-source">${dataset}</span><span>${esc(field.name)}</span></div>
      <div class="sp-controls" aria-label="Field tools">
        ${button('field','2D',active('field',!view.camera3d))}${button('orbit','3D',active('orbit',view.camera3d))}
        ${!grid?button('generate','Reconstruct field',`class="sp-primary" ${valid()?'':'disabled'}`):button('lenses',lenses[state.lens][0]+' ▾',active('lenses',state.panel==='lenses'))+button('options','Options')}
        ${button('datasets','Dataset')}
      </div>
      <div class="sp-art"></div>
      ${grid?`<p class="sp-purpose">${lenses[state.lens][1]}</p><div class="sp-lens-detail"><div class="sp-lens-finding">${lensFinding()}</div>${lensControls()}</div>`:''}
      <output class="sp-hover-value"></output>
      <div class="sp-legend-zone">${legend()}</div>
      <div class="sp-field-meta"><span>${field.width} × ${field.height} m</span>
      ${view.camera3d?`${grid?button(view.kind==='surface'?'orbit':'surface',view.kind==='surface'?'Lower surface':'Raise TDS surface'):''}${button('reset-camera','Reset view')}`:''}</div>
      ${!grid?`<p class="sp-help">${valid()?'Measure a few locations. Estimate extract TDS across the field.':'Open a completed extract TDS dataset to begin.'}</p>`:''}
      ${view.camera3d?`<p class="sp-camera-note">${view.kind==='surface'?'Height represents estimated TDS (ppm).':''} <span ${state.cameraUsed?'hidden':''}>Drag to orbit · Shift + drag to pan · Scroll or pinch to zoom.</span></p>`:''}
      <div class="sp-readout"></div>
      ${state.panel?`<section class="sp-popover" aria-label="Field controls">${button('close','×','class="sp-close" aria-label="Close field controls"')}${contextual()}</section>`:''}
      <output class="sp-notice" aria-live="polite">${esc(state.message|| (state.contour!==null&&state.contour!==undefined?(field.method==='nearest'?'Region boundary across ':'Contour · T̂(x, y) = ')+number(state.contour)+' ppm':''))}</output>
    </div>`
  updateField()
  if(focus)root.querySelector('.sp-field')?.focus({preventScroll:true})
}

function openSample(id) {
  state.selected=id
  state.panel='sample'
  state.locked=false
  state.probe=null
  render()
}

function getPosition(event) {
  const board=root.querySelector('.sp-field')
  const matrix=board?.getScreenCTM()?.inverse()
  if(!matrix)return null
  const pixel=new DOMPoint(event.clientX,event.clientY).matrixTransform(matrix)
  const p=projection(state.field,state.view,state.grid)
  if(!p.surface){
    const q=p.flatInverse(pixel.x,pixel.y)
      if(!withinField(state.field,q.x,q.y))return null
    return q
  }
  const cell=event.target.closest('[data-cell]')
  if(!cell)return null
  const [i,j]=cell.dataset.cell.split(',').map(Number)
  const g=state.grid,c=g.cells[j*g.columns+i]
  if(c.inside===false)return null
  const points=c.corners.map(v=>p.at(v.x,v.y,state.field.method==='nearest'?c.tds:v.tds))
  for(const ids of [[0,1,2],[0,2,3]]){
    const [a,b,d]=ids.map(k=>points[k])
    const det=(b[1]-d[1])*(a[0]-d[0])+(d[0]-b[0])*(a[1]-d[1])
    if(Math.abs(det)<1e-8)continue
    const u=((b[1]-d[1])*(pixel.x-d[0])+(d[0]-b[0])*(pixel.y-d[1]))/det
    const v=((d[1]-a[1])*(pixel.x-d[0])+(a[0]-d[0])*(pixel.y-d[1]))/det
    const weights=[u,v,1-u-v]
    if(weights.every(w=>w>=-.01)){
      const values=ids.map(k=>c.corners[k])
      const position=world(weights.reduce((sum,w,k)=>sum+w*values[k].x,0),weights.reduce((sum,w,k)=>sum+w*values[k].y,0))
      return withinField(state.field,position.x,position.y)?position:null
    }
  }
  return {x:c.x,y:c.y}
}

function viewChange(kind) {
  state.tool='inspect'
  cancelAnimationFrame(frame)
  delete state.view.elevation
  state.view.camera3d=['orbit','surface'].includes(kind)
  state.view.kind=kind
  if(kind==='coverage'){state.locked=false;state.probe=null;state.active=null}
  state.view.animate=false
  state.panel=null
  state.contour=null
  if(kind==='surface'&&!reduced()){
    const context=state, start=performance.now()
    context.view.elevation=0
    const lift=now=>{
      if(!root?.isConnected||state!==context||context.view.kind!=='surface'){delete context.view.elevation;return}
      const t=Math.min(1,(now-start)/500)
      context.view.elevation=1-(1-t)**3
      updateField()
      if(t<1)frame=requestAnimationFrame(lift)
    }
    frame=requestAnimationFrame(lift)
  }
}

function click(event) {
  if(drag?.moved)return
  const target=event.target.closest('[data-action],[data-sample],[data-weight],[data-term],[data-contour],[data-profile],[data-region-callout]')
  if(target?.dataset.regionCallout){
    const key=target.dataset.regionCallout
    state.regionLock=state.regionLock===key?null:key
    state.exploredRegion=state.regionLock?findingsFor(state.grid)[key]:null
    render();return
  }
  if(target?.dataset.sample){if(state.lens==='sensitivity'){state.sensitivityId=target.dataset.sample;state.sensitivityDelta=0;render()}else openSample(target.dataset.sample);return}
  if(target?.dataset.profile!==undefined){const i=Number(target.dataset.profile);state.profilePicked=(state.profilePicked?.length===1?[state.profilePicked[0],i]:[i]).sort((a,b)=>a-b);render();return}
  if(target?.dataset.weight!==undefined||target?.dataset.term!==undefined){
    state.active=Number(target.dataset.weight??target.dataset.term)
    state.locked=true
    state.panel=null
    render();return
  }
  if(target?.dataset.contour!==undefined){
    state.contour=Number(target.dataset.contour)
    state.message=''
    state.locked=false
    state.probe=null
    render();return
  }
  const action=target?.dataset.action
  if(!action){
    if(!event.target.closest('.sp-field'))return
    const point=getPosition(event)
    if(!point){if(state.locked){state.locked=false;state.probe=null;render()}return}

    if(state.grid)effectPoint(point)
    return
  }

  state.message=''
  state.view.animate=false
  if(action.startsWith('lens-')){
    state.lens=action.slice(5);state.panel=null;state.active=null;state.locked=false;state.probe=null;state.regionLock=null;state.exploredRegion=null
    if(state.lens==='profile'&&!state.view.camera3d)viewChange('orbit')
    state.view.animate=!reduced()
  }
  else if(action==='area-math'){state.showArea=!state.showArea;state.view.grid=state.showArea;state.view.animate=state.showArea&&!reduced()}
  else if(action==='preview-coverage'){state.previewCoverage=!state.previewCoverage;state.view.animate=!reduced()}
  else if(action==='reset-delta')state.sensitivityDelta=0
  else if(action==='reset-profile'){state.transect=null;state.profilePicked=[]}
  else if(action==='difference')state.showDifference=!state.showDifference
  else if(action==='show-contributions'){
    state.showSum=true
    render()
    root.querySelector('.sp-inspect')?.classList.add('sp-converge')
    return
  }
  else if(action==='inspect'){state.tool='inspect';state.panel=null;state.probe=null;state.locked=false}
  else if(action==='generate'||action==='replay'){
    state.grid=spatialGrid(state.field)
    state.view.animate=!reduced()
    state.view.grid=true
    state.panel=null
  }else if(action==='instant'){state.view.animate=false}
  else if(['field','contour','surface','coverage','orbit'].includes(action))viewChange(action)
  else if(action.startsWith('method-')){
    state.field.method=action.slice(7)
    recount()
    state.panel=null
    state.view.animate=!reduced()
  }else if(['method','datasets','options','summary','lenses'].includes(action)){
    state.panel=state.panel===action?null:action
    state.locked=false;state.probe=null
  }else if(action==='unlock'){state.locked=false;state.probe=null;state.active=null}
  else if(action==='close')state.panel=null
else if(action==='reset-camera')Object.assign(state.view,camera)
  else if(action==='rotate-left'||action==='rotate-right')state.view.yaw+=action==='rotate-left'?-.24:.24
  render()
  if(action==='inspect'||action==='orbit')root.querySelector('.sp-field')?.focus({preventScroll:true})
}

function controls(event) {

  const key=event.target.dataset.field
  if(!key)return
  const val=event.target.valueAsNumber
  if(key==='dataset'&&event.type==='change'){
    const field=readFields().find(f=>f.id===event.target.value&&f.demo===mode)
    if(!field)return
    selectFieldDataset(field)
    Object.assign(state,{field,grid:spatialGrid(field),probe:null,locked:false,active:null,panel:null,compare:null,transect:null,threshold:null,band:null})
    state.sensitivityId=null;state.sensitivityDelta=0;state.profilePicked=[]
    state.message='Saved field opened.'
    render();return
  }
  if(['compare-model','reference-model','sensitivity-site'].includes(key)&&event.type==='change'){
    if(key==='compare-model'){state.field.method=event.target.value;recount();state.view.animate=!reduced()}
    if(key==='reference-model')state.compareMethod=event.target.value
    if(key==='sensitivity-site'){state.sensitivityId=event.target.value;state.sensitivityDelta=0}
    render();return
  }
  if(!Number.isFinite(val))return
  if(['threshold','sigma','delta','power'].includes(key)){
    if(event.type!=='input')return
    if(key==='threshold')state.threshold=val
    if(key==='delta')state.sensitivityDelta=val
    if(key==='sigma'){state.field.sigma=val;recount()}
    if(key==='power'){state.field.power=val;recount()}
    state.view.animate=false
    state.analysis=analyze(state)
    const output=root.querySelector('[data-value='+key+']')
    if(output)output.value=key==='power'?number(val,1):key==='sigma'?number(val,1)+' m':val+' ppm'
    const finding=root.querySelector('.sp-lens-finding')
    if(finding)finding.innerHTML=lensFinding()
    updateField();return
  }
  if(key==='interval'&&event.type==='change'){
    state.interval=Math.max(1,val)
    state.contour=null
    render()
  }
}

function pointerDown(event) {
  if(event.button!==0||!state.view.camera3d||!event.target.closest('.sp-field'))return
  drag={x:event.clientX,y:event.clientY,yaw:state.view.yaw,pitch:state.view.pitch,panX:state.view.panX,panY:state.view.panY,pan:event.shiftKey,moved:false}
}
function pointerMove(event) {
  if(drag&&event.buttons===1){
    if(Math.hypot(event.clientX-drag.x,event.clientY-drag.y)<4&&!drag.moved)return
    drag.moved=true
    state.cameraUsed=true
    if(drag.pan){state.view.panX=bounded(drag.panX+(event.clientX-drag.x)*1.25,-190,190);state.view.panY=bounded(drag.panY+(event.clientY-drag.y)*1.25,-130,130)}
    else {state.view.yaw=drag.yaw+(event.clientX-drag.x)*.010;state.view.pitch=bounded(drag.pitch-(event.clientY-drag.y)*.008,.24,1.25)}
    root.querySelector(".sp-camera-note span")?.setAttribute("hidden","")
    state.view.animate=false
    updateField()
    return
  }
  if(state.panel||!state.grid)return
  const hovered=event.target.closest('[data-region-callout]')?.dataset.regionCallout
  const key=state.regionLock||hovered
  if(state.grid&&key!==state.hoveredRegion){
    state.hoveredRegion=key
    state.exploredRegion=key?findingsFor(state.grid)[key]:null
    const geometry=root.querySelector('.sp-lens-geometry')
    if(geometry)geometry.innerHTML=lensGeometry(state,state.analysis)
  }
  if(hovered)return
  const local=event.target.closest('[data-sample],[data-weight],[data-profile]')
  if(local){
    const tip=root.querySelector('.sp-hover-value')
    if(local.dataset.profile!==undefined){tip.textContent=local.getAttribute('aria-label');return}
    if(local.dataset.sample){const sample=state.field.points.find(p=>p.id===local.dataset.sample);if(sample)tip.textContent=(sample.source==='synthetic'?'Synthetic reading':'Recorded extract TDS')+' · '+sample.label+' · '+number(sample.tds,0)+' ppm';return}
    const term=state.probe&&estimate(state.field,state.grid,state.probe.x,state.probe.y)?.terms[Number(local.dataset.weight)]
    if(term)tip.textContent=term.site.label+' · '+number(term.distance,1)+' m · '+number(100*term.alpha,1)+'% influence · '+number(term.site.tds,0)+' ppm'
    return
  }
  if(state.locked||state.lens==='profile')return
  const point=getPosition(event)
  if(!point)return
  state.probe=point
  paintOverlay(false)
}
function finishDrag() {
  if(!drag)return
  const completed=drag
  setTimeout(()=>{if(drag===completed)drag=null},0)
}
function keyboard(event) {
  const target=event.target
  if(event.key==='Escape'){
    state.panel=null;state.locked=false;state.probe=null;state.active=null;state.regionLock=null;state.exploredRegion=null;state.tool='inspect'
    render({focus:true});return
  }
  if(target.matches('[data-sample],[data-weight],[data-contour],[data-profile]')&&['Enter',' '].includes(event.key)){
    event.preventDefault();click(event);return
  }


  if(!target.matches('.sp-field'))return
  if(state.view.camera3d&&(event.shiftKey||['+','-','0'].includes(event.key))){
    if(event.key==='0')Object.assign(state.view,camera)
    if(event.key==='+')state.view.zoom=bounded(state.view.zoom+.1,.65,1.55)
    if(event.key==='-')state.view.zoom=bounded(state.view.zoom-.1,.65,1.55)
    if(event.key==='ArrowLeft'||event.key==='ArrowRight')state.view.yaw+=event.key==='ArrowLeft'?-.15:.15
    if(event.key==='ArrowUp'||event.key==='ArrowDown')state.view.pitch=bounded(state.view.pitch+(event.key==='ArrowUp'?.08:-.08),.24,1.25)
    event.preventDefault();updateField();root.querySelector('.sp-field')?.focus({preventScroll:true});return
  }
  const point=state.probe||(state.field.boundary?state.field.points[0]:{x:state.field.width/2,y:state.field.height/2})
  const directions={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}
  if(directions[event.key]){
    event.preventDefault()
    const [x,y]=directions[event.key]
    const next=world(point.x+x*state.field.width/40,point.y+y*state.field.height/40)
    if(withinField(state.field,next.x,next.y))state.probe=next
    if(!state.probe)return
    if(!state.grid){
      const at=projection(state.field,state.view,state.grid).at
      const [px,py]=at(state.probe.x,state.probe.y)
      target.querySelector('.sp-inspect').innerHTML=`<circle class="sp-key-point" cx="${px}" cy="${py}" r="8"/>`
    }else paintOverlay()
  } else if(event.key==='Enter'){
    event.preventDefault()
    if(state.grid){state.probe=point;state.locked=true;paintOverlay();}
  }
}

let cleanup
export function mountSpatialLab(container,demo) {
  cleanup?.abort()
  cleanup=new AbortController()
  root=container
  mode=demo
  state=getState(demo)
  const options={signal:cleanup.signal}
  for(const [type,handler] of Object.entries({click,input:controls,change:controls,keydown:keyboard,pointerdown:pointerDown,pointermove:pointerMove,pointerup:finishDrag,pointercancel:finishDrag})){
    root.addEventListener(type,handler,options)
  }
  root.addEventListener('wheel',event=>{
    if(!state.view.camera3d||!event.target.closest('.sp-field'))return
    event.preventDefault()
    state.cameraUsed=true
    state.view.zoom=bounded(state.view.zoom*Math.exp(-event.deltaY*.003),.65,1.55)
    updateField()
  },{passive:false,signal:cleanup.signal})
  root.addEventListener('dblclick',event=>{
    if(state.view.camera3d&&event.target.closest('.sp-field')){Object.assign(state.view,camera);updateField()}
  },options)
  root.addEventListener('toggle',event=>{if(event.target.dataset.detail==='sum')state.showSum=event.target.open}, {capture:true,signal:cleanup.signal})
  root.addEventListener('pointerleave',()=>{finishDrag();if(!state.locked){state.probe=null;paintOverlay()}},options)
  render()
}
export function setSpatialMode(demo) {
  if(!root?.isConnected||mode===demo)return
  cancelAnimationFrame(frame)
  mode=demo
  state=getState(mode)
  drag=null
  render()
}
export function unmountSpatialLab() {
  cleanup?.abort()
  cancelAnimationFrame(frame)
  if(state)delete state.view.elevation
  drag=null
  root=null
}

export function spatialStartingState(demo) {
  const current = getState(demo)
  return { field:current.field, grid:current.grid, view:{...current.view} }
}