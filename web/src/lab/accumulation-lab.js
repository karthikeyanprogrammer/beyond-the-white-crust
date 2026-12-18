import { withinField } from './field-geometry.js'
import { spatialStartingState } from './spatial-lab.js'
import { terrain, projection, polygon, shade, color, escapeText as esc } from './spatial-graphics.js'
import { dailyDefaults, quantities, initialAt, dailyParameters, dailyValue, temporalDomain, locationSeries, regionAt } from './temporal-field.js'
import './accumulation.css'

const key = 'bwc.daily-field.v1'
const icons = {
  play:'M8 4v16l13-8z', pause:'M8 5v14m8-14v14', restart:'M4 10a8 8 0 1 1 1 7M4 4v6h6',
  previous:'M6 5v14m13-14-10 7 10 7z', next:'M18 5v14M5 5l10 7-10 7z',
  more:'M6 12h.01M12 12h.01M18 12h.01'
}
const icon = name => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${icons[name]}"/></svg>`
const button = (action,label,content=label) => `<button type="button" data-action="${action}" aria-label="${label}" title="${label}">${content}</button>`
const format = new Intl.NumberFormat('en-IN',{maximumFractionDigits:1})
const fmt = n => n === null ? 'Undefined' : format.format(n)
const clamp = (n,min,max) => Math.max(min,Math.min(max,n))
const read = () => { try { return JSON.parse(localStorage.getItem(key)) ?? {} } catch { return {} } }
const persist = value => { try { localStorage.setItem(key,JSON.stringify(value)) } catch {} }
const limit = (value,fallback,min,max) => Number.isFinite(value) ? clamp(value,min,max) : fallback
const modeLabels = Object.entries(quantities)
const presets = [
  ['Continuous input, no removal',5,0], ['Balanced accumulation',5,.015],
  ['Stronger removal',5,.04], ['No additional input',0,.015]
]
const concepts = ['Recurrence','Arithmetic progression','Geometric series','Exponential decay','Limits and equilibrium','Space and time','Regional parameters']
let cleanup, onMode

export function unmountAccumulation() {
  cleanup?.()
  cleanup = onMode = undefined
}
export function setAccumulationMode(demo) { onMode?.(demo) }

