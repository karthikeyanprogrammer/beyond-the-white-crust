import { makeSurvey, surveyMarkup, pointAt, selectSurveyPoint, removeSurveyPoint, planProjection } from './field-survey.js'
import { boundaryOf, dimensionField, withinField, inferSideLengths } from './field-geometry.js'
import { writeFields, readFields, selectFieldDataset } from './spatial-model.js'
import './field-survey.css'
import { defaultSensorSettings,convertRawTds,openRawSensor } from './live-tds.js'
import { average, stats, defaults, scenarios, syntheticSource, storage } from './experiment.js'
import { graph, apparatus, fmt, point, line, path } from './lab-graphics.js'
import './measurement-lab.css'
import './lab-composition.css'

const db = storage.read()
let survey=makeSurvey()
const sampleName=()=> 'Sample '+String(db.nextSample || 1).padStart(2,'0')
const run={points:[],name:sampleName(),notes:'',scenario:'stable',state:'idle',view:null,window:10,config:{...defaults},hits:0,selected:null,moving:null}
let demo=false, root, timer, source, notice=''
let disconnectSensor, connecting=false, latestRaw, consumed, startedAt, lastLiveUpdate=0, showSensorSettings=false
const sensorSettings={...defaultSensorSettings}
const canMeasure=()=>demo||Boolean(disconnectSensor)
const esc=x=>String(x??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]))
const btn=(action,label,attrs='')=>`<button type="button" data-act="${action}" ${attrs}>${label}</button>`
const pressed=value=>`aria-pressed="${Boolean(value)}"`
const byId=(list,id)=>list.find(item=>item.id===id)
const valid=()=>run.points.filter(p=>p.valid)
const latest=()=>valid().slice(-(run.config.count))
const windowAt=end=>valid().slice(Math.max(0,end-run.window+1),end+1)
const activeRun=()=>['preparing','measuring','stabilising'].includes(run.state)
const modePoints=()=>run.accepted || latest()

