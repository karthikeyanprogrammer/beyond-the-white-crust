import './recovery.css'
import {canSimulate, recommend, recoveryConfig as config, projectSamples} from './recovery-model.js'
import {format, mountRecoveryScene, remedyArt} from './recovery-visual.js'
import {recoveryChart, updateRecoveryChart,sampleProjectionChart} from './recovery-charts.js'

const remedyInfo = {
  leach:['Freshwater leaching','Flush excess salts','Water can dissolve salts and carry them below the roots when it has an outlet.'],
  drain:['Improve drainage','Remove salt-rich water','An outlet lets leachate leave the soil. Drainage alone does not flush existing salts in this model.'],
  irrigate:['Controlled irrigation','Maintain soil moisture','Drip lines deliver water near roots. With suitable water, this model brings low moisture towards its target.'],
  mulch:['Mulching','Reduce evaporation','A straw cover slows evaporation. It does not remove existing salts.'],
}
const metrics = [['ec','Salinity','dS/m'],['moisture','Moisture','%'],['ph','Soil pH',''],['temperature','Temperature','°C']]
export const comparisonIconPaths = {
  ec:'M13 2 4 13h7l-1 9 10-12h-7z',
  moisture:'M12 2C9 7 5 10 5 15a7 7 0 0 0 14 0c0-5-4-8-7-13ZM9 16a3 3 0 0 0 3 3',
  ph:'M9 3h6m-5 0v7l-5 8a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-5-8V3M8 15h8',
  temperature:'M9 14V6a3 3 0 1 1 6 0v8a5 5 0 1 1-6 0Zm3-5v7m0 0a1 1 0 1 0 0 2 1 1 0 0 0 0-2Z',
}
export const comparisonTransitionPaths = {
  down:'M5 6l14 12m-9 0h9V9',
  up:'M5 18 19 6m-9 0h9v9',
  neutral:'M5 9h14M5 15h14',
  unavailable:'M5 12h14',
}
export function comparisonValue(value, unit) {
  const separator=unit==='dS/m'?' ':''
  return `<strong class="comparison-value"><span class="comparison-amount">${format(value,'')}</span>${Number.isFinite(value)&&unit?`${separator}<span class="comparison-unit">${unit}</span>`:''}</strong>`
}

function revealComparisonMetrics(cards, initial, projected) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const frames = new Map()
  const animations = new Set()
  const observer = new IntersectionObserver(entries => {
    for (const {target, isIntersecting} of entries) {
      if (!isIntersecting) continue
      observer.unobserve(target)
      const index = cards.indexOf(target)
      const [key] = metrics[index]
      const from = initial[key], to = projected[key]
      const delay = index * 65
      const animation = target.animate(
        [{opacity:0,translate:'0 8px'},{opacity:1,translate:'0 0'}],
        {delay,duration:260,easing:'ease-out',fill:'backwards'},
      )
      animations.add(animation)
      animation.onfinish = () => animations.delete(animation)
      if (!Number.isFinite(from) || !Number.isFinite(to) || from===to) continue
      const amount = target.querySelector('.comparison-reading-after .comparison-amount')
      amount.textContent = format(from,'')
      const starts = performance.now() + delay
      const tick = (now) => {
        const progress = Math.max(0,Math.min(1,(now-starts)/540))
        amount.textContent = format(progress===1?to:from+(to-from)*(1-(1-progress)**3),'')
        if (progress<1) frames.set(target,requestAnimationFrame(tick))
        else frames.delete(target)
      }
      frames.set(target,requestAnimationFrame(tick))
    }
  }, {threshold:.15})
  cards.forEach(card=>observer.observe(card))
  return () => {
    observer.disconnect()
    for (const frame of frames.values()) cancelAnimationFrame(frame)
    for (const animation of animations) animation.cancel()
  }
}
const steps = ['Choose remedies','Simulate recovery','Compare results']
const storageKey = 'bwc.recovery.simulations.v1'
const readSaved = () => {
  try {const records=JSON.parse(localStorage.getItem(storageKey));return Array.isArray(records)?records:[]}
  catch {return []}
}
const trim = (n, digits=3) => n == null ? '—' : Number(n.toFixed(digits)).toString()
const chartBox = (id,title,math) => `<figure class="recovery-chart"><figcaption>${title} <button data-math="${math}" class="math-trigger" aria-label="Mathematics of ${title}">ƒ(x)</button></figcaption><div><canvas id="${id}" role="img" aria-label="${title}"></canvas></div></figure>`
const readingBox = ([key,label,unit], values) => `<div><span>${key==='ec' && !values.ece?'Probe EC':label}</span><strong>${format(values[key],unit)}</strong></div>`
const liveMetric = (key,label) => `<div class="live-metric">
  <span>${label}</span><div class="live-metric-reading" id="live-${key}"><strong>—</strong><span class="metric-direction" hidden></span></div>
  <button class="math-trigger" data-math="${key}" aria-label="Formula for ${label}">ƒ(x)</button>
</div>`