export function mountAccumulation(root, demo) {
  const abort = new AbortController()
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  const q = selector => root.querySelector(selector)
  const listen = (type,fn,options={}) => root.addEventListener(type,fn,{...options,signal:abort.signal})
  let field, grid, camera, cameraHome, domain, board, faces, marks, reference, probe
  let cells, parameters, meshNodes, markerNodes, references, clippedCorners, outline, baseLayers, axes, day = 0, drawnDay = 0, speed = 1, running = false
  let frame, from, target, started, drag, panel = '', opener, mode = 'concentration', compare = false
  let analysis = [], selectedRegion = null, editRegions = false, concept = 0, arithmetic = false, config, saved = read()
  let lastAnalysisDay = -1, suppressClick = false
  const scenario = () => arithmetic ? { ...config,input:config.input, removal:0,regional:false } : config
  const storeKey = () => (demo ? 'demo:' : 'live:') + (demo && field.name==='Exhibition field' ? 'default' : field.id)

  function loadDataset() {
    stop()
    const start = spatialStartingState(demo)
    field = start.field
    grid = start.grid
    cameraHome = { yaw:start.view.yaw, pitch:start.view.pitch, zoom:Math.min(.84,start.view.zoom),
      panX:start.view.panX, panY:start.view.panY, camera3d:start.view.camera3d }
    camera = {...cameraHome, kind:'surface',grid:false}
    const stored = saved[storeKey()] ?? {}
    config = {
      input:limit(stored.input,dailyDefaults.input,0,1000),
      removal:limit(stored.removal,dailyDefaults.removal,0,1),
      days:Math.round(limit(stored.days,90,1,3650)), regional:stored.regional===true, zones:{}
    }
    for (const i of [0,1,2,3]) {
      const zone=stored.zones?.[i]
      if (zone) config.zones[i]={input:limit(zone.input,config.input,0,1000),removal:limit(zone.removal,config.removal,0,1)}
    }
    day = drawnDay = 0
    panel = ''
    compare = editRegions = arithmetic = false
    selectedRegion = null
    analysis = []
    mode = 'concentration'
    root.innerHTML = `<header class="ac-heading"><h1 id="workspace-title" tabindex="-1">Accumulation Modelling</h1><a class="ac-back" href="#spatial">← Back to Spatial Modelling</a></header>
      <section class="ac-canvas" aria-label="Spatiotemporal field simulation">
      ${grid ? `
      <div class="ac-source"><strong>${demo ? 'Synthetic starting distribution' : 'Measured starting distribution'}</strong>
        <span>${esc(field.name)} · ${demo ? 'Demo simulation' : 'Conditional simulation'}</span></div>
      <div class="ac-options">
        ${button('2d','2D')}${button('3d','3D')}${button('mode','Surface quantity','Concentration ▾')}
        ${button('conditions','Conditions')}${button('compare','Compare initial distribution','Compare')}${button('math','Explore the mathematics','ƒx')}
        ${button('camera','Reset camera','⤾')}
      </div>
      <div class="ac-art"></div><div class="ac-hover" role="status" hidden></div>
      <aside class="ac-analysis" aria-label="Location trajectories" hidden></aside>
      <div class="ac-key"><span data-quantity></span><div class="ac-scale"></div><div><span data-min></span><span data-max></span></div></div>
      <div class="ac-compare-note" hidden>Day 0 reference · dashed mesh</div>
      <div class="ac-help">Drag to orbit · Shift + drag to pan · Scroll to zoom · Select a location to see its trajectory</div>
      <div class="ac-pop" hidden></div>
      <div class="ac-time">
        <div class="ac-time-extra">
          ${button('restart','Restart',icon('restart'))}${button('previous','Previous day',icon('previous'))}
          ${button('next','Next day',icon('next'))}${button('horizon','Simulation horizon','Horizon')}
        </div>
        <div class="ac-time-main">
          <button type="button" class="ac-play" data-action="play" aria-label="Play" title="Play">${icon('play')}${icon('pause')}</button>
          <div class="ac-day"><span>DAY</span><strong data-day>0</strong><small data-total></small></div>
          <div class="ac-scrub"><input type="range" min="0" step="1" data-time aria-label="Simulation day"><div class="ac-ticks"></div></div>
          ${button('speed','Playback speed','1×')}${button('expand','Expand time controls',icon('more'))}
        </div>
      </div>` : `<div class="ac-empty"><h2>Start with a measured field</h2><p>Complete a survey to model how the field’s estimated TDS distribution could change over time.</p><a href="#measurement">Open Measurement Laboratory</a></div>`}
      </section>`
    if (!grid) return
    build()
    compute()
    paint(0)
  }

  function build() {
    q('.ac-art').innerHTML = terrain(field,camera,grid,[],null,()=> '#819c88')
    board = q('.sp-field')
    board.setAttribute('aria-label','Field surface. Press Enter to inspect the centre or use Tab to reach a sample.')
    const mesh = board.querySelector('.sp-mesh')
    meshNodes = [...mesh.querySelectorAll('[data-cell]')]
    cells = meshNodes.map(el => {
      const [i,j] = el.dataset.cell.split(',').map(Number)
      return grid.cells[j*grid.columns+i]
    })
    const svg = (name,attrs={}) => {
      const el=document.createElementNS('http://www.w3.org/2000/svg',name)
      Object.entries(attrs).forEach(([k,v])=>el.setAttribute(k,v))
      return el
    }
    clippedCorners=cells.map(cell=>cell.corners.map(p=>{
      if (!field.boundary || withinField(field,p.x,p.y)) return p
      let inside=0,outside=1
      for (let i=0;i<13;i++) {
        const mid=(inside+outside)/2
        if (withinField(field,cell.x+(p.x-cell.x)*mid,cell.y+(p.y-cell.y)*mid)) inside=mid
        else outside=mid
      }
      return {x:cell.x+(p.x-cell.x)*inside,y:cell.y+(p.y-cell.y)*inside}
    }))
    faces = board.querySelector('[data-plane]')
    outline = field.boundary ?? [{x:0,y:0},{x:field.width,y:0},{x:field.width,y:field.height},{x:0,y:field.height}]
    baseLayers = [...board.querySelectorAll(':scope > polygon:not([data-plane])')]
    axes = [...board.querySelectorAll('.sp-axis')]
    if (axes[1]) axes[1].querySelector('text').textContent='z · Modelled TDS (ppm)'
    probe = board.querySelector('.sp-inspect')
    reference = board.querySelector('.sp-lens-geometry')
    references = Array.from({length:12},()=>svg('path'))
    reference.replaceChildren(...references)
    marks = board.querySelector('.sp-markers')
    markerNodes = field.points.filter(p=>Number.isFinite(p.tds)).map((sample,i)=>{
      const el=svg('g',{'class':'ac-marker','tabindex':'0','role':'button','data-sample':i})
      const dot=svg('circle',{r:5,fill:color(i)})
      const text=svg('text',{x:9,y:-8})
      el.append(dot,text)
      marks.append(el)
      return {el,text,sample,start:{...sample,tds:initialAt(field,grid,sample)}}
    })
  }

  function compute() {
    const options = scenario()
    delete faces.dataset.temporal
    domain = temporalDomain(field,grid,options,mode)
    const cache=new Map()
    const params = p => {
      if (!cache.has(p)) cache.set(p,dailyParameters(field,options,p))
      return cache.get(p)
    }
    parameters = cells.map(cell=>[params(cell),...cell.corners.map(params)])
    markerNodes.forEach(m=>m.parameters=params(m.start))
    lastAnalysisDay = -1
    q('[data-time]').max = config.days
    q('[data-total]').textContent = 'of '+config.days
    q('.ac-ticks').innerHTML = [0,1,2,3].map(i=>`<span>${Math.round(config.days*i/3)}</span>`).join('')
    if (axes[1]) axes[1].querySelector('text').textContent='z · '+quantities[mode]+(mode==='daily'?' (ppm/day)':' (ppm)')
    q('[data-quantity]').textContent = quantities[mode] + (mode==='daily'?' · ppm/day':' · ppm')
    q('[data-min]').textContent = fmt(domain.min)
    q('[data-max]').textContent = fmt(domain.max)
    q('.ac-scale').classList.toggle('diverging', mode==='daily'||mode==='accumulated')
    q('[data-action=mode]').textContent = quantities[mode]+' ▾'
    q('[data-action="2d"]').setAttribute('aria-pressed',String(!camera.camera3d))
    q('[data-action="3d"]').setAttribute('aria-pressed',String(camera.camera3d))
    q('[data-action=compare]').setAttribute('aria-pressed',String(compare))
    q('.ac-compare-note').hidden=!compare
  }

  function paint(time, cameraMoved = false) {
    if (!grid) return
    drawnDay = time
    const lower=Math.floor(time), upper=Math.ceil(time), blend=time-lower
    const values=new Map()
    function value(params) {
      if (values.has(params)) return values.get(params)
      const a=dailyValue(params,lower,mode)
      const v=a===null||!blend?a:a+(dailyValue(params,upper,mode)-a)*blend
      values.set(params,v)
      return v
    }
    const map=projection(field,camera,domain)
    const extent = Math.max(domain.max, Math.abs(domain.min))
    const tint = v => {
      if (v===null) return '#c7cec5'
      if (mode!=='daily' && mode!=='accumulated') return shade(v,domain.min,domain.max)
      const amount=Math.min(1,Math.abs(v)/extent), rgb=v<0?[35,109,159]:[189,70,26]
      return 'rgb('+rgb.map((c,i)=>Math.round([236,234,215][i]*(1-amount)+c*amount)).join(',')+')'
    }
    for (let i=0;i<meshNodes.length;i++) {
      const node=meshNodes[i], cell=cells[i], [centre,...corners]=parameters[i]
      if (!cell.inside || !Number.isFinite(cell.tds)) { node.style.display='none'; continue }
      const c=value(centre)
      const vertices=clippedCorners[i].map((p,j)=>{
        const v=field.method==='nearest'?c:value(corners[j])
        return map.at(p.x,p.y,v??domain.base)
      })
      node.setAttribute('points',polygon(vertices))
      const fill=tint(c)
      node.setAttribute('fill',fill); node.setAttribute('stroke',fill)
      node.classList.toggle('ac-region',editRegions&&regionAt(field,cell)===selectedRegion)
      node.classList.toggle('ac-undefined',c===null)
    }
    const updateGround = cameraMoved || !faces.dataset.temporal
    if (updateGround) {
      faces.dataset.temporal='true'
      const ground=outline.map(p=>map.at(p.x,p.y,domain.base))
      faces.setAttribute('points',polygon(ground))
      if (camera.camera3d) {
        const depth=Math.hypot(field.width,field.height)*.075
        const foot=outline.map(p=>map.at(p.x,p.y,domain.base,depth))
        baseLayers[0]?.setAttribute('points',polygon(foot.map(([x,y])=>[x+8,y+15])))
        const order=outline.map((p,i)=>{
          const j=(i+1)%outline.length, n=outline[j]
          return {i,j,z:map.depth(p.x,p.y)+map.depth(n.x,n.y)}
        }).sort((a,b)=>a.z-b.z)
        order.forEach(({i,j},k)=>baseLayers[k+1]?.setAttribute('points',polygon([ground[i],ground[j],foot[j],foot[i]])))
      }
      const right=map.at(field.width,field.height,domain.base), left=map.at(0,field.height,domain.base)
      const top=map.at(0,0,domain.base)
      const [xAxis,...texts]=axes[0].children
      xAxis.setAttribute('d',`M${left[0]},${left[1]+24}L${right[0]},${right[1]+24}`)
      texts[0].setAttribute('x',(left[0]+right[0])/2);texts[0].setAttribute('y',(left[1]+right[1])/2+40)
      texts[1].setAttribute('x',top[0]-12);texts[1].setAttribute('y',(top[1]+left[1])/2)
      axes[1]?.setAttribute('transform',`translate(${top[0]-Number(axes[1].dataset.x??top[0])} ${top[1]-Number(axes[1].dataset.y??top[1])})`)
      if (axes[1]&&!axes[1].dataset.x) {axes[1].dataset.x=top[0];axes[1].dataset.y=top[1]}
    }
    if (cameraMoved && camera.camera3d) {
      const mesh=board.querySelector('.sp-mesh')
      mesh.append(...meshNodes.map((node,i)=>({node,depth:map.depth(cells[i].x,cells[i].y)})).sort((a,b)=>a.depth-b.depth).map(item=>item.node))
    }
    markerNodes.forEach(({el,text,sample,parameters:p})=>{
      const v=value(p)
      el.setAttribute('transform',`translate(${map.at(sample.x,sample.y,v??domain.base).join(' ')})`)
      const label=sample.label+' · '+fmt(time===0&&mode==='concentration'?sample.tds:v)
      text.textContent=label
      el.setAttribute('aria-label',label+' ppm')
    })
    reference.style.display=compare?'':'none'
    if (compare) {
      references.forEach((el,i)=>{
        const row=i<6, index=i%6
        const line = row ? grid.vertices[Math.round(index*grid.rows/5)] :
          grid.vertices.map(points=>points[Math.round(index*grid.columns/5)])
        let previous = false
        const d=line.map(p=>{
          const valid=Number.isFinite(p.tds)&&withinField(field,p.x,p.y)
          const segment=valid?`${previous?'L':'M'}${map.at(p.x,p.y,mode==='concentration'?p.tds:domain.base).join(',')}`:''
          previous=valid
          return segment
        }).join('')
        el.setAttribute('d',d)
      })
    }
    probe.innerHTML=analysis.map((p,i)=>{
      const v=dailyValue(dailyParameters(field,scenario(),p),day,mode)
      return `<circle class="ac-location" cx="${map.at(p.x,p.y,v??domain.base)[0]}" cy="${map.at(p.x,p.y,v??domain.base)[1]}" r="8" fill="${color(i)}"/>`
    }).join('')
    const counter=q('[data-day]')
    if (counter.textContent!==String(day)) {
      counter.textContent=day
      if (running&&!reduced.matches) counter.animate([{opacity:.6,transform:'translateY(2px)'},{opacity:1,transform:'translateY(0)'}],130)
    }
    q('[data-time]').value=day
    q('[data-time]').setAttribute('aria-valuetext','Day '+day+' of '+config.days)
    q('.ac-scrub').style.setProperty('--progress',100*day/config.days+'%')
    if (lastAnalysisDay!==day) { drawAnalysis();lastAnalysisDay=day }
  }

  function stop() {
    cancelAnimationFrame(frame)
    running=false
    if (q('.ac-time')) {
      q('.ac-time').classList.remove('running')
      q('.ac-play').setAttribute('aria-label','Play')
    }
  }
  function seek(n, animate=false) {
    stop()
    const selected=clamp(Math.round(n),0,config.days)
    if (!animate || reduced.matches) { day=selected; paint(day); return }
    from=drawnDay;target=selected;day=selected;started=undefined
    frame=requestAnimationFrame(t=>animateTo(t,210,false))
  }
  function animateTo(time,duration,repeat) {
    started ??=time
    const f=clamp((time-started)/duration,0,1)
    if (f===1) day=target
    paint(reduced.matches?day:from+(target-from)*f)
    if (f<1) frame=requestAnimationFrame(t=>animateTo(t,duration,repeat))
    else if (repeat && running && day<config.days) playNext()
    else stop()
  }
  function playNext() {
    from=drawnDay;target=day+1;started=undefined
    frame=requestAnimationFrame(t=>animateTo(t,Math.max(55,410/speed),true))
  }
  function togglePlay() {
    if (running) { seek(day);return }
    if (day>=config.days) seek(0)
    running=true
    q('.ac-time').classList.add('running')
    q('.ac-play').setAttribute('aria-label','Pause')
    playNext()
  }

  function pointFrom(event) {
    const marker=event.target.closest('[data-sample]')
    if (marker) return markerNodes[Number(marker.dataset.sample)]?.start
    const cell=event.target.closest('[data-cell]')
    if (cell) {
      const [i,j]=cell.dataset.cell.split(',').map(Number)
      const hit=grid.cells[j*grid.columns+i]
      if (hit?.inside && hit.tds!==null) return hit
    }
    if (!camera.camera3d && event.target.closest('.sp-field')) {
      const p=new DOMPoint(event.clientX,event.clientY).matrixTransform(board.getScreenCTM().inverse())
      const location=projection(field,camera,domain).flatInverse(p.x,p.y)
      const tds=initialAt(field,grid,location)
      if (tds!==null) return {...location,tds}
    }
    return null
  }
  function inspect(point) {
    if (!point || !Number.isFinite(point.tds)) return
    if (editRegions) {
      selectedRegion=regionAt(field,point)
      showPanel('zone')
      paint(day)
      return
    }
    if (analysis.some(p=>p.x===point.x&&p.y===point.y)) return
    if (analysis.length===3) analysis.shift()
    analysis.push({ x:point.x,y:point.y,tds:point.tds,label:point.label??`(${fmt(point.x)}, ${fmt(point.y)})` })
    root.classList.add('ac-inspecting')
    lastAnalysisDay=-1
    paint(drawnDay)
  }

  function drawAnalysis() {
    const el=q('.ac-analysis')
    el.hidden=!analysis.length
    if (!analysis.length) return
    const all=analysis.map(point=>locationSeries(field,scenario(),point))
    let max=1
    all.forEach(series=>series.forEach(v=>{max=Math.max(max,v)}))
    const x=n=>38+n/config.days*282, y=v=>134-v/max*107
    el.innerHTML=`<header><strong>Location trajectories</strong>${button('close-analysis','Close analysis','×')}</header>
    <svg viewBox="0 0 334 165" data-chart role="img" aria-label="Modelled TDS-equivalent concentration by day">
      <path d="M38 22v112h282" class="ac-chart-axis"/><text x="4" y="21">ppm</text>
      <text x="34" y="31" text-anchor="end">${fmt(max)}</text><text x="33" y="138" text-anchor="end">0</text>
      <text x="38" y="153">Day 0</text><text x="320" y="153" text-anchor="end">Day ${config.days}</text>
      <path d="M${x(day)} 22v112" class="ac-chart-cursor"/>
      ${all.map((series,i)=>`<polyline points="${series.map((v,n)=>x(n)+','+y(v)).join(' ')}" fill="none" stroke="${color(i)}" stroke-width="2.4"/><circle cx="${x(day)}" cy="${y(series[day])}" r="4" fill="${color(i)}"/>`).join('')}
    </svg>
    <ul>${analysis.map((point,i)=>{
      const p=dailyParameters(field,scenario(),point), v=dailyValue(p,day)
      return `<li style="--location:${color(i)}"><b>${esc(point.label)}</b> <small>${fmt(point.x)}, ${fmt(point.y)} m</small>
      <div>${fmt(point.tds)} → <strong>${fmt(v)} ppm</strong> · Δ ${fmt(v-point.tds)}</div>
      <small>Next day Δ ${fmt(dailyValue(p,day,'daily'))} · Equilibrium ${fmt(dailyValue(p,day,'equilibrium'))}</small>
      ${button('remove-'+i,'Remove location '+(i+1),'×')}</li>`
    }).join('')}</ul>`
  }

  function showPanel(name, trigger) {
    if (name===panel && trigger) { closePanel();return }
    if (trigger) opener=trigger
    panel=name
    const pop=q('.ac-pop')
    pop.hidden=false
    pop.dataset.panel=name
    const title={conditions:'Daily conditions',zone:'Region '+(selectedRegion+1),speed:'Playback speed',horizon:'Simulation horizon',math:'The mathematics',mode:'Surface quantity'}[name]
    let body=''
    if (name==='conditions'||name==='zone') {
      const settings=name==='zone'?(config.zones[selectedRegion]??config):config
      body=`<label>Daily input <span><input data-condition="input" type="number" min="0" max="1000" step="0.1" value="${settings.input}"> ppm/day</span></label>
      <label>Daily removal <span><input data-condition="removal" type="number" min="0" max="100" step="0.1" value="${Math.round(settings.removal*10000)/100}"> %</span></label>
      ${name==='conditions'?`<label><input type="checkbox" data-regional ${config.regional?'checked':''}> Regional conditions</label>
        <label>Illustrative preset <select data-preset><option value="">Select scenario</option>${presets.map(([label],i)=>`<option value="${i}">${label}</option>`).join('')}</select></label>
        <div class="ac-pop-actions">${button('regions',editRegions?'Finish editing regions':'Edit field regions')}${button('horizon','Horizon · '+config.days+' days')}</div>`:
        `<small>Assumptions for this quadrant. Other locations retain their configured conditions.</small>`}
      <small>Changes recalculate the scenario from Day 0 using the original spatial distribution.</small>`
    }
    if (name==='mode') body=modeLabels.map(([id,label])=>button('quantity-'+id,label)).join('')
    if (name==='speed') body=[.5,1,2,5,10].map(n=>button('rate-'+n,n+'×')).join('')
    if (name==='horizon') body=`<div class="ac-pop-actions">${[30,60,90,180,365].map(n=>button('days-'+n,n+' days')).join('')}</div><label>Custom days <input data-condition="days" type="number" min="1" max="3650" step="1" value="${config.days}"></label>`
    if (name==='math') {
      const p=analysis.at(-1)??grid.supported[Math.floor(grid.supported.length/2)]
      const local=p?dailyParameters(field,scenario(),p):null
      const substitution=local?`At (${fmt(p.x)}, ${fmt(p.y)}) m on Day ${day}: (1 − ${fmt(local.removal*100)}%)(${fmt(dailyValue(local,day))} + ${fmt(local.input)}) = ${fmt(dailyValue(local,day+1))} ppm.`:''
      const explanation=[
        'Each day combines one effective input and removal step at constant effective water volume. Locations evolve independently.',
        'With zero removal, the same input is added every day: Cₜ = C₀ + ta.',
        'If q = 1 − k, retained daily inputs contribute aq + aq² + … + aqᵗ.',
        'The original concentration term is C₀(1 − k)ᵗ. With no new input, this is the entire trajectory.',
        'Where k > 0, equilibrium is a(1 − k)/k. The difference from equilibrium is multiplied by 1 − k each day.',
        'The interpolated spatial function C(x,y) becomes C(x,y,t). Each selected location traces a different slice through time.',
        'Set input and removal for field quadrants explicitly. TDS does not determine drainage.'
      ][concept]
      body=`<label>Concept <select data-concept>${concepts.map((c,i)=>`<option value="${i}" ${i===concept?'selected':''}>${c}</option>`).join('')}</select></label>
        <strong class="ac-equation">Cₜ₊₁(x,y) = [1 − k(x,y)][Cₜ(x,y) + a(x,y)]</strong><p>${explanation}</p><p>${substitution}</p>
        ${concept===1?button('arithmetic',arithmetic?'End zero-removal preview':'Preview zero removal'):''}`
    }
    pop.innerHTML=`<header><strong>${title}</strong>${button('close','Close popover','×')}</header><div class="ac-pop-body">${body}</div>`
    if (trigger) pop.querySelector('button').focus()
  }
  function closePanel(focus=true) {
    if (!panel) return
    panel=''
    q('.ac-pop').hidden=true
    if (focus&&opener?.isConnected) opener.focus()
  }
  function apply() {
    arithmetic=false
    saved[storeKey()]=config
    persist(saved)
    compute()
    seek(clamp(day,0,config.days))
  }
  function setCamera(change) {
    Object.assign(camera,change)
    build()
    compute()
    paint(drawnDay,true)
  }

  listen('click',event=>{
    if (!grid) return
    if (suppressClick && event.target.closest('.ac-art')) { suppressClick=false;return }
    suppressClick=false
    const trigger=event.target.closest('[data-action]')
    const action=trigger?.dataset.action
    if (!action) {
      if (event.target.closest('[data-chart]')) {
        const svg=event.target.closest('[data-chart]')
        const p=new DOMPoint(event.clientX,event.clientY).matrixTransform(svg.getScreenCTM().inverse())
        seek((p.x-38)/282*config.days)
      } else if (event.target.closest('.sp-field')&&!drag?.moved) inspect(pointFrom(event))
      if (panel&&!event.target.closest('.ac-pop')&&!editRegions) closePanel(false)
      return
    }
    if (['conditions','math','horizon','speed','mode'].includes(action)) showPanel(action,trigger)
    else if (action==='close') closePanel()
    else if (action==='play') togglePlay()
    else if (action==='restart') seek(0,true)
    else if (action==='next') seek(day+1,true)
    else if (action==='previous') seek(day-1,true)
    else if (action==='expand') {
      const open=q('.ac-time').classList.toggle('expanded')
      trigger.setAttribute('aria-expanded',String(open))
    } else if (action==='2d'||action==='3d') setCamera({camera3d:action==='3d'})
    else if (action==='camera') setCamera(cameraHome)
    else if (action==='compare') { compare=!compare; compute();paint(drawnDay) }
    else if (action==='close-analysis'||action.startsWith('remove-')) {
      if (action==='close-analysis') analysis=[]
      else analysis.splice(Number(action.slice(7)),1)
      root.classList.toggle('ac-inspecting',Boolean(analysis.length))
      lastAnalysisDay=-1;paint(drawnDay)
    } else if (action.startsWith('quantity-')) {
      mode=action.slice(9);compute();paint(drawnDay);closePanel()
    } else if (action.startsWith('rate-')) {
      speed=Number(action.slice(5));trigger.closest('.ac-pop').dataset.speed=speed
      q('[data-action=speed]').textContent=speed+'×';closePanel()
    } else if (action.startsWith('days-')) {
      config.days=Number(action.slice(5));apply();closePanel()
    } else if (action==='regions') {
      editRegions=!editRegions
      if (editRegions) { config.regional=true;setCamera({camera3d:false});apply() }
      else paint(day)
      closePanel()
    } else if (action==='arithmetic') {
      arithmetic=!arithmetic;compute();seek(day);showPanel('math')
    }
  })
  listen('input',event=>{if(event.target.matches('[data-time]'))seek(Number(event.target.value))})
  listen('change',event=>{
    const el=event.target
    if (el.matches('[data-regional]')) { config.regional=el.checked;editRegions=false;apply() }
    if (el.matches('[data-preset]')&&el.value!=='') {
      const [,input,removal]=presets[Number(el.value)]
      Object.assign(config,{input,removal,regional:false})
      editRegions=false
      apply();showPanel('conditions')
    }
    if (el.matches('[data-concept]')) { concept=Number(el.value);showPanel('math') }
    const id=el.dataset.condition
    if (!id||el.value===''||!Number.isFinite(Number(el.value))) return
    const v=clamp(Number(el.value),Number(el.min),Number(el.max))
    el.value=id==='days'?Math.round(v):v
    const settings=panel==='zone'?(config.zones[selectedRegion]??={input:config.input,removal:config.removal}):config
    settings[id]=id==='removal'?v/100:id==='days'?Math.round(v):v
    apply()
  })
  listen('keydown',event=>{
    if (event.key==='Escape') { closePanel();return }
    if (!event.target.closest('.sp-field')||!['Enter',' '].includes(event.key)) return
    event.preventDefault()
    inspect(pointFrom(event)??grid.supported[Math.floor(grid.supported.length/2)])
  })
  listen('pointerdown',event=>{
    if (!camera?.camera3d||!event.target.closest('.sp-field')||event.button!==0) return
    suppressClick=false
    drag={ x:event.clientX,y:event.clientY,pan:event.shiftKey,moved:false,id:event.pointerId }
  })
  listen('pointermove',event=>{
    if (!grid) return
    if (drag&&event.buttons&&drag.id===event.pointerId) {
      const dx=event.clientX-drag.x, dy=event.clientY-drag.y
      if (drag.moved||Math.hypot(dx,dy)>4) {
        if (!drag.moved) root.setPointerCapture(event.pointerId)
        drag.moved=true;drag.x=event.clientX;drag.y=event.clientY
        if (drag.pan) {camera.panX=clamp(camera.panX+dx,-280,280);camera.panY=clamp(camera.panY+dy,-155,155)}
        else {camera.yaw+=dx*.008;camera.pitch=clamp(camera.pitch-dy*.007,.18,1.35)}
        paint(drawnDay,true)
      }
      return
    }
    const tip=q('.ac-hover'), point=pointFrom(event)
    tip.hidden=!point
    if (point) {
      const v=dailyValue(dailyParameters(field,scenario(),point),day,mode)
      const bounds=q('.ac-canvas').getBoundingClientRect()
      tip.style.left=clamp(event.clientX-bounds.left+10,5,bounds.width-230)+'px'
      tip.style.top=clamp(event.clientY-bounds.top-32,45,bounds.height-105)+'px'
      tip.textContent=editRegions?'Edit region '+(regionAt(field,point)+1):
        `${point.label??fmt(point.x)+', '+fmt(point.y)+' m'} · ${fmt(v)} ${v===null?'(no finite equilibrium)':'ppm'}`
    }
  })
  listen('pointerup',()=>{ const moved=drag?.moved;drag=null;if(moved) suppressClick=true })
  listen('pointercancel',()=>{ drag=null })
  listen('pointerleave',()=>{if(grid)q('.ac-hover').hidden=true})
  listen('wheel',event=>{
    if (!camera?.camera3d||!event.target.closest('.sp-field')) return
    event.preventDefault();camera.zoom=clamp(camera.zoom*Math.exp(-event.deltaY*.002),.55,1.55);paint(drawnDay,true)
  },{passive:false})
  onMode=value=>{ if(demo!==value){demo=value;root.classList.remove('ac-inspecting');loadDataset()} }
  cleanup=()=>{stop();abort.abort()}
  loadDataset()
}
