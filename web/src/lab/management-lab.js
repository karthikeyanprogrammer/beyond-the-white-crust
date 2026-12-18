import { Chart,BarController,BarElement,CategoryScale,LinearScale,Tooltip } from 'chart.js'
import { spatialStartingState } from './spatial-lab.js'
import { terrain,projection,shade,escapeText as esc } from './spatial-graphics.js'
import { fieldEstimator,integrationTiles,weightedStats } from './field-instruments.js'
import { readFields } from './spatial-model.js'
import { managementZones,surveyCandidates,managementActions,conditionFields,matchedSurveyChanges } from './management-model.js'
import './management.css'
Chart.register(BarController,BarElement,CategoryScale,LinearScale,Tooltip)

const modes=[[2,'Treatments','M12 3C9 8 6 11 6 15a6 6 0 0 0 12 0c0-4-3-7-6-12z'],[3,'Follow-up','M12 4v16M4 12h16M7 7h10v10H7z']]
const icons=['M12 3C8 10 6 12 6 15a6 6 0 0 0 12 0c0-3-2-5-6-12z','M3 6h8v10h9m-3-3 3 3-3 3','M3 16h18M4 12l4-3 4 3 4-3 4 3','M4 5h10v6h6m-3 2v2m3-2v3']
const names=['Lower','Intermediate','Higher'], palette=['#177581','#c18a36','#b95236']
const sources=[
 ['FAO · Management of Salt Affected Soils','https://www.fao.org/soils-portal/soil-management/management-of-some-problem-soils/salt-affected-soils/more-information-on-salt-affect'],
 ['FAO · Management practices for saline water','https://www.fao.org/4/t0667e/t0667e0b.htm'],
 ['Utah State University Extension · Managing Saline and Sodic Soils','https://extension.usu.edu/irrigation/research/managing-saline-and-sodic-soils']
]
const number=new Intl.NumberFormat('en-IN',{maximumFractionDigits:2})
const fmt=v=>Number.isFinite(v)?number.format(v):'—'
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n))
const button=(id,label,attrs='')=>`<button type="button" data-fm="${id}" ${attrs}>${label}</button>`
let cleanup, changeMode
export function unmountManagement(){cleanup?.();cleanup=changeMode=undefined}
export function setManagementMode(demo){changeMode?.(demo)}

