import { rememberManagementBounds } from './management-model.js'
import { spatialStartingState } from './spatial-lab.js'
import { terrain, projection, polygon, shade, escapeText as esc, color } from './spatial-graphics.js'
import { contourSegments } from './spatial-model.js'
import { fieldEstimator,integrationTiles,thresholdArea,weightedStats,histogram,concentrationPercentile,thresholdPatches } from './field-instruments.js'
import { zoneAreas,zoneIndex,patchGeometry,contributionCurve } from './field-characterisation.js'
import './field-analysis-lab.css'

const instruments = [
  ['uniformity','Uniformity','M3 16h18M4 13l4-3 4 4 4-5 4 2'],
  ['zoning','Zoning','m3 10 9-5 9 5-9 5zM3 15l9 5 9-5'],
  ['hotspots','Hotspot Geometry','M4 13l4-7 9 1 3 8-6 4-9-2zM10 12h4m-2-2v4'],
  ['index','Concentration Index','M4 19h16M6 16V9m4 7V6m4 10V8m4 8v-4'],
  ['comparison','Comparison','M4 6h6v12H4zm10 2h6v8h-6z']
]
const graphNames = {
  uniformity:['Area histogram','Weighted box plot','Deviation distribution'],
  zoning:['Zone area','Cumulative distribution','Area above threshold'],
  hotspots:['Patch areas','Patch mean TDS','Area above threshold'],
  index:['Cumulative contribution'],
  comparison:['Region means']
}
const graphIcon='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 4v16h16M7 15l4-5 3 2 5-6"/></svg>'
const zones=['#217697','#ad8844','#c05c25']
const regionColours=['#087367','#734aa0']
const fmt=(n,d=2)=>Number.isFinite(n)?new Intl.NumberFormat('en-IN',{maximumFractionDigits:d}).format(n):'—'
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n))
const btn=(action,label,attrs='')=>`<button type="button" data-fa="${action}" ${attrs}>${label}</button>`
const path=(a,b)=>'M'+a.join(',')+'L'+b.join(',')
const evidence=(label,value)=>`<div><dt>${label}</dt><dd>${value}</dd></div>`
let cleanup, changeMode
export function unmountFieldAnalysis(){cleanup?.();cleanup=changeMode=undefined}
export function setFieldAnalysisMode(value){changeMode?.(value)}