function persist(message) {
  try { storage.write(db); notice=message } catch { notice='Local storage could not save this change. It is available in this tab.' }
}
function update() {
  if (!root?.isConnected) return
  const previousFrame=root.querySelector(".signal-frame")
  const oldLeft=previousFrame?.scrollLeft
  const old=document.activeElement
  const key=old?.dataset.field
  const action=old?.dataset.act
  const index=old?.dataset.i
  root.innerHTML=`
    <div class="lab-header"><div><h1 id="workspace-title" tabindex="-1">Measurement Laboratory</h1></div>
    </div>
    <div class="lab-content fs-content ${survey.stage==='measure'?'fs-capture':''}">${surveyMarkup(survey,esc)}${survey.stage==='measure'?renderMeasurement():''}</div>
    <output class="lab-notice" aria-live="polite">${esc(notice)}</output>`
  const frame=root.querySelector(".signal-frame")
  if(frame) frame.scrollLeft=oldLeft??frame.scrollWidth
  if (old && !old.isConnected && (key || action)) {
    const match=[...root.querySelectorAll(key?'[data-field]':'[data-act]')].find(el=>key?el.dataset.field===key:el.dataset.act===action&&el.dataset.i===index)
    match?.focus({preventScroll:true})
  }
}
function refreshSignal() {
  if (!root?.isConnected) return
  const selected=document.activeElement
  const action=selected?.dataset.act,index=selected?.dataset.i
  for (const [name,markup] of [['signal',signalGraph()],['arithmetic',arithmetic()],['criteria',criteriaView()],['run-status',runStatus()]]) {
    const target=root.querySelector(`[data-region="${name}"]`)
    if (!target) continue
    if (name==="signal" && target.firstElementChild) {
      const atEnd=target.scrollWidth-target.clientWidth-target.scrollLeft<12
      syncSignal(target.firstElementChild,markup)
      if(atEnd)target.scrollLeft=target.scrollWidth
    }
    else target.innerHTML=markup
  }
  root.querySelector('.instrument-scene')?.classList.toggle('transmitting',activeRun())
  const footer=root.querySelector('.signal-footer')
  if(run.points.length>1&&footer&&!footer.querySelector('[data-act=stability-menu]')) footer.insertAdjacentHTML('beforeend',btn('stability-menu','⚙','class="icon-tool" aria-label="Stability settings" title="Stability settings"'))
  const instrument=root.querySelector('.apparatus')
  if(instrument) instrument.setAttribute('class','apparatus '+run.state)
  if (selected && !selected.isConnected && action) {
    const replacement=[...root.querySelectorAll('[data-act]')].find(el=>el.dataset.act===action&&el.dataset.i===index)
    replacement?.focus({preventScroll:true})
  }
}
function syncSignal(svg, markup) {
  const next = new DOMParser().parseFromString(markup, "image/svg+xml").documentElement
  for(const attr of ["viewBox","style"]) svg.setAttribute(attr,next.getAttribute(attr))
  const key = node => node?.hasAttribute("data-act") ? node.dataset.act+":"+node.dataset.i : null
  const points = new Map([...svg.children].filter(key).map(node=>[key(node),node]))
  const leftover = new Set(svg.children)
  let anchor=svg.firstElementChild
  for(const shape of next.children) {
    const candidate = key(shape) ? points.get(key(shape)) : leftover.has(anchor) && !key(anchor) && anchor.localName===shape.localName ? anchor : null
    const node = candidate || document.importNode(shape,true)
    if(candidate) {
      for(const attr of [...node.attributes]) if(!shape.hasAttribute(attr.name)) node.removeAttribute(attr.name)
      for(const attr of shape.attributes) if(node.getAttribute(attr.name)!==attr.value) node.setAttribute(attr.name,attr.value)
      if(node.textContent!==shape.textContent) node.textContent=shape.textContent
    }
    if(node!==anchor) svg.insertBefore(node,anchor)
    leftover.delete(node)
    anchor=node.nextElementSibling
  }
  for(const node of leftover) node.remove()
}
function evaluateStability() {
  const window=latest(), values=stats(window), c=run.config
  const pass=window.length>=c.count && values.sd<=c.sd && values.range<=c.range && Math.abs(values.slope)<=c.drift
  run.hits=pass?run.hits+1:0
  run.state=pass?'stabilising':'measuring'
  if (run.hits>=c.persistence) {
    run.state='completed'
    run.accepted=window
    run.acceptedConfig={...c}
    run.completedAt=new Date().toISOString()
    run.view=null
    run.selected=null
    run.moving=null
    clearInterval(timer)
    update()
  }
}
function tick() {
  if(!demo&&(!latestRaw||latestRaw===consumed||latestRaw.at<startedAt)){
    if(performance.now()-Math.max(startedAt,latestRaw?.at??0)>5000){clearInterval(timer);run.state='stopped';notice='No fresh Arduino readings. Check that the sketch is sending one raw integer per line over the selected port.';update()}
    return
  }
  if(demo)run.points.push(source.read(run.points.length))
  else {
    consumed=latestRaw
    const converted=convertRawTds(consumed.raw,run.sensorSettings)
    if(!converted)return
    run.points.push({...converted,t:(consumed.at-startedAt)/1000,quantity:'tds',unit:'ppm',source:'sensor',sessionId:run.sessionId,valid:true,timestamp:consumed.timestamp})
  }
  evaluateStability()
  if (run.points.length>=360 && activeRun()) {
    clearInterval(timer)
    run.state='stopped'
    notice='Run ended after 180 s of sample time. No stable window was accepted.'
    update()
  } else if(activeRun()) refreshSignal()
}
function start() {
  if (!canMeasure()||survey.stage!=='measure') return
  if(survey.demo!==demo){notice='Switch back to the survey’s '+(survey.demo?'Demo':'Live')+' mode to continue.';return}
  clearInterval(timer)
  Object.assign(run,{points:[],hits:0,state:'preparing',accepted:null,selected:null,moving:null,saved:false,sessionId:crypto.randomUUID()})
  startedAt=performance.now()
  consumed=latestRaw
  run.sensorSettings=demo?null:{...sensorSettings}
  if(demo)source=syntheticSource(run.scenario,run.sessionId,86703+survey.index*109)
  notice=''
  timer=setInterval(tick,500)
}
function reset() {
  clearInterval(timer)
  run.view=null
  run.showLimits=false
  Object.assign(run,{points:[],hits:0,state:'idle',accepted:null,selected:null,moving:null,saved:false,name:sampleName(),notes:''})
}
function runStatus() {
  const accepted=run.accepted && stats(run.accepted)
  if(accepted) return `<strong>${fmt(accepted.mean,1)} <small>ppm</small></strong><span>${fmt(accepted.sd)} ppm observed SD · ${run.accepted.length} readings · ${fmt(run.points.at(-1)?.t,1)} s</span><time datetime="${run.completedAt}">${new Date(run.completedAt).toLocaleString()}</time>`
  const current=run.points.at(-1)
  if(!demo&&!activeRun()&&latestRaw&&disconnectSensor){const value=convertRawTds(latestRaw.raw,sensorSettings);return `<strong>${fmt(value?.tds,1)} <small>ppm</small></strong><span>Estimated TDS · raw ADC ${latestRaw.raw} / 1023 · ${fmt(value?.volts,3)} V</span>`}
  if(current&&activeRun()) return '<strong>'+fmt(current.tds,1)+' <small>ppm</small></strong><span>'+ (run.state==='stabilising'?'Checking stability':demo?'Measuring · synthetic':'Estimated TDS · raw ADC '+current.raw)+'</span>'
  const labels={idle:'Ready',preparing:'Preparing extract',measuring:'Measuring',stabilising:'Checking persistence',paused:'Paused',stopped:'Stopped'}
  return `<strong>${labels[run.state]}</strong><span>${demo?'Synthetic extract TDS experiment':disconnectSensor?'Waiting for raw ADC readings':'Connect the Arduino sensor to begin'}</span>`
}
function hitLine(action,label,x1,y1,x2,y2){
  return '<line class="graph-hit" data-act="'+action+'" tabindex="0" role="button" aria-label="'+label+'" x1="'+x1+'" y1="'+y1+'" x2="'+x2+'" y2="'+y2+'"><title>'+label+'</title></line>'
}
function signalGraph() {
  const ps=valid(), window=modePoints(), summary=stats(window), last=ps.at(-1)
  const index=run.selected, chosen=ps[index], moving=run.moving===null?[]:windowAt(run.moving)
  const maxY=Math.max(600,Math.ceil(Math.max(0,...ps.map(p=>p.tds))*1.2/100)*100)
  const maxX=Math.max(10,Math.ceil((last?.t||0)/5)*5)
  return graph({maxX,maxY,timeScale:true,xLabel:'Elapsed time (s)',yLabel:'Extract TDS (ppm)',draw:(x,y)=>{
    const start=window[0],end=window.at(-1)
    const sd=summary.sd??0
    const shade=start?`<rect class="window-shade" x="${x(start.t)}" y="${y(maxY)}" width="${Math.max(2,x(end.t)-x(start.t))}" height="${y(0)-y(maxY)}"/>
    <rect class="sd-band ${run.view==='spread'?'band-active':''}" role="button" tabindex="0" data-act="spread" aria-label="Inspect standard deviation" x="${x(start.t)}" y="${y(summary.mean+sd)}" width="${Math.max(2,x(end.t)-x(start.t))}" height="${y(Math.max(0,summary.mean-sd))-y(summary.mean+sd)}"/>
    ${line(x(start.t),y(summary.mean),x(maxX),y(summary.mean),'mean-line '+(run.view==='mean'?'emphasis':''))}
    ${hitLine('mean','Inspect mean',x(start.t),y(summary.mean),x(maxX),y(summary.mean))}
    ${run.view==='range'?line(x(start.t),y(Math.max(...window.map(p=>p.tds))),x(end.t),y(Math.max(...window.map(p=>p.tds))),'residual')+line(x(start.t),y(Math.min(...window.map(p=>p.tds))),x(end.t),y(Math.min(...window.map(p=>p.tds))),'residual'):''}
    ${run.view==='drift'?line(x(start.t),y(summary.mean+summary.slope*(start.t-average(window.map(p=>p.t)))),x(end.t),y(summary.mean+summary.slope*(end.t-average(window.map(p=>p.t)))),'residual'):''}`:''
    const deviations=summary.mean!==null?ps.map((p,i)=>{
      if(i!==index && !(['variance','deviation'].includes(run.view)&&window.includes(p)))return ''
      const d=Math.abs(y(p.tds)-y(summary.mean)); const sign=p.tds>=summary.mean?'positive':'negative'
      return line(x(p.t),y(p.tds),x(p.t),y(summary.mean),'residual '+sign)+(run.view==='variance'?`<rect class="residual-square ${sign}" x="${x(p.t)}" y="${Math.min(y(p.tds),y(summary.mean))}" width="${d}" height="${d}"/>`:'')
    }).join(''):''
    const ma=ps.map((p,i)=>[p.t,average(windowAt(i).map(v=>v.tds))]).slice(run.window-1)
    return shade+path(ps.map(p=>[p.t,p.tds]),x,y,'signal-line')+path(ma,x,y,'moving-line')+deviations+
      ps.map((p,i)=>point(x(p.t),y(p.tds),'reading',i,`${fmt(p.t,1)} s · ${fmt(p.tds,1)} ppm`,i===index||moving.includes(p)||p===last||run.view==='mean'&&window.includes(p)?'selected':run.accepted&&!window.includes(p)?'dimmed':'')).join('')+
      (ma.map(([t,e],j)=>point(x(t),y(e),'moving-point',j+run.window-1,`Moving average ${fmt(e)} at ${fmt(t,1)} seconds`,'average-point')).join(''))+
      (chosen?`<text class="point-readout" x="${Math.min(x(chosen.t)+9,x(maxX)-185)}" y="${Math.max(y(chosen.tds)-13,24)}">${fmt(chosen.t,1)} s · ${fmt(chosen.tds)} ppm · Δ ${fmt(chosen.tds-summary.mean)}</text>`:'')
  }})
}
function arithmetic() {
  const ps=valid(), window=modePoints(), s=stats(window), chosen=ps[run.selected]
  if (!ps.length || (!run.view && !chosen)) return ''
  const moving=run.moving===null?windowAt(ps.length-1):windowAt(run.moving)
  const display=run.view==='moving'?moving:window
  const terms=display.map(p=>btn('reading',fmt(p.tds,1),`data-i="${ps.indexOf(p)}" ${pressed(p===chosen)}`)).join('')
  const mean=`T̄ = ΣTᵢ / n = ${fmt(s.sum)} / ${window.length} = ${fmt(s.mean)} ppm`
  const labels={count:'Observation window',range:'Range',drift:'Temporal drift',persistence:'Persistence',spread:'Standard deviation',variance:'Variance',moving:'Moving average',mean:'Arithmetic mean'}
  const expressions={
    mean,variance:`s² = Σdᵢ² / (n − 1) = ${fmt(s.ss,5)} / ${window.length>1?window.length-1:'—'} = ${fmt(s.variance,5)} (ppm)²`,
    spread:`s = √s² = √${fmt(s.variance,5)} = ${fmt(s.sd)} ppm`,
    moving:`MAₜ = ΣTᵢ / w = ${fmt(moving.reduce((sum,p)=>sum+p.tds,0))} / ${moving.length} = ${fmt(average(moving.map(p=>p.tds)))} ppm`,
    range:`Tₘₐₓ − Tₘᵢₙ = ${fmt(s.range)} ppm`,drift:`Fitted slope = ${fmt(s.slope)} ppm/s`,
    count:`${window.length} valid observations`,persistence:`${run.hits} consecutive accepted windows`,
    deviation:chosen?`dᵢ = Tᵢ − T̄ = ${fmt(chosen.tds)} − ${fmt(s.mean)} = ${fmt(chosen.tds-s.mean)} ppm`:''
  }
  return `<section class="disclosed-math" aria-label="Selected calculation"><div>
    <div class="context-title"><span>${labels[run.view]||'Selected observation'}</span>${btn('clear-reading','×','class="icon-tool" aria-label="Close calculation" title="Close calculation"')}</div>
    <strong>${expressions[run.view]||expressions.deviation}</strong>
    ${run.view==='variance'?'<small>Each square has side |dᵢ| on the graph’s TDS scale.</small>':''}
    ${run.view==='deviation'&&chosen?btn('variance','Square deviations','class="text-tool"'):''}
    ${run.view==='spread'?btn('variance','See squared deviations','class="text-tool"'):''}
    ${run.view==='moving'?`<label>Window <input type="number" min="2" max="40" value="${run.window}" data-field="window"></label>`:''}</div>
    ${['mean','moving','variance','count'].includes(run.view)?`<div class="reading-strip" aria-label="Contributing observations">${terms}</div>`:''}</section>`
}