export function mountManagement(root,demo){
  const abort=new AbortController(),q=s=>root.querySelector(s)
  const on=(type,fn,options={})=>root.addEventListener(type,fn,{...options,signal:abort.signal})
  let field,grid,estimate,model,stats,home,view,board,projectionAt,mesh,points
  let mode,zone,hover,strategy,candidates,picks,plot,chart,drag,skipClick,conditions={},scope='field',changes=[],showHistory=false
  function zoneAnchor(i){
    const cells=grid.supported.filter(c=>model.classify(c.tds)===i)
    if(!cells.length)return null
    const x=cells.reduce((s,c)=>s+c.x,0)/cells.length,y=cells.reduce((s,c)=>s+c.y,0)/cells.length
    return cells.reduce((a,b)=>Math.hypot(a.x-x,a.y-y)<=Math.hypot(b.x-x,b.y-y)?a:b)
  }
  function cards(){
    if(mode===3){
      if(showHistory)return changes.slice(0,4).map((p,i)=>({id:'h'+i,p,title:'Compare with previous survey',sub:p.label??'Matched sampling location',
        value:(p.change>0?'+':'')+fmt(p.change)+' ppm',accent:p.change>0?'#b95236':'#177581',
        why:'Both surveys contain a reading at this location.',summary:fmt(p.before)+' → '+fmt(p.tds)+' ppm.',
        requires:'Observed change can reflect sampling variability or changes in field conditions.'}))
      return candidates.map((p,i)=>({id:'s'+i,p,zone:null,title:strategy==='coverage'?'Measure an additional location':strategy==='higher'?'Confirm higher concentration':'Monitor zone boundary',
        sub:'Proposed location P'+(i+1),value:fmt(p.coverage)+' m to nearest sample',accent:'#a06522',
        summary:'Sample at ('+fmt(p.x)+', '+fmt(p.y)+') m.',why:'A new measurement can check the interpolated estimate.',candidate:i}))
    }
    const narrow=!model.resolved||stats.max-stats.min<=Math.max(.01,stats.mean*.01)
    const read=(scope)=>conditions[scope]??{}
    const make=(i,scope,band)=>{
      const p=i===null?grid.supported[Math.floor(grid.supported.length/2)]:zoneAnchor(i)
      if(!p)return []
      return managementActions({...read('field'),...read(scope)},band).map((entry,j)=>({
        ...entry,id:scope+'-'+j,p,zone:i,sub:i===null?'Supported field':names[i]+' relative zone',
        value:fmt(i===null?stats.area:model.zones[i].area)+' m²'
      }))
    }
    const whole=make(null,'field','whole')
    const hasFieldAction=!['0','1','2'].some(key=>Object.keys(read(key)).length)&&whole.some(item=>item.effect!==null||item.title==='Consider salt-tolerant crops')
    const entries=narrow||hasFieldAction?whole:[2,1,0].filter(i=>model.zones[i].area)
      .map(i=>make(i,String(i),['lower','intermediate','higher'][i]))
    if(narrow||hasFieldAction)return entries
      .sort((a,b)=>Number(b.effect===0)-Number(a.effect===0)).slice(0,4)
    const primary=entries.flatMap(group=>group.slice(0,1))
    const extras=entries.flatMap(group=>group.slice(1)).filter(item=>!primary.some(p=>p.title===item.title))
    return [...primary,...extras].slice(0,4)
  }
  function callouts(){
    const host=q('.fm-callouts')
    currentCards=cards()
    host.innerHTML=currentCards.map((c,i)=>`<article class="fm-callout" data-card="${i}" style="--accent:${c.accent}">
      <button type="button" data-fm="call-${i}" aria-expanded="${expanded===c.id}"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="${icons[c.effect]??modes.find(m=>m[0]===mode)[2]}"/></svg><strong>${esc(c.title)}</strong><span aria-hidden="true">${expanded===c.id?'−':'↗'}</span></button>
      <p class="fm-summary">${esc(c.summary)}</p><small>${esc(c.value)} · ${esc(c.sub)}</small>
      ${expanded===c.id?`<div class="fm-expanded"><p><b>Why</b> ${esc(c.why)}</p>
      ${c.requires?`<p><b>${mode===2?'Conditions':'Context'}</b> ${esc(c.requires)}</p>`:''}
      ${c.candidate!==undefined?button('candidate-'+c.candidate,picks.includes(c.p)?'Remove from plan':'Add to plan'):mode===2?button('mode-3','Plan comparable retesting'):''}
      </div>`:''}
    </article>`).join('')
    positionCards()
  }
  function positionCards(){
    const canvas=q('.fm-stage'),svg=q('.fm-leaders')
    const matrix=board?.getScreenCTM()
    if(!canvas||!svg||!matrix)return
    const r=canvas.getBoundingClientRect(),w=canvas.clientWidth,h=canvas.clientHeight
    const items=currentCards.map((c,i)=>{
      const pos=projected(c.p), point=new DOMPoint(...pos).matrixTransform(matrix)
      return {c,i,x:clamp(point.x-r.left,8,w-8),y:clamp(point.y-r.top,48,h-65),box:q('[data-card="'+i+'"]')}
    }).filter(a=>a.box)
    const order=[...items].sort((a,b)=>a.x-b.x)
    const ends=[]
    for(const side of [0,1]){
      const lane=order.filter((_,i)=>plot?side===0:side===0?i<Math.ceil(order.length/2):i>=Math.ceil(order.length/2)).sort((a,b)=>a.y-b.y)
      let next=58
      for(let i=0;i<lane.length;i++){
        const item=lane[i],bw=item.box.offsetWidth,bh=item.box.offsetHeight
        const rest=lane.slice(i+1).reduce((sum,a)=>sum+a.box.offsetHeight+9,0)
        const y=clamp(item.y-bh*.5,next,Math.max(next,h-64-bh-rest))
        const x=side?w-bw-12:12
        item.box.style.left=x+'px';item.box.style.top=y+'px'
        next=y+bh+9
        ends.push({...item,ex:side?x:x+bw,ey:y+Math.min(31,bh*.5)})
      }
    }
    svg.setAttribute('viewBox',`0 0 ${w} ${h}`)
    svg.innerHTML=ends.map(({c,i,x,y,ex,ey})=>`<g data-line="${i}" style="--accent:${c.accent}"><path pathLength="1" d="M${x} ${y} L${x+(ex-x)*.66} ${ey} H${ex}"/><circle cx="${x}" cy="${y}" r="4"/></g>`).join('')
    const active=mode===2&&effect!==null?ends.find(a=>a.c.id===expanded):null
    if(active){
      const {x,y}=active
      const droplets=Array.from({length:7},(_,i)=>`<circle class="fm-flow" cx="${x+(i-3)*9}" cy="${y-(effect===1?0:23)}" r="${i%3===0?3:2.5}" fill="${i%3===0&&effect!==3?'#e9b84d':'#148dc4'}" style="--delay:${i*-.18}s;--dx:${effect===1?54:0}px;--dy:${effect===1?19:50}px"/>`).join('')
      svg.insertAdjacentHTML('beforeend',effect>=2&&effect!==3?'':`<g class="fm-field-effect">${effect===1?`<path d="M${x} ${y}q30 8 57 21"/>`:''}${droplets}</g>`)
    }
  }
  let currentCards=[],expanded=null,effect=null
  const zoneColour=i=>model.resolved?palette[i]:palette[0]
  const destroyChart=()=>{chart?.destroy();chart=null}
  const modeButton=(id,label,current)=>button(id,label,`aria-pressed="${current}"`)
  function load(){
    destroyChart();board=null;expanded=null;effect=null;currentCards=[];mode=2;zone=hover=null;scope='field';showHistory=false;strategy='coverage';picks=[];plot=false;drag=null;skipClick=false
    const start=spatialStartingState(demo)
    ;({field,grid}=start)
    try{conditions=JSON.parse(localStorage.getItem('bwc.conditions.'+field.id)??'{}')}catch{conditions={}}
    changes=matchedSurveyChanges(field,readFields().find(f=>f.id===field.followUpOf))
    home={...start.view,kind:'surface',camera3d:true,zoom:Math.min(1,start.view.zoom),panX:0,panY:0,grid:false,animate:false}
    view={...home}
    root.innerHTML=`<header class="fa-heading"><h1 id="workspace-title" tabindex="-1">Field Management</h1></header>
      <section class="fa-stage fm-stage" aria-label="Field management canvas">${grid?.supported.length?`
      <div class="fa-source"><strong>${demo?'Synthetic dataset':esc(field.name)}</strong><span>${grid.measuredCount} ${demo?'demo':'measured'} locations</span></div>
      <div class="sp-controls fa-controls">${button('flat','2D')}${button('orbit','3D')}${button('reset','Reset view')}${button('why','Why?')}</div>
      <div class="fm-map"></div><svg class="fm-leaders" aria-hidden="true"></svg><div class="fm-callouts"></div><div class="fm-info"></div><div class="fm-detail" hidden></div><div class="fa-pop fm-pop" hidden></div>
      <nav class="fa-island fm-island" aria-label="Management instruments">${modes.map(([i,name,d])=>modeButton('mode-'+i,`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg><span>${name}</span>`,i===0)).join('')}</nav>
      `:`<div class="fa-empty"><h2>Start with a field survey</h2><p>Maintain current practices and check for pooling or uneven irrigation. A field survey can show where to investigate first.</p><a href="#measurement">Open Measurement Laboratory</a></div>`}</section>`
    if(!grid?.supported.length)return
    estimate=fieldEstimator(field,grid)
    const tiles=integrationTiles(field,grid,estimate)
    stats=weightedStats(tiles)
    if(!stats){q('.fm-stage').innerHTML='<div class="fa-empty"><h2>No supported concentration area</h2><a href="#spatial">Review the spatial model</a></div>';return}
    model=managementZones(grid,tiles)
    points=field.points.filter(p=>Number.isFinite(p.tds))
    view.map=true;candidates=surveyCandidates(grid,model,strategy)
    rebuild();draw()
  }
  function rebuild(){
    const map=view.map&&mode!==1
    const surface={...grid,max:Math.max(grid.max,grid.min+Math.max(2,stats.mean*.14))}
    const camera={...view,kind:map?'orbit':'surface'}
    q('.fm-map').innerHTML=terrain(field,camera,surface,[],null,()=> '#9aad95')
    board=q('.sp-field')
    board.setAttribute('aria-label','Reconstructed field. Select a cell or use the location markers.')
    projectionAt=projection(field,camera,surface).at
    mesh=[...board.querySelectorAll('[data-cell]')].map(el=>{
      const [x,y]=el.dataset.cell.split(',').map(Number)
      return {el,c:grid.cells[y*grid.columns+x]}
    })
    paint();positionCards()
  }
  const projected=p=>projectionAt(p.x,p.y,estimate(p.x,p.y)??p.tds??grid.min)
  const share=a=>fmt(model.area?100*a/model.area:0)+'%'
  function marker(p,id,label,kind,fill){
    const [x,y]=projected(p)
    return `<g class="fm-marker ${kind}" transform="translate(${x} ${y})" data-fm="${id}" role="button" tabindex="0" aria-label="${esc(label)}"><circle r="${kind==='observed'?6:8}" fill="${fill}"/><text x="12" y="4">${esc(label)}</text></g>`
  }
  function paint(){
    const active=hover??zone
    for(const {el,c} of mesh){
      const valid=c.inside&&Number.isFinite(c.tds)
      if(!valid){el.style.visibility='hidden';continue}
      const z=model.classify(c.tds)
      const fill=view.map?zoneColour(z):shade(c.tds,grid.min,grid.max)
      el.dataset.zone=z
      el.setAttribute('fill',fill);el.setAttribute('stroke',fill)
      el.style.opacity=active!==null&&z!==active?'.36':'1'
      el.classList.toggle('fm-covered',mode===2&&effect===2&&(active===null||z===active))
    }
    board.querySelector('.sp-markers').innerHTML=mode===3&&!showHistory?
      points.map((p,i)=>marker(p,'observed-'+i,p.label??'Sample '+(i+1),'observed','#164f43')).join('')+
      candidates.map((p,i)=>marker(p,'candidate-'+i,'P'+(i+1),'probe',picks.includes(p)?'#d78a38':'#f9f4dc')).join(''):''
  }
  const chartButton=()=>button('chart',plot?'Close graph':'View graph ↗')
  function draw(){
    if(!board)return
    root.dataset.instrument=String(mode)
    q('.fm-island').style.setProperty('--active',mode===2?'0':'1')
    for(const el of root.querySelectorAll('.fm-island button'))el.setAttribute('aria-pressed',String(el.dataset.fm==='mode-'+mode))
    q('[data-fm=flat]').setAttribute('aria-pressed',String(!view.camera3d))
    q('[data-fm=orbit]').setAttribute('aria-pressed',String(view.camera3d))
    const controls=mode===2?`<div class="fm-segments">${button('conditions','Field conditions')}${button('sources','Sources')}</div>`:
      `<div class="fm-segments">${showHistory?'':[['coverage','Coverage'],['higher','Higher zones'],['boundaries','Boundaries']].map(([id,label])=>modeButton('strategy-'+id,label,strategy===id)).join('')}
      ${!showHistory?button('plan','Plan follow-up survey',picks.length?'':'disabled')+chartButton():''}
      ${changes.length?modeButton('history',showHistory?'Back to sampling plan':'Compare previous survey',showHistory):''}</div>
      ${!showHistory&&!candidates.length?'<span>No locations for this strategy</span>':''}`
    q('.fm-info').innerHTML=controls
    paint();detail();callouts()
  }
  function detail(){
    destroyChart()
    const el=q('.fm-detail')
    el.hidden=mode===2||!plot
    root.classList.toggle('fm-open',!el.hidden)
    if(el.hidden)return
    const series=candidates.map((p,i)=>({label:'P'+(i+1),value:p.coverage,colour:'#177581',i}))
    el.innerHTML=`<div class="fm-chart"><header><strong>Distance to nearest sample</strong>${button('chart','×','aria-label="Close graph"')}</header><div><canvas role="img" aria-label="Calculated comparison chart"></canvas></div><small>Metres</small></div>`
    chart=new Chart(el.querySelector('canvas'),{type:'bar',data:{labels:series.map(s=>s.label),datasets:[{data:series.map(s=>s.value),backgroundColor:series.map(s=>s.colour),borderRadius:6}]},
      options:{responsive:true,maintainAspectRatio:false,animation:false,onHover:(_,items)=>{if(mode!==0)return;hover=items.length?series[items[0].index].i:null;paint()},plugins:{legend:{display:false}},scales:{y:{beginAtZero:true}}}})
  }
  function popup(name){
    const el=q('.fm-pop');el.hidden=false
    if(name==='conditions'){
      const values=conditions[scope]??{}
      el.innerHTML=`<header><strong>Field conditions</strong>${button('close','Close')}</header>
      <label>Apply observations to <select data-scope><option value="field">Whole field</option>${model.resolved&&stats.max-stats.min>Math.max(.01,stats.mean*.01)?names.map((n,i)=>`<option value="${i}" ${scope===String(i)?'selected':''}>${n} zone</option>`).join(''):''}</select></label>
      ${conditionFields.map(([key,label])=>`<label>${label}<select data-condition="${key}">${(key==='drainage'?[['','Unknown'],['adequate','Adequate'],['restricted','Restricted']]:[['','Unknown'],['yes','Yes'],['no','No']]).map(([id,text])=>`<option value="${id}" ${(values[key]??'')===id?'selected':''}>${text}</option>`).join('')}</select></label>`).join('')}`
      return
    }
    if(name==='history'){
      el.innerHTML=`<header><strong>Comparable measurements?</strong>${button('close','Close')}</header><p>Confirm that sampling and extract preparation were comparable between these surveys.</p>${button('confirm-history','Confirm and compare')}`
      return
    }
    const math=mode===3?'Coverage is the distance to the nearest existing sample.':'Guidance uses relative extract TDS and any observations you enter. A compatible test and a crop-specific range are needed to classify salinity as healthy.'
    el.innerHTML=`<header><strong>${name==='sources'?'Scientific references':name==='plan'?'Follow-up survey saved':'Evidence and interpretation'}</strong>${button('close','Close')}</header>${name==='sources'?sources.map(([title,url])=>`<a href="${url}" target="_blank" rel="noopener">${title} ↗</a>`).join(''):
      name==='plan'?'<p>The proposed locations and field geometry were saved as a separate plan.</p><button type="button" data-fm="start-plan">Open in Measurement Laboratory</button>':
      `<p>${math}</p><p>Repeat the same extract protocol before interpreting changes. Extract TDS is distinct from standard soil salinity. It cannot diagnose drainage, nutrient requirements or a treatment dose.</p>`}`
    q('[data-fm=close]').focus()
  }
  function action(id){
    if(id.startsWith('mode-')){mode=Number(id.slice(5));plot=false;hover=null;zone=null;expanded=null;effect=null;showHistory=false;if(mode===2)view.map=true;rebuild();draw()}
    else if(id.startsWith('call-')){const c=currentCards[Number(id.slice(5))];if(!c)return;expanded=expanded===c.id?null:c.id;zone=expanded?c.zone:null;effect=expanded?c.effect??null:null;draw();q('[data-fm='+id+']')?.focus()}
    else if(id.startsWith('strategy-')){strategy=id.slice(9);candidates=surveyCandidates(grid,model,strategy);picks=[];draw()}
    else if(id.startsWith('candidate-')){const p=candidates[Number(id.slice(10))];picks=picks.includes(p)?picks.filter(v=>v!==p):[...picks,p];draw()}
    else if(id==='chart'){plot=!plot;draw()}
    else if(['why','sources','conditions'].includes(id))popup(id)
    else if(id==='history'){if(showHistory){showHistory=false;expanded=null;draw()}else popup('history')}
    else if(id==='confirm-history'){showHistory=true;plot=false;expanded=null;q('.fm-pop').hidden=true;draw()}
    else if(id==='close')q('.fm-pop').hidden=true
    else if(id==='start-plan'){location.hash='measurement/follow-up'}
    else if(id==='plan'){
      try{const plans=JSON.parse(localStorage.getItem('bwc.follow-up-plans')??'[]')
      plans.push({field:field.name,id:field.id,demo,width:field.width,height:field.height,boundary:field.boundary,area:field.area,existing:points.map(({x,y})=>({x,y})),createdAt:new Date().toISOString(),points:picks.map(({x,y})=>({x,y}))})
      localStorage.setItem('bwc.follow-up-plans',JSON.stringify(plans));popup('plan')}
      catch{popup('plan');q('.fm-pop p').textContent='Storage is unavailable. The selected coordinates are still shown on the field.';q('.fm-pop strong').textContent='Plan could not be saved'}
    }else if(['flat','orbit','reset','map','surface'].includes(id)){
      if(id==='reset')view={...home,map:view.map}
      else if(id==='map'||id==='surface')view.map=id==='map'
      else view.camera3d=id==='orbit'
      rebuild();draw()
    }
  }
  on('click',e=>{
    if(!board)return
    if(skipClick){skipClick=false;return}
    const control=e.target.closest('[data-fm]')
    if(control){action(control.dataset.fm);return}
    const target=e.target.closest('[data-cell]')
    if(target&&mode===2){const i=currentCards.findIndex(c=>c.zone===Number(target.dataset.zone)||c.zone===null);if(i>=0)action('call-'+i);return}
    if(expanded&&e.target.closest('.sp-field')){zone=hover=expanded=effect=null;draw()}
  })
  on('change',e=>{
    if(e.target.matches('[data-scope]')){scope=e.target.value;popup('conditions');return}
    const key=e.target.dataset.condition
    if(!key)return
    conditions[scope]??={}
    conditions[scope][key]=e.target.value
    try{localStorage.setItem('bwc.conditions.'+field.id,JSON.stringify(conditions))}catch{}
    expanded=zone=effect=null;draw()
  })
  on('keydown',e=>{if(e.key==='Escape'&&q('.fm-pop')){if(!q('.fm-pop').hidden)q('.fm-pop').hidden=true;else if(expanded){expanded=zone=effect=null;draw()}}
    const g=e.target.closest('g[data-fm]');if(g&&['Enter',' '].includes(e.key)){e.preventDefault();action(g.dataset.fm);q('g[data-fm="'+g.dataset.fm+'"]')?.focus()}})
  on('pointerdown',e=>{if(view?.camera3d&&e.button===0&&e.target.closest('[data-plane],[data-cell],.sp-field')&&!e.target.closest('[data-fm]'))drag={x:e.clientX,y:e.clientY,pan:e.shiftKey,moved:false};skipClick=false})
  on('pointermove',e=>{
    if(!drag||!board||!e.buttons)return
    const dx=e.clientX-drag.x,dy=e.clientY-drag.y
    if(Math.abs(dx)+Math.abs(dy)<4)return
    if(!drag.moved) root.setPointerCapture(e.pointerId)
    drag={...drag,x:e.clientX,y:e.clientY,moved:true}
    if(drag.pan){view.panX=clamp(view.panX+dx,-200,200);view.panY=clamp(view.panY+dy,-100,100)}
    else{view.yaw+=dx*.008;view.pitch=clamp(view.pitch-dy*.007,.25,1.25)}
    rebuild()
  })
  on('pointerup',()=>{skipClick=Boolean(drag?.moved);drag=null})
  on('pointercancel',()=>{drag=null})
  on('wheel',e=>{if(!board||!view.camera3d||!e.target.closest('.sp-field'))return;e.preventDefault();view.zoom=clamp(view.zoom*Math.exp(-e.deltaY*.002),.5,1.35);rebuild()},{passive:false})
  const resize=new ResizeObserver(()=>positionCards());resize.observe(root);root.addEventListener('transitionend',()=>positionCards(),{signal:abort.signal})
  on('pointermove',e=>{
    if(drag||!board||!(mode===0||mode===2))return
    const card=e.target.closest('[data-card]'),cell=e.target.closest('[data-zone]')
    const next=card?currentCards[Number(card.dataset.card)]?.zone??null:cell?Number(cell.dataset.zone):null
    if(next===hover)return
    hover=next
    for(const {el} of mesh) el.style.opacity=(hover??zone)!==null&&Number(el.dataset.zone)!==(hover??zone)?'.36':'1'
    for(const box of root.querySelectorAll('[data-card]')){const z=currentCards[Number(box.dataset.card)]?.zone;const active=hover!==null&&hover===z;box.classList.toggle('fm-highlight',active);q('[data-line="'+box.dataset.card+'"]')?.classList.toggle('fm-highlight',active)}
  })
  changeMode=value=>{if(demo!==value){demo=value;load()}}
  cleanup=()=>{resize.disconnect();destroyChart();abort.abort()}
  load()
}