export function createRecovery(root, {home, startTest, followup}) {
  root.innerHTML = `
    <header class="recovery-head"><div><p id="recovery-field" class="eyebrow"></p><h1 id="recovery-title" tabindex="-1">Improve your soil</h1></div>
    <div class="recovery-head-actions"><button data-action="saved">Saved simulations</button><button data-action="home">← Soil profile</button></div></header>
    <nav class="recovery-steps" aria-label="Recovery stages">${steps.map((step,i)=>`<button data-stage="${i}"><span>0${i+1}</span> ${step}</button>`).join('')}</nav>
    <div id="recovery-content"></div><div id="recovery-tooltip" role="tooltip" hidden></div>
    <dialog id="recovery-dialog" aria-labelledby="recovery-dialog-title"><h2 id="recovery-dialog-title"></h2><div id="recovery-dialog-body"></div><form method="dialog"><button>Close</button></form></dialog>`
  const $ = (query) => root.querySelector(query)
  const content=$('#recovery-content'), tooltip=$('#recovery-tooltip'), dialog=$('#recovery-dialog')
  let context, initial, assumptions, selected, stage, total, speed, position, completed, playing, frame, timestamp, lastCycle, savedId
  let scenes=[], charts=[]
  let stopComparisonEntrance
  let scope,location
  const model = (n) => projectSamples(initial, selected, assumptions, n, scope, location)
  const series = (n) => Array.from({length:n+1},(_,i)=>model(i))
  const scopedRecords = () => readSaved().filter(record=>record?.fieldId===context.id && record?.source===context.source)

  function stop() {
    cancelAnimationFrame(frame)
    playing = false
    timestamp = undefined
  }

  function clean() {
    stop()
    stopComparisonEntrance?.()
    stopComparisonEntrance=undefined
    for (const scene of scenes) scene.destroy()
    for (const {chart} of charts) chart.destroy()
    scenes=[]; charts=[]; lastCycle=undefined
    if (dialog.open) dialog.close()
  }

  function mount(id, remedies=[]) {
    const scene = mountRecoveryScene($('#'+id), id, tooltip, initial, remedies)
    scenes.push(scene)
    return scene
  }

  function setStage(next, focus = true) {
    clean()
    stage = next
    if (next===0) choose()
    if (next===1) simulate()
    if (next===2) compare()
    $('#recovery-field').textContent=context.name+' · '+context.source
    updateSteps()
    if (!focus) return
    if (next===1) {
      const illustration=$('#recovery-live-scene')
      illustration.focus({preventScroll:true})
      illustration.scrollIntoView({block:'start', behavior:'instant'})
    } else {
      $('#recovery-title').focus({preventScroll:true})
      window.scrollTo({top:0, behavior:'instant'})
    }
  }

  function updateSteps() {
    root.querySelectorAll('[data-stage]').forEach((button,i)=>{
      if (i===stage) button.setAttribute('aria-current','step')
      else button.removeAttribute('aria-current')
      button.disabled = i===1 ? !canSimulate(initial) || !selected.length : i===2 && !completed
    })
  }

  function choose() {
    const ready=canSimulate(initial)
    const empty=metrics.every(([key])=>initial[key]==null)
    const ecLabel=initial.ece?(initial.ec>config.targetECe?'Above demonstration target':'Within demonstration target')
      : initial.ec!=null?'ECe needed for salinity modelling':'No salinity reading'
    content.innerHTML=`
      <div class="recovery-baseline">
        <div class="soil-scene recovery-scene" id="recovery-baseline-scene"></div>
        <div><p class="eyebrow">Current conditions</p><div class="baseline-focus"><strong>${format(initial.ec,'dS/m')}</strong><span class="recovery-tag">${ecLabel}</span></div>
        <div class="compact-readings">${metrics.slice(1).map(metric=>readingBox(metric,initial)).join('')}</div></div>
      </div>
      <details class="recovery-assumptions"><summary>Simulation assumptions</summary>
        <div><label><input type="checkbox" data-assumption="waterSuitable"> Suitable irrigation water</label><label><input type="checkbox" data-assumption="drainageAdequate"> Adequate drainage</label><label><input type="checkbox" data-assumption="evaporationMatters"> Surface evaporation matters</label></div>
        <p>Assumptions are adjustable. Probe readings cannot establish drainage, irrigation-water quality or soil type.</p>
      </details>
      ${initial.samples?.length>1?`<details class="recovery-assumptions"><summary>Treatment scope</summary><div>${initial.samples.map((p,i)=>`<label><input type="checkbox" data-treat="${i}" ${!scope||scope.includes(p.id)?'checked':''}> Sample ${i+1}</label>`).join('')}</div></details>`:''}
      ${context.intelligence?.persistence.length?`<p class="simulation-constants">${context.intelligence.persistence.length} sampled locations with recurring elevated salinity.</p>`:''}
      <div class="remedy-grid">${Object.entries(remedyInfo).map(([key,[name,caption,detail]])=>`
        <article class="remedy-card">
          <button class="remedy-select" data-remedy="${key}" aria-pressed="false" aria-describedby="remedy-note-${key}" ${ready?'':'disabled'}>
           ${remedyArt(key)}<span class="remedy-label"><strong>${name}</strong><small>${caption}</small><span class="remedy-recommend"></span></span><span class="remedy-check" aria-hidden="true">✓</span>
          </button>
          <button class="remedy-info" data-info="${key}" aria-label="About ${name}">i</button>
          <span class="remedy-tooltip" id="remedy-note-${key}" role="tooltip">${detail}</span>
        </article>`).join('')}</div>
      <div class="recovery-actions"><span id="recovery-selected" aria-live="polite"></span>
        ${!ready?'<button class="primary" data-action="test">Start soil test</button>':''}
        <button class="primary" data-action="begin">Simulate recovery →</button></div>`
    mount('recovery-baseline-scene').update(model(0),0,assumptions)
    root.querySelectorAll('[data-assumption]').forEach(input=>{input.checked=assumptions[input.dataset.assumption]})
    updateChoices(empty?'No test results yet.':'')
  }

  function updateChoices(empty='') {
    const recommendations=recommend(initial,assumptions,selected)
    for (const button of root.querySelectorAll('[data-remedy]')) {
      const name=button.dataset.remedy
      button.setAttribute('aria-pressed',String(selected.includes(name)))
      const recurring=name==='leach'&&context.intelligence?.persistence.length || name==='irrigate'&&context.intelligence?.dryPersistence.length
      button.querySelector('.remedy-recommend').textContent=recommendations.includes(name)?recurring?'Recommended · Recurring issue':'Recommended':'Optional'
    }
    $('#recovery-selected').textContent=empty || (canSimulate(initial)?selected.length+' selected':'More readings needed')
    $('[data-action="begin"]').disabled=!selected.length || !canSimulate(initial)
    updateSteps()
  }

  function registerChart(id, key, states, bars = false) {
    if (states[0][key] == null) return
    const chart = recoveryChart($('#'+id),key,model(0),states,bars)
    charts.push({chart,key})
  }

  function simulate() {
    const first=model(0)
    content.innerHTML=`
      <div class="recovery-sim">
        ${initial.samples?.length>1?`<label>View projection <select id="recovery-location"><option value="">All samples</option>${initial.samples.map((p,i)=>`<option value="${i}" ${p.id===location?'selected':''}>Sample ${i+1}</option>`).join('')}</select></label>`:''}
        <div class="simulation-view">
          <div class="soil-scene recovery-scene" id="recovery-live-scene" tabindex="-1" role="region" aria-label="Recovery simulation illustration"></div>
          <div class="treatment-legend">${selected.map(key=>`<span>${remedyInfo[key][0]}</span>`).join('')}</div>
          <div class="recovery-controls">
            <div class="transport-controls"><button class="primary" data-action="play">▶ Play</button><button data-action="restart">↺ Restart</button>
              <label>Speed <select id="recovery-speed"><option value="1">1×</option><option value="2">2×</option><option value="4">4×</option></select></label>
              <label>Days <input id="recovery-cycles" type="number" min="${config.minCycles}" max="${config.maxCycles}" step="1" value="${total}"></label></div>
            <label class="timeline-label">Simulated timeline <output id="recovery-cycle"></output><input id="recovery-timeline" type="range" min="0" max="${total}" step="1" value="${Math.floor(position)}"></label>
          </div>
        </div>
        <div class="simulation-data">
          <div class="simulation-numbers" aria-label="Simulation readings">
            ${liveMetric('ec','Modelled ECe')}
            ${liveMetric('reduction','Salinity reduction')}
            ${liveMetric('moisture','Modelled moisture')}
          </div>
          <p class="simulation-constants">Unchanged · pH ${format(first.ph,'')} · ${format(first.temperature,'°C')}</p>
          ${first.ec==null?'<p class="model-limitation">Salinity projection needs ECe. The saved probe EC is shown in Current conditions.</p>':chartBox('live-ec-chart','Salinity trajectory','ec')}
          ${first.moisture==null?'':chartBox('live-moisture-chart','Moisture trajectory','moisture')}
          <div class="recovery-actions"><button data-action="modify">← Modify treatment</button><button class="primary" data-action="compare">Compare results →</button></div>
        </div>
      </div>`
    $('#recovery-speed').value=String(speed)
    mount('recovery-live-scene',selected)
    registerChart('live-ec-chart','ec',[first]); registerChart('live-moisture-chart','moisture',[first])
    updateSimulation()
  }

  function updateMetric(key, value, prior, unit) {
    const reading=$('#live-'+key)
    const formatted=format(value,unit)
    const direction=Number.isFinite(value) && Number.isFinite(prior) && formatted!==format(prior,unit)
      ? value>prior?'up':'down' : ''
    reading.dataset.direction=direction
    reading.querySelector('strong').textContent=formatted
    const arrow=reading.querySelector('.metric-direction')
    arrow.hidden=!direction
    arrow.textContent=direction==='up'?'↑':direction==='down'?'↓':''
    arrow.setAttribute('aria-label',direction==='up'?'Increasing':direction==='down'?'Decreasing':'')
  }

  function updateSimulation() {
    const cycle = Math.floor(position)
    scenes[0].update(model(position),position,assumptions)
    if (position >= total) { stop(); completed=true }
    if (cycle !== lastCycle) {
      const previous=lastCycle===undefined || cycle===0 ? null : model(lastCycle)
      lastCycle=cycle
      const current=model(cycle)
      updateMetric('ec',current.ec,previous?.ec,'dS/m')
      updateMetric('reduction',current.reduction,previous?.reduction,'%')
      updateMetric('moisture',current.moisture,previous?.moisture,'%')
      $('#recovery-cycle').textContent='Day '+cycle+' of '+total
      $('#recovery-timeline').setAttribute('aria-valuetext','Simulated day '+cycle+' of '+total)
      $('#recovery-timeline').value=String(cycle)
      const states=series(cycle)
      for (const {chart,key} of charts) updateRecoveryChart(chart,key,states,model(0)[key],total)
      updateSteps()
    }
    $('[data-action="play"]').textContent=playing?'Ⅱ Pause':position>=total?'▶ Replay':'▶ Play'
    $('[data-action="compare"]').disabled=!completed
  }

  function tick(now) {
    if (!playing) return
    if (timestamp!=null) position=Math.min(total,position+Math.min(60,now-timestamp)*speed/config.cycleMs)
    timestamp=now
    updateSimulation()
    if (playing) frame=requestAnimationFrame(tick)
  }

  function play() {
    if (position>=total) position=0
    playing=true
    updateSimulation()
    frame=requestAnimationFrame(tick)
  }

  function compare() {
    location=null
    const before=model(0), after=model(total)
    const ecLabel=initial.ece?'Salinity':'Probe EC'
    const figure = (id,title,reading,day='') => `<figure class="comparison-scene-card">
      <figcaption>${title}${day?'<span>'+day+'</span>':''}</figcaption>
      <div id="${id}" class="soil-scene recovery-scene"></div>
      <div class="comparison-scene-values">
        <div class="comparison-scene-primary"><span>${ecLabel}</span><strong>${format(reading.ec,'dS/m')}</strong></div>
        <div class="comparison-scene-secondary">${metrics.slice(1).map(metric=>readingBox(metric,reading)).join('')}</div>
      </div>
    </figure>`
    content.innerHTML=`
      <div class="comparison-page">
      <div class="comparison-scenes">
        ${figure('recovery-before','Before treatment',initial)}
        ${figure('recovery-after','After simulation',after,'Day '+total)}
      </div>
      <div class="reduction-summary">
        <strong>${format(after.reduction,'%')}</strong>
        <div><h2>Salinity reduction</h2><p>${after.reduction==null?'Projection unavailable':'Projected mathematical improvement'}</p></div>
        <button class="math-trigger" data-math="reduction" aria-label="Reduction formula">ƒ(x)</button>
      </div>
      <div class="comparison-metrics" aria-label="Reading comparisons">${metrics.map(([key,label,unit])=>{
        const first=initial[key], next=after[key], difference=first==null || next==null?null:next-first
        const direction=difference==null || difference===0?'neutral':difference<0?'down':'up'
        const change=difference==null?'Projection unavailable':direction==='neutral'?'Unchanged':
          (direction==='down'?'↓ ':'↑ ')+format(Math.abs(difference),key==='moisture'?'pp':unit)
        const transition=difference==null?'unavailable':direction
        return `<article class="comparison-metric" data-direction="${direction}">
          <div class="comparison-metric-name"><span class="comparison-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="${comparisonIconPaths[key]}"/></svg></span><h2>${key==='ec'?ecLabel:label}</h2></div>
          <div class="comparison-reading comparison-reading-before">
            <span class="comparison-reading-label">Before</span>
            ${comparisonValue(first,unit)}
          </div>
          <div class="comparison-transition" aria-hidden="true"><span class="comparison-arrow"><svg viewBox="0 0 24 24"><path d="${comparisonTransitionPaths[transition]}"/></svg></span></div>
          <div class="comparison-reading comparison-reading-after">
            <span class="comparison-reading-label">After</span>
            <span class="comparison-visually-hidden">${format(next,unit)}</span>
            <span aria-hidden="true">${comparisonValue(next,unit)}</span>
            <small>${change}</small>
          </div>
        </article>`
      }).join('')}</div>
      ${initial.ece&&initial.samples?.length>1?'<label>Salinity comparison <select id="comparison-mode"><option value="overall">Overall</option><option value="sites">By sample</option></select></label>':''}
      <div class="comparison-charts">
      ${after.ec==null?'':chartBox('recovery-bar','Before and after ECe','reduction')+chartBox('recovery-trajectory','Treatment trajectory','ec')}
      ${after.moisture==null?'':chartBox('recovery-moisture','Moisture comparison','moisture')}</div>
      <div class="recovery-actions comparison-actions"><button data-math="overview">ƒ(x) Explore mathematics</button><button data-action="modify">Modify treatment</button><button data-action="again">Run again</button>
      ${context.allowFollowup&&initial.samples?.length?'<button data-action="followup">Save follow-up locations</button>':''}<button class="primary" data-action="save">Save simulation</button><span id="recovery-saved-status" role="status"></span></div></div>`
    mount('recovery-before').update(before,0,assumptions)
    mount('recovery-after').update(after,total,assumptions)
    const states=series(total)
    registerChart('recovery-bar','ec',states,true)
    registerChart('recovery-trajectory','ec',states)
    registerChart('recovery-moisture','moisture',states,true)
    stopComparisonEntrance=revealComparisonMetrics([...root.querySelectorAll('.comparison-metric')],initial,after)
  }

  function panel(title, nodes) {
    $('#recovery-dialog-title').textContent=title
    $('#recovery-dialog-body').replaceChildren(...nodes)
    if (!dialog.open) dialog.showModal()
  }

  function paragraph(text, tag='p') {
    return Object.assign(document.createElement(tag),{textContent:text})
  }

  function mathematics(kind) {
    if(initial.samples?.length){
      const n=stage===2?total:Math.floor(position), samples=initial.samples.filter(p=>!location||p.id===location)
      const steps=samples.map(p=>{
        const r=projectSamples(initial,selected,assumptions,n,scope,p.id)
        return paragraph('Sample '+p.label+': '+format(p.ec,'dS/m')+' → '+format(r.ec,'dS/m')+' · Moisture '+format(p.moisture,'%')+' → '+format(r.moisture,'%'),'samp')
      })
      panel('Mathematics of recovery',[paragraph('E(n) = Eb + (E₀ − Eb)(1 − r)ⁿ','code'),paragraph('E₀ is the sampled ECe, Eb the smaller of the residual or starting ECe, and r the assumed removal fraction. Excluded samples keep their starting values.'),...steps,
        paragraph('Mean projected ECe: '+format(model(n).ec,'dS/m')+' · Aggregate reduction: '+format(model(n).reduction,'%')),paragraph('Each sample is projected separately. The percentage compares the starting and projected means.')])
      return
    }
    const n=stage===2?total:Math.floor(position)
    const s=model(n)
    const sections={
      ec:['Geometric decay','E(n) = Eb + (E0 − Eb)(1 − r)ⁿ',
        'E0: initial ECe. Eb: effective residual ECe. r: assumed removal per model step. n: simulated days.',
        s.ec==null?'A saturation extract ECe reading is required.':[
          trim(s.floor)+' + ('+trim(initial.ec)+' − '+trim(s.floor)+') × (1 − '+trim(s.removal)+')^'+n,
          '= '+trim(s.floor)+' + '+trim(initial.ec-s.floor)+' × '+trim((1-s.removal)**n,5),
          '= '+format(s.ec,'dS/m'),
        ],
        'The effective floor cannot exceed the initial ECe. Assumed residual ECe is '+config.residualECe+' dS/m. The illustrative removal fraction is '+config.removal*100+'% with freshwater leaching and adequate drainage. It is zero otherwise.'],
      reduction:['Percentage change','Reduction = 100 × (E0 − E(n)) ÷ E0',
        'E0 and E(n) are initial and modelled ECe in dS/m.',
        s.reduction==null?'A positive initial ECe is needed for a percentage.':[
          '100 × ('+trim(initial.ec)+' − '+trim(s.ec)+') ÷ '+trim(initial.ec),
          '= 100 × '+trim((initial.ec-s.ec)/initial.ec,5),
          '= '+format(s.reduction,'%'),
        ],
        'Each simulated day represents one model step. Field recovery can follow a different timeline. The reference stays at its starting value.'],
      moisture:['Moisture over simulated days','M(n) = T + (M0 − T)(1 − k)ⁿ',
        'M0: initial moisture. T: assumed destination. k: fraction of the remaining gap closed in one simulated day.',
        s.moisture==null?'A moisture reading is required.':[
          trim(s.destination)+' + ('+trim(initial.moisture)+' − '+trim(s.destination)+') × (1 − '+trim(s.moistureRate)+')^'+n,
          '= '+trim(s.destination)+' + ('+trim(initial.moisture-s.destination)+') × '+trim((1-s.moistureRate)**n,5),
          '= '+format(s.moisture,'%'),
        ],
        'Suitable irrigation closes '+config.irrigationGain*100+'% of the gap to '+config.targetMoisture+'% moisture per simulated day, or '+config.mulchedIrrigationGain*100+'% with mulch. Without irrigation, assumed evaporation removes '+config.evaporation*100+'% of remaining moisture per simulated day, or '+config.mulchedEvaporation*100+'% with mulch. These coefficients are illustrative.'],
    }
    const keys=kind==='overview'?Object.keys(sections):[kind]
    const nodes=keys.flatMap(key=>{
      const [title,equation,definitions,substitution,limitation]=sections[key]
      return [paragraph(title,'h3'),paragraph(equation,'code'),paragraph(definitions),
        ...[substitution].flat().map(step=>paragraph(step,'samp')),paragraph(limitation)]
    })
    if (kind==='overview' && n>0 && s.ec!=null) nodes.push(paragraph('Rate of change','h3'),
      paragraph('Day '+(n-1)+' → '+n+': '+trim(s.ec-model(n-1).ec)+' dS/m per simulated day. A shallower slope means less salinity is removed per model step.'))
    panel('Mathematics of recovery',nodes)
  }

  function showSaved() {
    const records=scopedRecords()
    const buttons=records.map(record=>{
      const button=paragraph(new Date(record.created).toLocaleString()+' · '+record.cycles+' simulated days','button')
      button.type='button'
      button.addEventListener('click',()=>{
        initial=record.initial
        assumptions={...config.assumptions,...record.assumptions}
        selected=record.remedies.filter(key=>Object.hasOwn(remedyInfo,key))
        total=record.cycles; position=total; completed=true; savedId=record.id;scope=record.scope;location=null
        setStage(2)
        $('#recovery-saved-status').textContent='Saved scenario'
      })
      return button
    })
    panel('Saved simulations',buttons.length?buttons:[paragraph('No saved simulations for this field and data source.')])
  }

  function save() {
    try {
      const record={id:savedId??crypto.randomUUID(),fieldId:context.id,source:context.source,
        created:new Date().toISOString(),initial,assumptions,remedies:selected,cycles:total,scope}
      localStorage.setItem(storageKey,JSON.stringify([record,...readSaved().filter(row=>row?.id!==record.id)]))
      savedId=record.id
      $('#recovery-saved-status').textContent='Saved'
    } catch {
      $('#recovery-saved-status').textContent='Browser storage is unavailable.'
    }
  }

  const resetRun = () => {stop(); position=0; completed=false; savedId=undefined}
  const actions = {
    home,
    test:startTest,
    saved:showSaved,
    begin() {setStage(1);play()},
    play() {if(playing){stop();updateSimulation()}else play()},
    restart() {const running=playing;resetRun();updateSimulation();if(running)play()},
    compare() {setStage(2)},
    modify() {setStage(0)},
    again() {resetRun();setStage(1);play()},
    save,
    followup() {
      const points=[...initial.samples].filter(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)).sort((a,b)=>b.ec-a.ec).slice(0,3).map(({x,y})=>({x,y}))
      try{followup(points);$('#recovery-saved-status').textContent='Follow-up locations saved'}
      catch{$('#recovery-saved-status').textContent='Could not save follow-up locations'}
    },
  }

  root.addEventListener('click',event=>{
    const button=event.target.closest('button')
    if (!button || button.disabled) return
    const {stage:next,remedy,info,action,math}=button.dataset
    if (next!=null && Number(next)!==stage) setStage(Number(next))
    if (remedy) {
      selected=selected.includes(remedy)?selected.filter(key=>key!==remedy):[...selected,remedy]
      resetRun(); updateChoices()
    }
    if (info) panel(remedyInfo[info][0],[paragraph(remedyInfo[info][2])])
    if (action) actions[action]()
    if (math) {if (playing) {stop();updateSimulation()} mathematics(math)}
  })
  root.addEventListener('change',event=>{
    const control=event.target
    if(control.id==='comparison-mode'){
      const canvas=$('#recovery-bar'), old=charts.find(item=>item.chart.canvas===canvas)
      if(old){old.chart.destroy();charts=charts.filter(item=>item!==old)}
      if(control.value==='overall')registerChart('recovery-bar','ec',series(total),true)
      else charts.push({chart:sampleProjectionChart(canvas,initial.samples,initial.samples.map(p=>projectSamples(initial,selected,assumptions,total,scope,p.id).ec)),key:'ec'})
    }
    if(control.hasAttribute('data-treat')){
      scope=[...root.querySelectorAll('[data-treat]:checked')].map(x=>initial.samples[Number(x.dataset.treat)].id)
      resetRun();updateChoices()
    }
    if(control.id==='recovery-location'){
      location=control.value===''?null:initial.samples[Number(control.value)].id
      setStage(1,false)
    }
    if (control.dataset.assumption) {
      assumptions[control.dataset.assumption]=control.checked
      resetRun();updateChoices()
    }
    if (control.id==='recovery-speed') speed=Number(control.value)
    if (control.id==='recovery-cycles') {
      total=Number.isFinite(control.valueAsNumber) ? Math.min(config.maxCycles,Math.max(config.minCycles,Math.round(control.valueAsNumber))) : config.initialCycles
      stop();position=Math.min(position,total);completed=position===total;savedId=undefined;lastCycle=undefined
      control.value=String(total)
      $('#recovery-timeline').max=String(total)
      updateSimulation()
    }
  })
  root.addEventListener('input',event=>{
    if (event.target.id==='recovery-timeline') {
      stop();position=event.target.valueAsNumber
      updateSimulation()
    }
  })
  return {
    open(nextContext) {
      context=nextContext
      initial=context.baseline
      scope=location=null
      assumptions={...config.assumptions}
      selected=recommend(initial,assumptions)
      total=config.initialCycles; speed=1
      resetRun();setStage(0,false)
    },
    close:clean,
    resume:()=>setStage(stage,false),
  }
}