function criteriaView() {
  const window=modePoints(), s=stats(window), c=run.acceptedConfig&&run.accepted?run.acceptedConfig:run.config
  const rows=[['count','Readings',window.length,c.count,window.length>=c.count],
    ['spread','Variability',fmt(s.sd),c.sd,s.sd!==null&&s.sd<=c.sd],
    ['range','Range',fmt(s.range),c.range,s.range!==null&&s.range<=c.range],
    ['drift','Drift',fmt(s.slope),c.drift,s.slope!==null&&Math.abs(s.slope)<=c.drift],
    ['persistence','Persistence',run.hits,c.persistence,run.hits>=c.persistence]]
  if(!run.points.length)return ''
  return '<div class="stability-meter" aria-label="Stability criteria">'+rows.map(([action,label,val,limit,pass])=>btn(action,`<span>${label}</span><span>${pass?'✓':'○'} ${val} / ${limit}</span>`,`class="criterion ${pass?'pass':''}" title="${label}: ${val} / ${limit}" aria-label="${label}: ${val}, threshold ${limit}"`)).join('')+'</div>'
}
function renderMeasurement() {
  const library=db.samples.map(s=>`<option value="${esc(s.id)}"${run.libraryId===s.id?' selected':''}>${esc(s.name)} · ${fmt(s.tds)} ppm</option>`).join('')
  return `<section class="measurement-stage">
    <div class="instrument-scene ${activeRun()?'transmitting':''}">
      <div class="sample-scene"><div class="sample-tools">
        ${run.editName?`<input aria-label="Sample name" data-field="sample-name" maxlength="70" value="${esc(run.name)}">`:btn('edit-name',esc(run.name),'class="text-tool" title="Rename sample"')}
        ${demo?btn('scenario-menu','◈','class="icon-tool" aria-label="Demo scenario" title="Demo scenario" '+pressed(run.scenarioMenu)):''}
        ${btn('sample-menu','▤','class="icon-tool" aria-label="Saved samples" title="Saved samples" '+pressed(run.showLibrary))}
      </div>
      ${run.scenarioMenu?`<div class="experiment-popover" aria-label="Demo scenario">${Object.keys(scenarios).map(key=>btn('choose-scenario',({stable:'Stable',noisy:'Noisy',slow:'Slow settling',disturbed:'Disturbed'})[key],`data-i="${key}" ${pressed(run.scenario===key)} ${activeRun()||run.state==='paused'?'disabled':''}`)).join('')}</div>`:''}
      <figure>${apparatus(run.state)}<figcaption>Soil-water extract · schematic</figcaption></figure>
      <div class="run-status" data-region="run-status">${runStatus()}</div>
      <div class="lab-actions sample-actions">
        ${!demo?btn('connect-sensor',connecting?'Connecting…':disconnectSensor?'Disconnect sensor':'Connect sensor',connecting?'disabled':'')+btn('sensor-settings','Sensor settings'):''}
        ${activeRun()?btn('pause','Pause','class="lab-primary"'):run.state==='paused'?btn('resume','Resume',canMeasure()?'class="lab-primary"':'disabled'):!run.accepted?btn('start','Measure Point '+survey.points[survey.index].label,`class="lab-primary" ${canMeasure()?'':'disabled'}`):''}
        ${activeRun()||run.state==='paused'?btn('stop','■','class="icon-tool" aria-label="Stop" title="Stop"'):''}
        ${run.state!=='idle'?btn('reset','↺','class="icon-tool" aria-label="Reset experiment" title="Reset experiment"'):''}
        ${run.accepted?'<button type="button" class="lab-primary" data-survey="accept-point">'+('Accept Point '+survey.points[survey.index].label)+'</button>':''}
      </div></div>
      <div class="scene-link" aria-hidden="true"><span></span></div>
      <div class="signal-scene">
        <div class="lab-section-title"><h2>TDS signal</h2><small>${run.points.length?(run.points[0].source==='synthetic'?'Synthetic observations':'Estimated ppm · Arduino ADC'):''}</small></div>
        <div class="signal-frame" data-region="signal" tabindex="0" role="region" aria-label="TDS timeline, scroll horizontally for longer runs">${signalGraph()}</div>
        <div class="signal-footer">
          <div class="signal-stability" data-region="criteria">${criteriaView()}</div>
          ${run.points.length>1?btn('stability-menu','⚙','class="icon-tool" aria-label="Stability settings" title="Stability settings" '+pressed(run.showLimits)):''}
        </div>
      </div>
    </div>
    <div class="graph-disclosure" data-region="arithmetic">${arithmetic()}</div>
    ${!demo&&showSensorSettings?`<div class="context-tray"><div><h2>Sensor conversion</h2><small>Approximate SEN0244-style curve. Verify the module and calibrate before using ppm as experimental evidence.</small></div>
    ${Object.entries({baudRate:['Baud',1200,250000,1],referenceVolts:['ADC reference (V)',1,5.5,.01],temperatureC:['Extract temperature (°C)',0,60,.1],gain:['TDS correction factor',.01,10,.01]}).map(([key,[label,min,max,step]])=>`<label>${label}<input data-field="sensor-${key}" type="number" value="${sensorSettings[key]}" min="${min}" max="${max}" step="${step}" ${activeRun()||run.state==='paused'||key==='baudRate'&&disconnectSensor?'disabled':''}></label>`).join('')}</div>`:''}
    ${run.showLimits?`<div class="context-tray"><div><h2>Stability limits</h2><small>Provisional demo limits. Drift in ppm/s, range and SD in ppm.</small></div>${Object.entries(run.config).map(([key,value])=>`<label>${key}<input type="number" min="${['count','persistence'].includes(key)?1:0}" step="any" data-field="limit-${key}" value="${value}"></label>`).join('')}</div>`:''}
    ${run.showLibrary?`<div class="context-tray"><h2>Saved samples</h2><label>Sample <select data-field="saved-sample"><option value="">Select a sample</option>${library}</select></label>
      ${run.libraryId&&byId(db.samples,run.libraryId)?`<div class="lab-actions">${btn('rename','Rename')}${btn('export','CSV')}${btn('delete','Delete')}</div>`:''}
      <label>Notes <input data-field="sample-notes" value="${esc(run.notes)}" maxlength="350"></label></div>`:''}
  </section>`
}