export function mountFieldAnalysis(root,demo){
  const abort=new AbortController(), reduced=matchMedia('(prefers-reduced-motion: reduce)')
  const q=s=>root.querySelector(s)
  const on=(type,fn,options={})=>root.addEventListener(type,fn,{...options,signal:abort.signal})
  let field,grid,home,view,estimate,tiles,stats,fieldArea,summary,range,bins,devBins,quartiles,curve
  let instrument,scale,representation,reference,levels,cut,groups,selected,regions,slot,columns
  let chart,highlight,focusRank,help,opener,board,project,mesh,drag,frame
  const boundary=()=>field.boundary??[{x:0,y:0},{x:field.width,y:0},{x:field.width,y:field.height},{x:0,y:field.height}]
  const label=()=>instruments.find(t=>t[0]===instrument)[1]
  const regionMode=()=>instrument==='index'||instrument==='comparison'
  const meanColour=(v,extent)=>v<0?`hsl(202 62% ${78-31*Math.min(1,-v/extent)}%)`:`hsl(24 72% ${85-41*Math.min(1,v/extent)}%)`

  function load(){
    cancelAnimationFrame(frame);drag=null;board=null
    const source=spatialStartingState(demo)
    ;({field,grid}=source)
    home={...source.view,kind:'surface',camera3d:true,zoom:Math.min(.8,source.view.zoom),panX:0,panY:0,grid:false,animate:false}
    view={...home}
    instrument='uniformity';scale='absolute';representation='concentration';reference=false;columns=false
    chart=null;highlight=null;focusRank=null;help='';regions=[];slot=0;selected=0
    root.innerHTML=`<header class="fa-heading"><h1 id="workspace-title" tabindex="-1">Field Analysis</h1></header>
    <section class="fa-stage" aria-label="Field analysis canvas">${grid?.supported.length?`
      <div class="fa-source"><strong>${demo?'Synthetic dataset':esc(field.name)}</strong><span>${grid.measuredCount} ${demo?'sample':'measured'} locations</span></div>
      <div class="sp-controls fa-controls">${btn('2d','2D')}${btn('3d','3D')}${btn('reset','Reset view')}${btn('options','View options')}${btn('math','ƒx Maths')}</div>
      <div class="fa-art"></div><div class="fa-result"></div><div class="fa-range"></div>
      <aside class="fa-detail" hidden></aside><div class="fa-pop" hidden></div>
      <nav class="fa-island" aria-label="Mathematical instruments">${instruments.map(([id,name,d])=>btn('tool-'+id,`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg><span>${name}</span>`,`aria-pressed="${id===instrument}"`)).join('')}</nav>
    `:`<div class="fa-empty"><h2>Start with a measured field</h2><p>Complete a survey to analyse its reconstructed concentration surface.</p><a href="#measurement">Open Measurement Laboratory</a></div>`}</section>`
    if(!grid?.supported.length)return
    estimate=fieldEstimator(field,grid)
    tiles=integrationTiles(field,grid,estimate)
    stats=weightedStats(tiles)
    if(!stats){q('.fa-stage').innerHTML='<div class="fa-empty"><h2>No supported area</h2><a href="#spatial">Change the interpolation in Spatial Modelling</a></div>';return}
    fieldArea=tiles.reduce((a,t)=>a+t.area,0)
    summary=contributionCurve(tiles)
    const span=Math.max(.1,stats.max-stats.min)
    range=[Math.max(0,stats.min-span*.2),stats.max+span*.2]
    levels=[concentrationPercentile(tiles,1/3),concentrationPercentile(tiles,2/3)]
    cut=concentrationPercentile(tiles,.75)
    quartiles=[0,.25,.5,.75,1].map(p=>concentrationPercentile(tiles,p))
    bins=histogram(tiles,stats.min,stats.max)
    devBins=histogram(tiles.map(t=>({...t,tds:Number.isFinite(t.tds)?t.tds-stats.mean:null})),stats.min-stats.mean,stats.max-stats.mean)
    curve=Array.from({length:61},(_,i)=>{
      const ppm=range[0]+(range[1]-range[0])*i/60,r=thresholdArea(tiles,ppm)
      return {ppm,above:r.percentage,below:100*(r.supported-r.above)/fieldArea}
    })
    rebuild();draw()
  }
  const surfaceValue=v=>instrument==='uniformity'&&representation!=='concentration'?
    (representation==='percent'?(v-stats.mean)/stats.mean*100:v-stats.mean):v
  function surfaceGrid(){
    const deviation=instrument==='uniformity'&&representation!=='concentration'
    const end=Math.max(.001,Math.abs(surfaceValue(grid.min)),Math.abs(surfaceValue(grid.max)))
    const span=scale==='relative'?end:Math.max(end,representation==='percent'?20:stats.mean*.2,1)
    const domain=deviation?{min:0,max:2*span,base:0}:{min:grid.min,max:scale==='relative'?grid.max:Math.max(grid.max,grid.min+Math.max(1,stats.mean*.2))}
    if(!deviation)return {...grid,...domain}
    const transformed=p=>({...p,tds:Number.isFinite(p.tds)?surfaceValue(p.tds):null})
    return {...grid,...domain,cells:grid.cells.map(c=>({...transformed(c),corners:c.corners.map(transformed)}))}
  }
  function rebuild(){
    const surface=surfaceGrid()
    q('.fa-art').innerHTML=terrain(field,view,surface,[],null,()=> '#95a591')
    board=q('.sp-field');board.setAttribute('aria-label','Interactive reconstructed field')
    project=projection(field,view,surface)
    mesh=[...board.querySelectorAll('[data-cell]')].map(el=>{
      const [i,j]=el.dataset.cell.split(',').map(Number)
      return {el,c:grid.cells[j*grid.columns+i]}
    })
    // The shared renderer uses TDS as the default vertical quantity.
    const vertical=[...board.querySelectorAll('.sp-axis text')].at(-1)
    if(view.camera3d&&vertical)vertical.textContent=instrument==='uniformity'&&representation!=='concentration'?
      (representation==='percent'?'z · Deviation (%)':'z · Deviation (ppm)'):'z · TDS (ppm)'
    board.querySelector('.sp-markers').innerHTML=field.points.filter(p=>Number.isFinite(p.tds)).map((p,i)=>{
      const [x,y]=at(p.x,p.y,estimate(p.x,p.y)??p.tds)
      return `<g transform="translate(${x} ${y})"><circle r="4.6" fill="${color(i)}" stroke="#fff8e9" stroke-width="2"/><text class="fa-sample" x="8" y="-6">${esc(p.label)} · ${fmt(p.tds)}</text></g>`
    }).join('')
  }
  const at=(x,y,v)=>project.at(x,y,surfaceValue(v))
  const where=p=>at(p.x,p.y,estimate(p.x,p.y)??stats.mean)
  function paint(){
    const patch=instrument==='hotspots'?groups[highlight??selected]:null
    const member=patch&&new Set(patch.tiles)
    const selectedCells=member&&new Set([...member].map(t=>Math.floor(t.x/grid.dx)+','+Math.floor(t.y/grid.dy)))
    const extent=Math.max(.001,Math.abs(stats.min-stats.mean),Math.abs(stats.max-stats.mean))
    const deviation=instrument==='uniformity'&&representation!=='concentration'
    for(const {el,c} of mesh){
      const valid=c.inside&&Number.isFinite(c.tds)
      let fill='#b9c3b2'
      if(valid){
        fill=deviation?meanColour(c.tds-stats.mean,scale==='relative'?extent:Math.max(extent,stats.mean*.2,1)):
          shade(c.tds,scale==='relative'?grid.min:0,scale==='relative'?grid.max:Math.max(1000,Math.ceil(grid.max/500)*500))
        if(instrument==='zoning'){
          const zone=zoneIndex(c.tds,levels);fill=highlight===null||zone===highlight?zones[zone]:'#c0cbbd'
        } else if(instrument==='hotspots'){
          fill=c.tds>cut?(selectedCells?.has(c.i+','+c.j)?'#ce682d':'#aa8764'):'#aebcaf'
        } else if(instrument==='uniformity'&&highlight!==null){
          const d=graphNames.uniformity[chart]==='Deviation distribution'
          if(typeof highlight==='number'&&(d?devBins.index(c.tds-stats.mean):bins.index(c.tds))!==highlight)fill='#bec8b9'
          if(Array.isArray(highlight)&&(c.tds<highlight[0]||c.tds>highlight[1]))fill='#bec8b9'
        } else if(regionMode()){
          const i=regions.findIndex(r=>r&&c.x>=r.x0&&c.x<=r.x1&&c.y>=r.y0&&c.y<=r.y1)
          if(i>=0&&(highlight===null||highlight===i))fill=regionColours[i]
          if(instrument==='index'&&focusRank!==null)fill=c.tds>=focusRank?'#c36b37':'#bfcabd'
        }
      }
      el.setAttribute('fill',fill);el.setAttribute('stroke',fill)
      if(!c.inside)el.style.visibility='hidden'
      else el.style.visibility=''
    }
  }
  function plane(v,i,editable=true){
    const value=clamp(v,...range)
    const outline=boundary().map(p=>at(p.x,p.y,value))
    const contour=contourSegments(grid,v,field.method).map(([a,b])=>path(at(a.x,a.y,value),at(b.x,b.y,value))).join('')
    const [x,y]=at(field.width, i===1?0:field.height,value)
    return `${view.camera3d?`<polygon class="fa-plane" points="${polygon(outline)}"/>`:''}
      <path class="fa-contour" d="${contour}"/>
      ${editable&&view.camera3d?`<g class="fa-handle" data-plane="${i}" tabindex="0" role="slider" aria-label="${i===1?'Upper':'Lower'} concentration boundary" aria-valuenow="${v}" aria-valuemin="${range[0]}" aria-valuemax="${range[1]}"><circle cx="${x}" cy="${y}" r="13"/><text x="${x}" y="${y+4}" text-anchor="middle">${instrument==='hotspots'?'T':i+1}</text></g>`:''}`
  }
  function overlay(){
    let markup=''
    if(instrument==='uniformity'&&reference)markup=plane(stats.mean,0,false)
    if(instrument==='zoning')markup=plane(levels[0],0)+plane(levels[1],1)
    if(instrument==='hotspots'){
      markup=plane(cut,0)
      groups.forEach((g,i)=>{
        const trace=g.boundary.map(([a,b])=>path(where({x:a[0],y:a[1]}),where({x:b[0],y:b[1]}))).join('')
        const [x,y]=where(g.centroid)
        markup+=`<path class="fa-patch-edge ${i===(highlight??selected)?'active':''}" d="${trace}"/><g class="fa-handle" data-patch="${i}" tabindex="0" role="button" aria-label="Patch ${i+1}"><circle cx="${x}" cy="${y}" r="10"/><text x="${x}" y="${y+4}" text-anchor="middle">${i+1}</text></g>`
      })
    }
    if(regionMode()){
      markup+=regions.map((r,i)=>r?`<polygon class="fa-region" clip-path="url(#sp-survey-boundary)" points="${polygon([[r.x0,r.y0],[r.x1,r.y0],[r.x1,r.y1],[r.x0,r.y1]].map(([x,y])=>at(x,y,grid.min)))}" stroke="${regionColours[i]}" fill="${regionColours[i]}"/>`:'').join('')
      if(instrument==='index'&&columns){
        markup+=tiles.filter((t,i)=>Number.isFinite(t.tds)&&i%6===0&&(!regions[0]||inside(regions[0],t))).map(t=>{
          const box=[[t.x0,t.y0],[t.x1,t.y0],[t.x1,t.y1],[t.x0,t.y1]].map(([x,y])=>at(x,y,view.camera3d?t.tds:grid.min))
          const base=at(t.x,t.y,grid.min),top=where(t)
          return `<path class="fa-column" d="${path(base,top)}"/><polygon class="fa-column-cap" points="${polygon(box)}"/>`
        }).join('')
      }
    }
    board.querySelector('.sp-lens-geometry').innerHTML=markup
  }
  const inside=(r,p)=>p.x>=r.x0&&p.x<=r.x1&&p.y>=r.y0&&p.y<=r.y1
  const share=a=>fmt(100*a/fieldArea,1)+'%'
  const groupAreas=()=>zoneAreas(tiles,levels)
  const regional=()=>regions.map(r=>r&&weightedStats(tiles,r))
  const graphPaths=['M3 20h18M5 18v-5h3v5m2 0V7h3v11m2 0v-8h3v8','M3 12h4m10 0h4M3 8v8m18-8v8M7 7h10v10H7zM12 7v10','M3 17h18M4 14c4 0 4-8 8-8s4 8 8 8']
  const graphLabels={uniformity:['Distribution','Box plot','Deviations'],zoning:['Zone area','Cumulative','Threshold'],hotspots:['Patch areas','Mean TDS','Threshold'],index:['Contribution'],comparison:['Region means']}
  function launchers(){
    return `<div class="fa-launchers" role="group" aria-label="Open a graph">${graphLabels[instrument].map((name,i)=>btn('graph-'+i,
      `<svg aria-hidden="true" viewBox="0 0 24 24"><path d="${graphPaths[instrument==='uniformity'?i:i===0&&instrument!=='index'?0:2]}"/></svg><span>${name}</span>`,
      `aria-expanded="${chart===i}" title="${graphNames[instrument][i]}"`)).join('')}</div>`
  }
  const stat=(label,value,unit='')=>`<div><dd>${value}<small>${unit}</small></dd><dt>${label}</dt></div>`
  const hero=(value,unit,label,description='')=>`<div class="fa-hero"><strong>${value}<small>${unit}</small></strong><span>${label}</span>${description?`<p>${description}</p>`:''}</div>`
  const facts=(...items)=>`<dl class="fa-facts">${items.join('')}</dl>`
  const controls=(body)=>`<div class="fa-result-actions">${body}</div>`
  const meter=(label,ratio)=>`<div class="fa-meter"><span>${label}</span><b>${Number.isFinite(ratio)?fmt(ratio*100,1)+'%':'—'}</b><i style="--fill:${clamp(ratio??0,0,1)*100}%"></i></div>`
  function readout(){
    const el=q('.fa-result')
    let content=''
    if(instrument==='uniformity'){
      const cv=stats.mean?stats.sd/stats.mean*100:null, span=stats.max-stats.min
      const meanPosition=span?clamp((stats.mean-stats.min)/span,0,1)*100:50
      const states=[['concentration','Concentration','Measured-scale estimated concentration'],['deviation','Δ ppm','Deviation from mean in ppm'],['percent','Δ %','Percentage deviation from mean']]
      content=hero(fmt(cv,3),cv===null?'':'%','Coefficient of variation',cv===null?'Undefined at zero mean.':'Estimated spatial variation relative to the mean.')+
        facts(stat('Spatial mean',fmt(stats.mean),'ppm'),stat('Standard deviation',fmt(stats.sd,3),'ppm'))+
        `<div class="fa-concentration-range" aria-label="Estimated concentration range ${fmt(stats.min)} to ${fmt(stats.max)} ppm, mean ${fmt(stats.mean)} ppm">
          <div><b>${fmt(stats.min)}</b><b>${fmt(stats.max)} <small>ppm</small></b></div>
          <div class="fa-range-track" style="--mean:${meanPosition}%"><i title="Spatial mean"></i></div>
          <div><small>Estimated span</small><b>${fmt(span,3)} ppm</b></div>
        </div>
        <div class="fa-represent" role="group" aria-label="Surface representation"><i class="fa-segment-indicator" data-state="${representation}" aria-hidden="true"></i>${states.map(([id,text,name])=>btn('represent-'+id,text,`aria-label="${name}" title="${name}" aria-pressed="${representation===id}" ${id==='percent'&&!stats.mean?'disabled':''}`)).join('')}</div>
        ${btn('reference','<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m3 12 9-5 9 5-9 5z"/></svg><span>Mean reference plane</span><i aria-hidden="true"></i>',`class="fa-reference" role="switch" aria-label="Mean reference plane" aria-checked="${reference}"`)}`
    }else if(instrument==='zoning'){
      const names=['Lower','Middle','Upper'], areas=groupAreas()
      content=hero(share(areas[2]),'','Field in the upper zone')+
        `<div class="fa-zone-bar" aria-hidden="true">${areas.map((a,i)=>`<i style="flex:${a};background:${zones[i]}"></i>`).join('')}<i style="flex:${Math.max(0,fieldArea-areas.reduce((s,a)=>s+a,0))};background:#c6cec2"></i></div>
        <div class="fa-zone-key">${areas.map((a,i)=>btn('zone-'+i,`<b>${share(a)}</b><span>${names[i]}</span><small>${fmt(a)} m²</small>`,`style="--zone:${zones[i]}" aria-pressed="${highlight===i}"`)).join('')}</div>`+
        controls(btn('levels','Set both boundaries'))
    }else if(instrument==='hotspots'){
      const p=groups[selected]
      const thumbnail=(g,i)=>{
        const x0=Math.min(...g.tiles.map(t=>t.x0)),x1=Math.max(...g.tiles.map(t=>t.x1))
        const y0=Math.min(...g.tiles.map(t=>t.y0)),y1=Math.max(...g.tiles.map(t=>t.y1))
        const k=22/Math.max(x1-x0,y1-y0)
        const d=g.boundary.map(([a,b])=>path([(a[0]-x0)*k+3,(a[1]-y0)*k+3],[(b[0]-x0)*k+3,(b[1]-y0)*k+3])).join('')
        return btn('patch-choice-'+i,`<svg viewBox="0 0 29 29" aria-hidden="true"><path d="${d}"/></svg><span>${i+1}</span>`,`aria-pressed="${i===selected}" aria-label="Select patch ${i+1}"`)
      }
      const start=Math.max(0,Math.min(selected-2,groups.length-5))
      content=hero(groups.length,'',groups.length===1?'Connected patch':'Connected patches',`Above ${fmt(cut)} ppm`)+
        (p?`<div class="fa-patch-choices">${groups.slice(start,start+5).map((g,i)=>thumbnail(g,start+i)).join('')}</div>`+
          facts(stat('Selected area',fmt(p.area),'m²'),stat('Perimeter',fmt(p.perimeter),'m'),stat('Compactness',fmt(p.compactness,3)),stat('Field share',share(p.area)))+
          `<p class="fa-plain">Mean / max <b>${fmt(p.mean)} / ${fmt(p.max)} ppm</b><br>Centroid <b>(${fmt(p.centroid.x)}, ${fmt(p.centroid.y)}) m</b></p>`:'')+
        controls(btn('levels','Set threshold'))
    }else{
      const [a,b]=regional()
      const actions=btn('draw','Draw region')+(instrument==='comparison'?btn('slot-a','Region A',`aria-pressed="${slot===0}"`)+btn('slot-b','Region B',`aria-pressed="${slot===1}"`):'')+btn('clear','Clear')
      if(instrument==='index'){
        const value=a?a.mean*a.area:summary.totalIndex
        content=hero(fmt(value,1),'ppm·m²',a?'Selected concentration-area index':'Whole-field concentration-area index')+
          `<div class="fa-meters">${meter('Surveyed area share',(a?.area??stats.area)/fieldArea)}${meter('Concentration index share',summary.totalIndex?value/summary.totalIndex:null)}</div>`+
          facts(stat('Spatial mean',fmt(a?.mean??stats.mean),'ppm'),stat('Difference from field',fmt(a?a.mean-stats.mean:0),'ppm'))+
          controls(actions+btn('columns',columns?'Hide integration grid':'Integration grid'))
      }else{
        const delta=a&&b?a.mean-b.mean:null
        content=`<div class="${delta>0?'fa-positive':delta<0?'fa-negative':''}">${hero(delta===null?'—':(delta>0?'+':'')+fmt(delta),delta===null?'':'ppm','Mean difference · A − B',delta===null?'Draw two regions on the field.':'Weighted by the area of each region.')}</div>`+
          facts(stat('Region A',fmt(a?.mean),'ppm'),stat('Region B',fmt(b?.mean),'ppm'))+controls(actions)
      }
    }
    el.innerHTML=`<div class="fa-editorial" data-instrument="${instrument}">${content}${launchers()}</div>`
  }

  function bars(items,title,kind){
    const max=Math.max(.001,...items.map(t=>t.value))
    return `<h2>${title}</h2><div class="fa-hist">${items.map((t,i)=>`<button style="--bar:${100*t.value/max}%;--fill:${t.colour}" data-linked="${kind}" data-index="${i}" title="${esc(t.name)}" aria-label="${esc(t.name)}"><i></i></button>`).join('')}</div><p data-graph-note>Focus a bar to locate its area on the field.</p>`
  }
  function plot(points,xLabel,yLabel,type){
    const d=points.filter(p=>p[1]!==null).map(([x,y])=>[38+282*x,132-105*y].join(',')).join(' ')
    return `<svg viewBox="0 0 338 164" data-plot="${type}" role="img" aria-label="${yLabel} vs ${xLabel}"><path class="fa-axis" d="M38 23v109h282"/><text x="37" y="16">${yLabel}</text><text x="320" y="154" text-anchor="end">${xLabel}</text><polyline class="fa-series" points="${d}"/></svg><p data-graph-note>${type==='index'?'Move along the curve to locate contributing area.':'Click to set a concentration boundary.'}</p>`
  }
  function detail(){
    const panel=q('.fa-detail')
    panel.hidden=chart===null;root.classList.toggle('fa-split',chart!==null)
    if(chart===null)return
    let markup=''
    if(instrument==='uniformity'&&chart===1){
      const x=v=>28+282*(v-stats.min)/Math.max(.001,stats.max-stats.min), [a,b,m,c,d]=quartiles.map(x)
      markup=`<svg viewBox="0 0 338 91" role="img" aria-label="Area-weighted box plot"><path class="fa-axis" d="M${a} 45H${d}M${a} 34v22M${d} 34v22"/><rect x="${b}" width="${Math.max(1,c-b)}" y="27" height="36" fill="#b5d4c3"/><path d="M${m} 27v36" stroke="#215440" stroke-width="3"/></svg><p>Q1 ${fmt(quartiles[1])} · Median ${fmt(quartiles[2])} · Q3 ${fmt(quartiles[3])} ppm</p>${btn('middle-half','Highlight interquartile band')}`
    }else if(instrument==='uniformity'){
      const source=chart===2?devBins:bins
      markup=bars(source.bins.map(b=>({value:b.area,colour:chart===2?meanColour((b.min+b.max)/2,Math.max(.001,stats.max-stats.min)):shade((b.min+b.max)/2,stats.min,stats.max),name:`${fmt(b.min)}–${fmt(b.max)} ppm · ${fmt(b.area)} m²`})),chart===2?'Deviation from mean':'Estimated area by concentration','bin')
    }else if(instrument==='zoning'&&chart===0){
      markup=bars(groupAreas().map((value,i)=>({value,colour:zones[i],name:`${['Lower','Middle','Upper'][i]} · ${share(value)} · ${fmt(value)} m²`})),'Zone areas','zone')
    }else if(instrument==='hotspots'&&chart<2){
      markup=groups.length?bars(groups.slice(0,12).map((g,i)=>({value:chart===0?g.area:g.mean,colour:'#bd663a',name:`Patch ${i+1} · ${chart===0?fmt(g.area)+' m²':fmt(g.mean)+' ppm'}`})),'Largest patches','patch'):'<p>No patches at this threshold.</p>'
    }else if(instrument==='index'){
      markup=summary.totalIndex?plot([[0,0],...summary.curve.map(p=>[p.area,p.index])],'Cumulative area (0–100%)','Index share (0–100%)','index'):'<p>The field index is zero, so contribution shares are undefined.</p>'
    }else if(instrument==='comparison'){
      const rs=regional()
      markup=rs[0]||rs[1]?bars([0,1].map(i=>({value:rs[i]?.mean??0,colour:regionColours[i],name:`Region ${i?'B':'A'} · ${fmt(rs[i]?.mean)} ppm`})),'Area-weighted means','region'):'<p>Draw a region to compare its mean.</p>'
    }else{
      markup=plot(curve.map((r,i)=>[i/(curve.length-1),(instrument==='zoning'&&chart===1?r.below:r.above)/100]),
        `${fmt(range[0])}–${fmt(range[1])} ppm`,'Share of field (0–100%)','threshold')
    }
    panel.innerHTML=`<div class="fa-graph-head"><label>Graph <select data-graph-kind>${graphNames[instrument].map((name,i)=>`<option value="${i}" ${chart===i?'selected':''}>${name}</option>`).join('')}</select></label>${btn('chart','×','aria-label="Close graph"')}</div>${markup}`
  }
  function draw(refreshChart=true){
    if(!board)return
    if(instrument==='hotspots'){
      groups=thresholdPatches(tiles,cut).map(patchGeometry)
      selected=clamp(selected,0,Math.max(0,groups.length-1))
    }
    paint();overlay();readout()
    if(refreshChart)detail()
    for(const [name,active] of [['2d',!view.camera3d],['3d',view.camera3d]])q(`[data-fa="${name}"]`).setAttribute('aria-pressed',String(active))
  }
  function popup(name,trigger){
    if(help===name&&trigger){close();return}
    help=name;opener=trigger??opener
    const box=q('.fa-pop');box.hidden=false;box.dataset.kind=name
    const formulas={
      uniformity:`μ = Σ AᵢCᵢ / Σ Aᵢ. σ is the area-weighted standard deviation. CV = 100σ/μ${stats.mean?' = '+fmt(stats.sd/stats.mean*100,3)+'%':' and is undefined at zero mean'}. Signed deviation shows which side of the mean each location lies on.`,
      zoning:'Tiles are grouped by two user-chosen boundaries. Values equal to a boundary belong to the lower adjacent zone. Percentages use total surveyed area, including any unsupported area.',
      hotspots:`Tiles above the threshold form a patch when they share an edge. Perimeter sums exposed edges; Q = 4πA/P². The perimeter and compactness depend on grid resolution. ${groups[selected]?`Mean / maximum ${fmt(groups[selected].mean)} / ${fmt(groups[selected].max)} ppm. Centroid (${fmt(groups[selected].centroid.x)}, ${fmt(groups[selected].centroid.y)}) m.`:''}`,
      index:'The concentration-area index is Σ AᵢCᵢ in ppm·m². A selected region contributes its clipped area × its weighted mean. The curve orders tiles from highest to lowest concentration.',
      comparison:'A − B compares the area-weighted means of two regions drawn on this same reconstructed field.'
    }
    const body=name==='levels'?(instrument==='zoning'?levels:[cut]).map((v,i)=>`<label>${instrument==='zoning'?(i?'Upper':'Lower'):'Threshold'} <input type="number" min="${range[0]}" max="${range[1]}" step="any" data-level="${i}" value="${v}"> ppm</label>`).join(''):
      name==='options'?`<p>${esc(field.method)} interpolation · ${grid.measuredCount} sample locations</p><p>${fmt(stats.area)} of ${fmt(fieldArea)} m² supported. The surface describes the interpolation; sparse sampling limits spatial detail.</p>${btn('scale',scale==='absolute'?'Use relative contrast':'Use absolute scale')}<p><a href="#spatial">Change dataset or interpolation</a></p>`:
      `<p>${formulas[instrument]}</p>`
    box.innerHTML=`<header><strong>${name==='levels'?'Concentration boundaries':name==='options'?'View options':label()+' maths'}</strong>${btn('close','Close')}</header>${body}`
    if(trigger)box.querySelector('button').focus()
  }
  function close(){
    if(!help)return
    help='';q('.fa-pop').hidden=true
    if(opener?.isConnected)opener.focus()
  }
  function setBoundary(i,value){
    if(!Number.isFinite(value))return
    value=clamp(value,...range)
    if(instrument==='hotspots')cut=value
    else {levels[i]=i===0?Math.min(value,levels[1]):Math.max(value,levels[0]);rememberManagementBounds(grid,levels)}
    draw()
  }
  function pointer(e){
    const m=board.getScreenCTM()?.inverse()
    return m?new DOMPoint(e.clientX,e.clientY).matrixTransform(m):null
  }
  function move(e){
    if(!drag||!board)return
    const dx=e.clientX-drag.x,dy=e.clientY-drag.y
    if(drag.kind==='plane'){
      setBoundary(drag.i,drag.value-dy*(range[1]-range[0])/(board.getBoundingClientRect().height*.55))
    }else if(drag.kind==='region'){
      const p=pointer(e);if(!p)return
      const w=project.flatInverse(p.x,p.y)
      const x=clamp(w.x,0,field.width),y=clamp(w.y,0,field.height)
      regions[slot]={x0:Math.min(x,drag.point.x),x1:Math.max(x,drag.point.x),y0:Math.min(y,drag.point.y),y1:Math.max(y,drag.point.y)}
      draw()
    }else if(Math.abs(dx)+Math.abs(dy)>2){
      if(drag.pan){view.panX=clamp(view.panX+dx,-230,230);view.panY=clamp(view.panY+dy,-130,130)}
      else{view.yaw+=dx*.009;view.pitch=clamp(view.pitch-dy*.008,.22,1.23)}
      drag.x=e.clientX;drag.y=e.clientY;rebuild();draw(false)
    }
  }
  on('pointerdown',e=>{
    if(!board||e.button!==0||!e.target.closest('.sp-field')||e.target.closest('[data-patch]'))return
    const handle=e.target.closest('[data-plane]')
    const base={x:e.clientX,y:e.clientY}
    if(handle){const i=Number(handle.dataset.plane);drag={...base,kind:'plane',i,value:instrument==='hotspots'?cut:levels[i]}}
    else if(regionMode()&&!view.camera3d){
      const p=pointer(e);if(!p)return
      const w=project.flatInverse(p.x,p.y)
      drag={...base,kind:'region',point:{x:clamp(w.x,0,field.width),y:clamp(w.y,0,field.height)}}
    }else if(view.camera3d)drag={...base,kind:'camera',pan:e.shiftKey}
    if(drag)root.setPointerCapture(e.pointerId)
  })
  on('pointermove',e=>{
    if(drag){cancelAnimationFrame(frame);frame=requestAnimationFrame(()=>move(e));return}
    const el=e.target.closest('[data-plot="index"]')
    if(!el)return
    const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(el.getScreenCTM().inverse())
    const fraction=clamp((p.x-38)/282,0,1)
    const first=summary.curve.find(t=>t.area>=fraction)
    const t=first&&summary.curve.findLast(t=>t.tile.tds===first.tile.tds)
    focusRank=fraction===0?Infinity:t?.tile.tds??null
    const note=q('[data-graph-note]')
    note.textContent=t&&fraction>0?`Top ${fmt(100*t.area,1)}% of supported area contributes ${fmt(100*t.index,1)}% of the index.`:'No area selected.'
    paint()
  })
  on('pointerup',e=>{if(!drag)return;cancelAnimationFrame(frame);move(e);drag=null})
  on('pointercancel',()=>{cancelAnimationFrame(frame);drag=null})
  function linked(e){
    const target=e.target.closest('[data-linked]')
    if(!target)return
    highlight=Number(target.dataset.index)
    const note=q('[data-graph-note]');if(note)note.textContent=target.getAttribute('aria-label')
    paint();overlay()
  }
  on('pointerover',linked);on('focusin',linked)
  on('pointerout',e=>{
    if(e.target.closest('[data-linked],[data-plot="index"]')&&!e.relatedTarget?.closest?.('[data-linked],[data-plot="index"]')){
      highlight=null;focusRank=null;paint();if(instrument==='hotspots')overlay()
    }
  })
  on('wheel',e=>{
    if(!board||!view.camera3d||!e.target.closest('.sp-field'))return
    e.preventDefault();view.zoom=clamp(view.zoom*Math.exp(-e.deltaY*.002),.5,1.45);rebuild();draw(false)
  },{passive:false})
  on('change',e=>{
    if(e.target.matches('[data-level]')&&e.target.value!==''){
      const i=Number(e.target.dataset.level);setBoundary(i,Number(e.target.value));e.target.value=instrument==='hotspots'?cut:levels[i]
    }
    if(e.target.matches('[data-graph-kind]')){chart=Number(e.target.value);highlight=null;focusRank=null;paint();overlay();detail();q('[data-graph-kind]').focus()}
  })
  on('keydown',e=>{
    if(e.key==='Escape'){if(help)close();else if(chart!==null){chart=null;highlight=null;focusRank=null;draw();q('.fa-launchers button')?.focus()}return}
    const patch=e.target.closest('[data-patch]')
    if(patch&&['Enter',' '].includes(e.key)){e.preventDefault();selected=Number(patch.dataset.patch);draw(false);q(`[data-patch="${selected}"]`)?.focus();return}
    const handle=e.target.closest('[data-plane]')
    if(!handle||!['ArrowUp','ArrowDown'].includes(e.key))return
    e.preventDefault()
    const i=Number(handle.dataset.plane)
    setBoundary(i,(instrument==='hotspots'?cut:levels[i])+(e.key==='ArrowUp'?1:-1)*(range[1]-range[0])/60)
    q(`[data-plane="${i}"]`)?.focus()
  })
  on('click',e=>{
    if(!board)return
    const trigger=e.target.closest('[data-fa]'),action=trigger?.dataset.fa
    const patch=e.target.closest('[data-patch]')
    const plotNode=e.target.closest('[data-plot="threshold"]')
    if(patch){selected=Number(patch.dataset.patch);draw(false);return}
    if(plotNode){
      const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(plotNode.getScreenCTM().inverse())
      setBoundary(0,range[0]+clamp((p.x-38)/282,0,1)*(range[1]-range[0]));return
    }
    if(action?.startsWith('tool-')){
      instrument=action.slice(5);chart=null;highlight=null;focusRank=null;selected=0;close()
      if(instrument==='index')slot=0
      root.querySelectorAll('.fa-island button').forEach(b=>b.setAttribute('aria-pressed',String(b===trigger)))
      rebuild();draw();if(!reduced.matches)board.animate([{opacity:.6},{opacity:1}],220)
    }else if(['math','levels','options'].includes(action))popup(action,trigger)
    else if(action==='close')close()
    else if(action==='chart'||action?.startsWith('graph-')){const i=action==='chart'?chart:Number(action.slice(6));chart=chart===i?null:i;highlight=null;focusRank=null;draw();q('[data-fa=graph-'+i+']')?.focus()}
    else if(action?.startsWith('patch-choice-')){selected=Number(action.slice(13));draw(false);q('[data-fa='+action+']')?.focus()}
    else if(action==='middle-half'){highlight=[quartiles[1],quartiles[3]];paint()}
    else if(action==='scale'){scale=scale==='absolute'?'relative':'absolute';rebuild();draw();popup('options')}
    else if(action?.startsWith('represent-')){
      const previous=q('.fa-segment-indicator')?.getBoundingClientRect()
      representation=action.slice(10)
      rebuild();draw();q('[data-fa='+action+']')?.focus();if(!reduced.matches){
        board.animate([{opacity:.67},{opacity:1}],200)
        const indicator=q('.fa-segment-indicator')
        if(previous&&indicator){const next=indicator.getBoundingClientRect();indicator.animate([{transform:'translateX('+(previous.left-next.left)+'px) scaleX('+(previous.width/next.width)+')'},{transform:'none'}],{duration:210,easing:'ease-out'})}
      }
    }else if(action==='reference'){reference=!reference;overlay();readout();q('[data-fa=reference]').focus()}
    else if(action?.startsWith('zone-')){const i=Number(action.slice(5));highlight=highlight===i?null:i;paint();readout();q(`[data-fa="${action}"]`).focus()}
    else if(action==='columns'){columns=!columns;overlay();readout();q('[data-fa=columns]').focus()}
    else if(action==='clear'){regions=[];draw()}
    else if(['2d','3d','reset','draw','slot-a','slot-b'].includes(action)){
      if(action==='reset')view={...home}
      else view.camera3d=action==='3d'
      if(action==='slot-a'||action==='slot-b')slot=action==='slot-a'?0:1
      rebuild();draw()
    }else if(help&&!e.target.closest('.fa-pop'))close()
  })
  changeMode=value=>{if(demo!==value){demo=value;load()}}
  cleanup=()=>{cancelAnimationFrame(frame);abort.abort()}
  load()
}