function saveSample() {
  if (!run.accepted) return null
  if(run.saved)return byId(db.samples,run.libraryId)
  const s=stats(run.accepted)
  const item={id:crypto.randomUUID(),name:run.name.trim()||sampleName(),tds:s.mean,quantity:"tds",unit:"ppm",sd:s.sd,timestamp:run.completedAt,
    duration:run.points.at(-1).t,source:run.points[0].source,sensorSettings:run.sensorSettings,observations:run.points.map(p=>({...p})),accepted:run.accepted.map(p=>({...p})),
    config:{...(run.acceptedConfig||run.config)},notes:run.notes}
  db.samples.push(item)
  db.nextSample=(db.nextSample||1)+1
  Object.assign(run,{saved:true,libraryId:item.id,showLibrary:true})
  persist('Measurement saved.')
  return item
}
function exportSample(item) {
  const header='timestamp,elapsed_seconds,tds_ppm,raw_adc,volts,source,session_id,valid,accepted'
  const accepted=new Set(item.accepted.map(p=>p.t))
  const csv=[header,...item.observations.map(p=>[p.timestamp,p.t,p.tds,p.raw??'',p.volts??'',p.source,p.sessionId,p.valid,accepted.has(p.t)].join(','))].join('\r\n')
  const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}))
  const a=document.createElement('a');a.href=url;a.download='tds-'+item.id+'.csv';a.click()
  setTimeout(()=>URL.revokeObjectURL(url),1000)
}
function setConnectionLabel(message){
  const label=document.querySelector('.sensor')
  if(label?.lastChild)label.lastChild.textContent=message
}
async function toggleSensor(){
  if(disconnectSensor){await disconnectSensor();return}
  if(connecting||demo)return
  connecting=true
  update()
  try{
    disconnectSensor=await openRawSensor(sensorSettings.baudRate,raw=>{
      latestRaw={raw,at:performance.now(),timestamp:new Date().toISOString()}
      if(!demo&&!activeRun()&&performance.now()-lastLiveUpdate>200){
        lastLiveUpdate=performance.now()
        const display=root?.querySelector('[data-region="run-status"]')
        if(display)display.innerHTML=runStatus()
      }
    },error=>{
      disconnectSensor=null
      latestRaw=null
      setConnectionLabel('Sensor disconnected')
      if(!demo&&(activeRun()||run.state==='paused')){clearInterval(timer);run.state='stopped'}
      if(error)notice='Sensor connection ended. Reconnect to continue.'
      update()
    })
    if(demo){await disconnectSensor();return}
    setConnectionLabel('Sensor connected')
    notice='Port open. Waiting for raw Arduino counts.'
  }catch(error){
    notice=error.name==='NotFoundError'?'No serial port selected.':error.message
  }finally{connecting=false;update()}
}

let gesture=null,suppressTileClick=false
function rememberTiles(){survey.undo.push(new Set(survey.cells));survey.redo=[]}
function tilePosition(event,grid){
 const b=grid.getBoundingClientRect()
 return [Math.min(11,Math.max(0,Math.floor((event.clientX-b.left)/b.width*12))),Math.min(6,Math.max(0,Math.floor((event.clientY-b.top)/b.height*7)))]
}
function rectangle(a,b){
 const cells=[]
 for(let y=Math.min(a[1],b[1]);y<=Math.max(a[1],b[1]);y++)for(let x=Math.min(a[0],b[0]);x<=Math.max(a[0],b[0]);x++)cells.push(x+','+y)
 return cells
}
function surveyPointerDown(event){
 if(event.button!==0)return
 const grid=event.target.closest('.fs-tiles'), marker=event.target.closest('[data-remove-point]')
 if(!grid&&!marker)return
 gesture={grid,marker,plan:marker?.closest('.fs-plan'),x:event.clientX,y:event.clientY,first:grid?tilePosition(event,grid):null,moved:false}
}
function surveyPointerMove(event){
 if(!gesture){
  const plan=event.target.closest('.fs-points .fs-plan')
  if(plan){const p=pointAt(survey,event,plan),cursor=plan.querySelector('.fs-cursor');if(p&&withinField(survey.field,p.x,p.y)){const at=planProjection(survey.field);cursor.removeAttribute('hidden');cursor.setAttribute('cx',at.ox+p.x*at.scale);cursor.setAttribute('cy',at.oy+p.y*at.scale)}else cursor.setAttribute('hidden','')}
  return
 }
 if(!gesture.moved&&Math.hypot(event.clientX-gesture.x,event.clientY-gesture.y)<4)return
 if(!gesture.moved)root.setPointerCapture?.(event.pointerId)
 gesture.moved=true
 if(gesture.grid){
  const preview=new Set(rectangle(gesture.first,tilePosition(event,gesture.grid)))
  for(const tile of gesture.grid.querySelectorAll('[data-tile]'))tile.classList.toggle('fs-preview',preview.has(tile.dataset.tile))
 }else{
  const point=pointAt(survey,event,gesture.plan)
  if(!point||!withinField(survey.field,point.x,point.y))return
  const p=planProjection(survey.field)
  gesture.point=point
  gesture.marker.setAttribute('transform',`translate(${p.ox+point.x*p.scale},${p.oy+point.y*p.scale})`)
 }
}
function surveyPointerUp(event){
 const g=gesture
 gesture=null
 if(!g?.moved)return
 suppressTileClick=true
 setTimeout(()=>{suppressTileClick=false},0)
 if(g.grid){
  rememberTiles()
  for(const tile of rectangle(g.first,tilePosition(event,g.grid))){
   if(survey.tool==='erase')survey.cells.delete(tile)
   else survey.cells.add(tile)
  }
 }else if(g.point){
  const target=survey.points.find(p=>p.id===g.marker.dataset.removePoint)
  if(target&&!survey.points.some(p=>p!==target&&Math.hypot(p.x-g.point.x,p.y-g.point.y)<.001))Object.assign(target,g.point)
 }
 update()
}
function saveSide(event){
 if(!event.target.matches('[data-side-form]'))return
 event.preventDefault()
 const length=event.target.elements.namedItem("length").valueAsNumber
 if(!Number.isFinite(length)||length<=0)return
 survey.lengths[survey.edge]=length
 survey.editingEdge=false
 notice=''
 update()

}
function surveyAction(event){
 const target=event.target.closest('[data-survey],[data-tile],[data-edge],[data-remove-point],[data-remeasure],.fs-plan')
 if(!target)return
 const action=target.dataset.survey
 notice=''
 try{
  if(target.dataset.tile&&survey.stage==='outline'){
   const tile=target.dataset.tile
   if(suppressTileClick){suppressTileClick=false;return}
   rememberTiles()
   if(survey.tool==='erase'||survey.cells.has(tile))survey.cells.delete(tile)
   else survey.cells.add(tile)
   update();return
  }
  if(target.dataset.edge!==undefined){
   survey.edge=Number(target.dataset.edge);survey.editingEdge=true
   update();root.querySelector('[data-side-form] input')?.focus();return
  }
  if(target.dataset.removePoint){if(suppressTileClick){suppressTileClick=false;return}survey.selectedPoint=target.dataset.removePoint}
  else if(target.matches('.fs-plan')&&event.type==='click'&&survey.stage==='points'){
   if(suppressTileClick){suppressTileClick=false;return}
   const point=pointAt(survey,event,target)
   if(point)selectSurveyPoint(survey,point)
  }
  if(action==='draw'||action==='erase')survey.tool=action
  if(action==='undo'&&survey.undo.length){survey.redo.push(new Set(survey.cells));survey.cells=survey.undo.pop()}
  if(action==='redo'&&survey.redo.length){survey.undo.push(new Set(survey.cells));survey.cells=survey.redo.pop()}
  if(action==='clear'&&survey.cells.size){rememberTiles();survey.cells.clear()}
  if(action==='rename-field'){survey.editName=true;update();root.querySelector('[data-field=field-name]')?.focus();return}
  if(action==='remove-marker'&&survey.selectedPoint){removeSurveyPoint(survey,survey.selectedPoint);survey.selectedPoint=null}
  if(action==='close-marker')survey.selectedPoint=null
  if(target.dataset.remeasure!==undefined&&!activeRun()){
   survey.index=Number(target.dataset.remeasure);reset();run.name=survey.name+' · '+survey.points[survey.index].label
  }
  if(action==='explore'&&survey.stage==='complete') {survey=makeSurvey();reset();location.hash='spatial';return}
  if(action==='outline-next'){
   survey.edges=boundaryOf(survey.cells)
   survey.lengths=Array(survey.edges.length).fill(null)
   survey.edge=0;survey.editingEdge=false;survey.stage='lengths'
  }
  if(action==='back-outline')survey.stage='outline'
  if(action==='back-lengths')survey.stage='lengths'
  if(action==='lengths-next'){
   const lengths=inferSideLengths(survey.edges,survey.lengths)
   survey.field=dimensionField(survey.edges,lengths)
   survey.lengths=lengths
   survey.points=[];survey.cursor=null;survey.stage='points'
  }
  if(action==='points-next'&&survey.points.length>=3){
   survey.demo=demo;survey.stage='measure';survey.index=0
   reset();run.name=survey.name+' · '+survey.points[0].label
  }
  if(action==='accept-point'){
   if(!run.accepted)return
   if(survey.demo!==demo)throw Error('Return to the mode used for this survey.')
   const sample=saveSample()
   if(!sample)return
   Object.assign(survey.points[survey.index],{tds:sample.tds,quantity:'tds',unit:'ppm',source:sample.source,timestamp:sample.timestamp,measurementId:sample.id,sd:sample.sd,accepted:sample.accepted})
   const pending=survey.points.findIndex(p=>p.tds===undefined)
   if(pending>=0){
    survey.index=pending
    reset()
    run.name=survey.name+' · '+survey.points[survey.index].label
    notice='Move the probe to point '+survey.points[survey.index].label+', then select Start measurement.'
   }else{
    const now=new Date().toISOString()
    const dataset={...survey.field,id:survey.id,name:survey.name.trim()||'Survey field',quantity:'tds',unit:'ppm',method:'idw',power:2,
      demo:survey.demo,followUpOf:survey.followUpOf,completed:true,sideLengths:[...survey.lengths],points:survey.points,createdAt:now,updatedAt:now}
    writeFields([...readFields().filter(f=>f.id!==dataset.id),dataset])
    selectFieldDataset(dataset)
    survey.stage='complete'
    reset()
   }
  }
 }catch(error){notice=error.message}
 update()
}
function surveyKey(event){
 const target=event.target
 if(target.matches('[data-edge],[data-remove-point]')&&['Enter',' '].includes(event.key)){
  event.preventDefault();surveyAction(event);return true
 }
 if(!target.matches('.fs-plan'))return false
 const offset={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[event.key]
 if(!offset&&event.key!=='Enter')return false
 event.preventDefault()
 const {field}=survey
 const p=survey.cursor??field.boundary[0]
 if(offset){
  survey.cursor={x:Math.max(0,Math.min(field.width,p.x+offset[0]*field.width/40)),y:Math.max(0,Math.min(field.height,p.y+offset[1]*field.height/40))}
  const {scale,ox,oy}=planProjection(field),cursor=target.querySelector('.fs-cursor')
  cursor.removeAttribute('hidden')
  cursor.setAttribute('cx',ox+survey.cursor.x*scale)
  cursor.setAttribute('cy',oy+survey.cursor.y*scale)
 }else{
  try{selectSurveyPoint(survey,p);notice=''}catch(error){notice=error.message}
  update()
  root.querySelector('.fs-plan')?.focus()
 }
 return true
}
function action(event) {
  const target=event.target.closest('[data-act]')
  if (!target) {surveyAction(event);return}
  const act=target.dataset.act, i=Number(target.dataset.i)
  const item=byId(db.samples,run.libraryId)
  notice=''
  if (act==='connect-sensor') {toggleSensor();return}
  if (act==='sensor-settings')showSensorSettings=!showSensorSettings
  else if (act==='start') start()
  else if (act==='pause') { clearInterval(timer);run.state='paused' }
  else if (act==='resume'&&canMeasure()) { run.state='measuring';timer=setInterval(tick,500) }
  else if (act==='stop') { clearInterval(timer);run.state='stopped' }
  else if (act==='reset') reset()
  else if (act==='edit-name') { run.editName=true;update();root.querySelector('[data-field=sample-name]')?.focus();return }
  else if (act==='scenario-menu') {run.scenarioMenu=!run.scenarioMenu;run.showLibrary=false;run.showLimits=false}
  else if (act==='sample-menu') {run.showLibrary=!run.showLibrary;run.scenarioMenu=false;run.showLimits=false}
  else if (act==='stability-menu') {run.showLimits=!run.showLimits;run.showLibrary=false;run.scenarioMenu=false}
  else if (act==='choose-scenario') {run.scenario=target.dataset.i;run.scenarioMenu=false}
  else if (act==='save-sample') saveSample()
  else if (act==='rename'&&item) { const name=prompt('Sample name',item.name)?.trim();if(name){item.name=name.slice(0,70);persist('Sample renamed.')} }
  else if (act==='export'&&item) exportSample(item)
  else if (act==='delete'&&item&&confirm('Delete this saved measurement?')) { db.samples=db.samples.filter(s=>s.id!==item.id);run.libraryId=null;persist('Sample deleted.') }
  else if (act==='reading') { run.selected=i;run.moving=null;run.view='deviation' }
  else if (act==='clear-reading') { run.selected=null;run.moving=null;run.view=null }
  else if (act==='moving-point') { run.moving=i;run.selected=null;run.view='moving' }
  else if (['mean','deviation','variance','spread','moving','count','range','drift','persistence'].includes(act)) {run.view=act; run.moving=null; if(!['variance','deviation'].includes(act))run.selected=null}
  update()
}

function change(event) {
  const control=event.target, name=control.dataset.field, val=control.value
  if(!name)return
  if(name==='field-name'){survey.name=val.trim()||'Survey field';survey.editName=false;update();return}
  const number=control.valueAsNumber
  if(name.startsWith('sensor-')&&control.validity.valid&&Number.isFinite(number))sensorSettings[name.slice(7)]=number
  else if(name==='sample-name'){run.name=val.trim()||sampleName();run.editName=false}
  else if(name==='sample-notes')run.notes=val
  else if(name==='scenario')run.scenario=val
  else if(name==='window'&&Number.isFinite(number)){run.window=Math.max(2,Math.min(40,Math.round(number)));run.moving=null}
  else if(name.startsWith('limit-')&&Number.isFinite(number)){
    const key=name.slice(6)
    run.config[key]=key==='count'?Math.max(2,Math.min(120,Math.round(number))):key==='persistence'?Math.max(1,Math.min(100,Math.round(number))):Math.max(0,number)
    run.hits=0
  }
  else if(name==='saved-sample')run.libraryId=val
  update()
}

export function mountMeasurementLab(container, isDemo, followUp = false) {
  root=container
  demo=isDemo
  if(followUp){
    try {
      const plan=JSON.parse(localStorage.getItem('bwc.follow-up-plans')??'[]').findLast(p=>p.demo===demo)
      if(!plan)throw Error('No follow-up plan is available in this mode.')
      if(survey.stage!=='complete'&&(survey.stage!=='outline'||survey.cells.size))throw Error('Finish the current survey before opening the saved follow-up plan.')
      const {width,height}=plan
      const boundary=plan.boundary??[{x:0,y:0},{x:width,y:0},{x:width,y:height},{x:0,y:height}]
      const lengths=boundary.map((p,i)=>Math.hypot(p.x-boundary[(i+1)%boundary.length].x,p.y-boundary[(i+1)%boundary.length].y))
      survey={...makeSurvey(),name:plan.field+' · Follow-up',stage:'points',followUp:true,followUpOf:plan.id,lengths,field:{width,height,boundary,area:plan.area??width*height}}
      for(const p of [...(plan.existing??[]),...plan.points]) {
        if(!survey.points.some(v=>Math.hypot(v.x-p.x,v.y-p.y)<1e-6))selectSurveyPoint(survey,p)
      }
      reset()
      notice='Review the planned locations, then begin a new survey.'
    } catch(error){notice=error.message}
  }
  root.addEventListener('click',action)
  root.addEventListener('change',change)
  root.addEventListener('input',event=>{if(event.target.dataset.field==='field-name')survey.name=event.target.value})
  root.addEventListener('submit',saveSide)
  root.addEventListener('pointerdown',surveyPointerDown)
  root.addEventListener('pointermove',surveyPointerMove)
  root.addEventListener('pointerup',surveyPointerUp)
  root.addEventListener('pointercancel',()=>{gesture=null;update()})
  root.addEventListener('keydown',event=>{
    if(event.target.dataset.field==='field-name'&&event.key==='Enter'){event.preventDefault();event.target.blur();return}
    if(surveyKey(event))return
    if(event.target.matches('svg [data-act]')&&['Enter',' '].includes(event.key)){event.preventDefault();action(event)}
    if(event.target.dataset.field==='sample-name'&&event.key==='Enter'){event.preventDefault();event.target.blur()}
  })
  root.addEventListener('toggle',event=>{
    const detail=event.target.dataset.detail
    if(detail==='limits')run.showLimits=event.target.open
    if(detail==='library')run.showLibrary=event.target.open
  },true)
  update()
}
export function setLaboratoryMode(isDemo) {
  if(demo!==isDemo){reset();latestRaw=null}
  demo=isDemo
  if(demo&&disconnectSensor)void disconnectSensor()
  update()
}
