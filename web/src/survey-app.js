import './survey.css'
import './dashboard.css'
import { renderDashboard, demoEnabled, exhibitionSample, surveyReading } from './dashboard.js'
import { createRecovery } from './recovery.js'
import { createFieldAnalysis } from './field-analysis-view.js'
import { createVirtualSampling } from './virtual-field-view.js'
import { soilIntelligence,keys } from './soil-intelligence.js'
import { createTestComparison } from './recorded-comparison.js'
import { exhibitionHistory } from './analysis-data.js'
import { createSensorPanel } from './sensor-panel.js'
import { acquireStableReadings, createSerialAcquisition, createSimulatedSource } from './test-acquisition.js'
import { stabilitySettings, transportLabels } from './acquisition-config.js'
import { comparisonLimits, demoReading, fieldFinding, pointFromCapture, saltCycles, sameSurveyField, surveyStats, surveyGradients, previousSurveyChange, withFieldProfiles, surveysForField } from './survey-model.js'

const $ = (q) => document.querySelector(q)
const storageKey = 'beyond-the-white-crust.field-surveys.v1'
const load = () => {
  try { const data = JSON.parse(localStorage.getItem(storageKey)); return data?.surveys instanceof Array ? data : {surveys:[]} }
  catch { return {surveys:[]} }
}
let state = withFieldProfiles(load(), () => crypto.randomUUID())
const field = () => state.fields.find((f)=>f.id===state.selectedFieldId)
const fieldSurveys = () => surveysForField(state,state.selectedFieldId)
let active = fieldSurveys().find((s)=>s.id===state.activeId) ?? fieldSurveys()[0]
let pending, controller, page, freshSurvey = false
let viewedTest
const fieldForm = $('#field-form')
const pointForm = $('#point-form')
const hardware = createSerialAcquisition()
const sensor = createSensorPanel({ forget: hardware.forget })
const num = (n) => n.toLocaleString('en-IN', {maximumFractionDigits: 3})
const when = (s) => new Date(s.created).toLocaleDateString('en-IN', {day:'numeric',month:'short',year:'numeric'})
const points = () => [...(active?.points ?? [])].sort((a,b) => a.distance - b.distance)
const pointName = (p) => p.label || 'Point at ' + num(p.distance) + ' m'
const el = (tag, value) => Object.assign(document.createElement(tag), {textContent: value ?? ''})
function persist() {
  state.activeId = active?.id
  try { localStorage.setItem(storageKey, JSON.stringify(state)); $('#storage-alert').hidden = true }
  catch { $('#storage-alert').textContent = 'Browser storage is unavailable. Print your report before closing the app.'; $('#storage-alert').hidden = false }
}
function setActive(s) {
  active = s
  if (s?.fieldId) state.selectedFieldId = s.fieldId
  freshSurvey = false
  if (s && !state.surveys.some((v) => v.id === s.id)) state.surveys.unshift(s)
  persist()
  fillDetails()
  resetPoint()
}
function fillDetails() {
  fieldForm.reset()
  fieldForm.elements.namedItem('field').value=field()?.name??''
  if (active) for (const key of ['field','crop','landmark','direction','depth','water','notes']) fieldForm.elements[key].value = active.details[key] ?? ''
}
function resetPoint() {
  pointForm.reset()
  pending = undefined
  $('#acquire-status').textContent = ''
}
function show(which, focus = true) {
  if (controller) return
  if ((which === 'sample' && (!active || freshSurvey)) || (which === 'report' && (!active?.points.length || freshSurvey))) return
  if (page === 'sample' && which !== 'sample' && pending) { $('#acquire-status').textContent = 'Save or discard this reading before leaving.'; return }
  if (page === 'recovery' && which !== 'recovery') recovery.close()
  if (page === 'field-analysis' && which !== 'field-analysis') fieldAnalysis.close()
  if (page === 'test-comparison' && which !== 'test-comparison') testComparison.close()
  if (page === 'virtual-test' && which !== 'virtual-test') virtualSampling.close()
  stopPresentation()
  page = which
  document.body.classList.toggle('virtual-testing',page==='virtual-test')
  if (page === 'home') freshSurvey = false
  $('#survey-nav').hidden = ['home','recovery','field-analysis','virtual-test','test-comparison'].includes(page)
  for (const id of ['home','setup','sample','report','recovery','field-analysis','virtual-test','test-comparison']) $('#' + id).hidden = id !== page
  for (const button of document.querySelectorAll('[data-show]')) {
    const id = button.dataset.show
    if (id === page) button.setAttribute('aria-current','step')
    else button.removeAttribute('aria-current')
    button.disabled = (id === 'sample' && (!active || freshSurvey)) || (id === 'report' && (!active?.points.length || freshSurvey))
  }
  $('#new-survey').hidden = !active || ['recovery','field-analysis','test-comparison'].includes(page)
  renderFieldNav()
  if (page === 'home') renderHome()
  if (page === 'setup') renderSaved()
  if (page === 'sample') renderSample()
  if (page === 'report') renderReport()
  if (page === 'recovery') openRecovery()
  if (page === 'field-analysis') openFieldAnalysis()
  if (page === 'virtual-test') virtualSampling.open(field(),soilIntelligence(active,fieldSurveys(),field()?.followups).suggestions)
  if (page === 'test-comparison') openTestComparison()
  if (focus) { $(page==='field-analysis'?'#analysis-title':'#'+page+'-title').focus(); window.scrollTo(0,0) }
}
function renderSaved() {
  $('#saved-area').hidden = !fieldSurveys().length
  $('#saved-list').replaceChildren(...fieldSurveys().map((s) => {
    const b = el('button', s.details.field + ' · ' + when(s) + ' · ' + s.points.length + ' points' + (s.mode === 'demo' ? ' · Demo' : ''))
    b.type = 'button'
    b.addEventListener('click', () => { setActive(s); show(s.points.length ? 'report' : 'sample') })
    return b
  }))
}
fieldForm.addEventListener('submit', (event) => {
  event.preventDefault()
  const d = Object.fromEntries([...new FormData(fieldForm)].map(([k,v]) => [k,v.trim()]))
  if (!field()) return
  if (!d.field || !d.landmark) { (d.field ? fieldForm.elements.landmark : fieldForm.elements.field).focus(); return }
  d.depth = Number(d.depth)
  if (!Number.isFinite(d.depth) || d.depth <= 0) return
  const mode = 'demo'
  const canUpdate = !freshSurvey && active && active.fieldId === field().id && active.mode === mode && (!active.points.length ||
    ['field','landmark','depth','direction'].every((k)=>active.details[k]===d[k]))
  if (canUpdate) { active.details = d; setActive(active) }
  else setActive({ id:crypto.randomUUID(), created:new Date().toISOString(), fieldId:field().id, mode, details:d, points:[] })
  show('sample')
})
$('#example').addEventListener('click', () => {
  let demo=state.fields.find((f)=>f.demo)
  if (!demo) { demo={id:crypto.randomUUID(),name:'Exhibition field',farmer:'',location:'',demo:true}; state.fields.push(demo) }
  const example = { fieldId:demo.id, id:crypto.randomUUID(), created:new Date().toISOString(), mode:'demo',
    details:{ field:'Exhibition field', crop:'Maize', landmark:'Irrigation inlet', direction:'Toward the field boundary', depth:10, water:'Same preparation for each cup', notes:'Example only; cups A, B and C represent three points in one field.' }, points:[] }
  setActive(example)
  show('sample')
})
$('#new-survey').addEventListener('click', () => {
  $('#profile-test').click()
})
for (const button of document.querySelectorAll('[data-show]')) button.addEventListener('click', () => show(button.dataset.show))
$('#generate').addEventListener('click', () => show('report'))
$('#print').addEventListener('click', () => window.print())
$('#sensor-panel').addEventListener('close', () => { if (page === 'sample') renderSample() })
function renderSample() {
  renderFieldNav()
  const d = active.details
  const demo = active.mode === 'demo'
  const target = sensor().transport
  $('#sample-context').textContent = d.field + ' · Start at ' + d.landmark + ' · ' + num(d.depth) + ' cm sampling depth'
  $('#source-chip').textContent = demo ? 'Demo data' : target === 'simulated' ? 'No live source selected' : transportLabels[target] + ' · Live'
  $('#capture-hint').textContent = demo ? 'Use distances 0, 10 and 20 m for cups A, B and C. These readings are simulated.'
    : target === 'simulated' ? 'Choose USB or Bluetooth in Sensor setup to collect live readings.'
    : 'Place the probe at the survey depth and keep it still until five readings settle.'
  $('#capture').disabled = Boolean(controller || pending || (!demo && target === 'simulated'))
  $('#sensor-setup').disabled = Boolean(controller)
  for (const input of pointForm.querySelectorAll('input')) input.disabled = Boolean(controller || pending)
  $('#cancel-capture').hidden = !controller
  $('#save-point').hidden = !pending
  $('#discard-point').hidden = !pending
  const list = points()
  $('#point-count').textContent = list.length === 1 ? '1 point' : list.length + ' points'
  $('#generate').disabled = !list.length || !!controller || !!pending
  $('#point-list').replaceChildren(...(list.length ? list.map((p) => {
    const item = el('div')
    item.className = 'point-row'
    item.append(el('strong', pointName(p) + ' · ' + num(p.distance) + ' m'), el('span', num(p.ec) + ' dS/m · ' + num(p.moisture) + '% · ' + num(p.temperature) + ' °C'))
    return item
  }) : [el('p','No points yet. Capture and save the reading for the first location.')]))
}
pointForm.addEventListener('submit', async (e) => {
  e.preventDefault()
  if (controller || pending || page !== 'sample') return
  const distance = pointForm.elements.distance.valueAsNumber
  if (!Number.isFinite(distance) || distance < 0) return
  if (points().some((p) => p.distance === distance)) {
    $('#acquire-status').textContent = 'A point at this distance already exists. Use a different distance.'
    return
  }
  const { transport, mode, values, rates } = sensor()
  const demo = active.mode === 'demo'
  if (!demo && transport === 'simulated') return
  const label = pointForm.elements.label.value.trim(), notes = pointForm.elements.notes.value.trim()
  const simulated = demo && (mode === 'custom' ? values : demoReading(distance))
  const source = demo ? createSimulatedSource({ readings:simulated, provenance:{ ecMethod:'bulk-soil-probe', comparisonGroup:'demo-transect' } }) : hardware.source(transport, rates[transport])
  const request = controller = new AbortController()
  renderSample()
  try {
    const result = await acquireStableReadings({source, signal:request.signal, onProgress(status) {
      $('#acquire-status').textContent = status.phase === 'stabilising' ? 'Checking stability: ' + status.count + ' / ' + stabilitySettings.samples + ' readings'
        : status.phase === 'connecting' ? 'Choose the serial port if prompted.' : status.phase === 'invalid' ? 'Waiting for a valid reading…' : 'Waiting for readings…'
    }})
    if (result.provenance.simulated !== demo) throw new Error('This device sent simulated readings. Nothing was saved to the live survey.')
    if (Number.isFinite(simulated?.ph)) result.readings.ph = simulated.ph
    pending = pointFromCapture({distance,label,notes,result,id:crypto.randomUUID(),depth:active.details.depth})
    $('#acquire-status').textContent = 'Ready to save: ' + num(pending.ec) + ' dS/m · ' + num(pending.moisture) + '% moisture · ' + num(pending.temperature) + ' °C (' + pending.count + '-reading average)'
  } catch (error) {
    $('#acquire-status').textContent = request.signal.aborted ? 'Reading cancelled. Nothing was saved.' : error.message
  } finally {
    controller = undefined
    renderSample()
  }
})
$('#cancel-capture').addEventListener('click', () => controller?.abort())
$('#discard-point').addEventListener('click', () => { pending = undefined; $('#acquire-status').textContent = 'Reading discarded.'; renderSample() })
$('#save-point').addEventListener('click', () => {
  if (!pending || !active) return
  active.points.push(pending)
  persist()
  resetPoint()
  $('#acquire-status').textContent = 'Point saved. Move to the next distance.'
  show('sample', false)
  pointForm.elements.distance.focus()
})

function chart(root, values, key, xKey, xLabel, yLabel, second) {
  const ns = 'http://www.w3.org/2000/svg'
  function svgNode(type, attrs, text) {
    const node = document.createElementNS(ns,type)
    for (const [k,v] of Object.entries(attrs)) node.setAttribute(k,v)
    if (text != null) node.textContent = text
    return node
  }
  const svg = svgNode('svg',{viewBox:'0 0 440 205',role:'img','aria-label': yLabel + ' by ' + xLabel})
  const mx = Math.max(1,...values.map((p)=>p[xKey]))
  const my = Math.max(0.01,...values.flatMap((p)=>second ? [p[key],p[second]] : [p[key]])) * 1.14
  const x = (n) => 55 + n/mx*345
  const y = (n) => 157 - n/my*128
  for (let i=0;i<=4;i++) {
    const tick=my*i/4, tx=mx*i/4
    svg.append(svgNode('line',{x1:55,y1:y(tick),x2:405,y2:y(tick),class:'rule'}),
      svgNode('text',{x:48,y:y(tick)+4,'text-anchor':'end'},num(tick)),
      svgNode('text',{x:x(tx),y:173,'text-anchor':'middle'},num(tx)))
  }
  svg.append(svgNode('text',{x:55,y:17},yLabel), svgNode('text',{x:225,y:198,'text-anchor':'middle'},xLabel))
  for (const [i,k] of (second ? [key,second] : [key]).entries()) {
    const color = i ? '#a46030' : '#326e5a'
    if (second) svg.append(svgNode('polyline',{points:values.map((p)=>x(p[xKey])+','+y(p[k])).join(' '),fill:'none',stroke:color,'stroke-width':2}))
    for (const p of values) {
      const dot=svgNode('circle',{cx:x(p[xKey]),cy:y(p[k]),r:5,fill:color})
      dot.append(svgNode('title',{},(p.label ? p.label + ' · ' : '') + num(p[xKey]) + ': ' + num(p[k])))
      svg.append(dot)
    }
  }
  root.replaceChildren(svg)
}
function renderReport() {
  const d = active.details, list=points(), f=fieldFinding(list)
  $('#report-evidence').replaceChildren(...insightSet(active).slice(1).map((card)=>{
    const box=el('details')
    box.append(el('summary',card.title+': '+card.tag),...card.paragraphs.map((t)=>el('p',t)))
    return box
  }))
  $('#report-title').textContent = d.field + ' · Soil profile'
  $('#report-meta').textContent = when(active) + ' · ' + list.length + (list.length===1?' sampled point':' sampled points')
  $('#report-source').textContent = active.mode === 'demo' ? 'Demo data · Not field measurements' : 'Live soil probe'
  $('#report-context').textContent = [ 'Start: ' + d.landmark, d.direction, 'Depth: ' + num(d.depth) + ' cm', d.crop && 'Crop: ' + d.crop, d.water && 'Rain / irrigation: ' + d.water, d.notes && 'Notes: ' + d.notes, field()?.farmer && 'Farmer or farm: ' + field().farmer, field()?.location && 'Location: ' + field().location ].filter(Boolean).join(' · ')
  const options = {
    single:['Take another sample','One point can document its location, but it cannot support a comparison.', 'Sample at a second known distance from the same landmark.'],
    conditions:['Resample under comparable conditions','Moisture, temperature or the measurement method differed between points. The report does not rank them.', 'Retest at the same depth under similar conditions before attributing differences to salts.'],
    close:['Readings are too close to prioritise a point','The gap between the two highest readings is within the report’s repeatability screen.', 'Repeat the samples before deciding where to investigate.'],
    lead:['Check ' + (f.point && pointName(f.point)) + ' first',
      f.point && 'At ' + num(f.point.distance) + ' m from ' + d.landmark + ', this point had the highest EC among the points passing the comparison rule. It was ' + num(f.gap) + ' dS/m above the next highest.',
      'Resample at the same location and depth. If it stays higher, confirm with a lab soil test before changing irrigation or applying amendments.']
  }
  const [title, explanation, next] = options[f.kind]
  $('#finding-title').textContent = title; $('#finding').textContent = explanation; $('#next-step').textContent = 'Next step: ' + next
  chart($('#ec-chart'),list,'ec','distance','Distance from landmark (m)','Soil EC (dS/m)')
  chart($('#water-chart'),list,'moisture','distance','Distance from landmark (m)','Moisture (%)')
  $('#report-rows').replaceChildren(...list.map((p) => {
    const row=el('tr')
    row.append(...[pointName(p),num(p.distance),num(p.ec),num(p.moisture),num(p.temperature),p.notes || '—'].map((v)=>el('td',v)))
    return row
  }))
  $('#report-maths').replaceChildren(
    el('p','Each result is the mean of the last five stable probe readings. These are repeated readings at one point, not five separate locations.'),
    ...list.map((p)=>el('p',pointName(p)+': '+(p.samples?.length ? '('+p.samples.map(num).join(' + ')+') ÷ '+p.count+' ≈ ' : '')+num(p.ec)+' dS/m.')),
    el('p','Prototype screening rule: same depth and measurement method, moisture within '+comparisonLimits.moisture+' percentage points and temperature within '+comparisonLimits.temperature+' °C across points. These are comparison filters, not crop limits.'))
}
function profileSurvey() {
  if(viewedTest) return viewedTest
  if (active?.points.length) return active
  const candidates = fieldSurveys().filter((s)=>s.points.length)
  return active ? candidates.find((s)=>s.mode===active.mode && sameSurveyField(s.details,active.details)) : candidates[0]
}
const signed = (x) => (x > 0 ? '+' : x < 0 ? '−' : '') + num(Math.abs(x))
const valueText = (x,unit) => num(x) + ' ' + unit

function insightSet(survey) {
  const p=survey?.points ?? []
  const ec=surveyStats(p,'ec'), moisture=surveyStats(p,'moisture'), temp=surveyStats(p,'temperature')
  const finding=fieldFinding(p), change=survey?previousSurveyChange(survey,surveysForField(state,survey.fieldId)):null
  const gradients=surveyGradients(p)
  const quality=p.filter((v)=>Number.isFinite(v.spread))
  const largest=quality.length?Math.max(...quality.map((v)=>v.spread)):null
  const followUp=finding.kind==='lead'?'Recheck '+pointName(finding.point):
    finding.kind==='conditions'?'Conditions differ':finding.kind==='close'?'No clear lead':
    p.length?'Sample another point':'No test yet'
  const detail=finding.kind==='lead'
    ? pointName(finding.point)+' had the highest EC under comparable conditions, '+valueText(finding.gap,'dS/m')+' above the next point. Confirm with a lab soil test before changing irrigation or applying amendments.'
    : finding.kind==='conditions'?'Retest under similar moisture and temperature, with the same depth and method. The app has not ranked these points.'
    : finding.kind==='close'?'The gap between the two highest readings is within the repeatability screen. Repeat the samples before prioritising a spot.'
    : 'Capture multiple points in one field to see where a follow-up could be useful.'
  return [
    {title:'Follow-up priority', tag:followUp, paragraphs:[detail], caution:finding.kind==='lead'||finding.kind==='conditions'},
    {title:'Conductivity', tag:ec?valueText(ec.mean,'dS/m')+' mean':'Awaiting readings', paragraphs:ec?[
      'Across '+ec.n+' sampled points: median '+valueText(ec.median,'dS/m')+', lowest '+valueText(ec.min,'dS/m')+', highest '+valueText(ec.max,'dS/m')+'.',
      'The spread from lowest to highest is '+valueText(ec.range,'dS/m')+(ec.sd===null?'.':'; sample standard deviation is '+valueText(ec.sd,'dS/m')+'.'),
      'The mean gives each sampled point equal weight. It is not an estimate of the entire field, salt mass or crop yield.'
    ]:['Soil EC describes how easily electricity passes through soil. It can help compare samples taken under similar conditions.']},
    {title:'Moisture & temperature', tag:moisture?num(moisture.mean)+'% · '+valueText(temp.mean,'°C'):'Sampling conditions', paragraphs:moisture?[
      'Moisture spans '+num(moisture.min)+'–'+num(moisture.max)+'% ('+num(moisture.range)+' percentage points). Temperature spans '+num(temp.min)+'–'+num(temp.max)+' °C.',
      (moisture.range>comparisonLimits.moisture||temp.range>comparisonLimits.temperature
        ? 'Some readings were taken under different conditions. A higher EC may not be due to salt alone. Resample before ranking the points.'
        : 'The spreads are within the app’s moisture and temperature comparison filters. These filters do not tell whether conditions are good for a crop.')
    ]:['Record these alongside EC. A difference in moisture or temperature can affect a comparison.']},
    {title:'Reading consistency', tag:largest===null?'Check repeat readings':valueText(largest,'dS/m')+' max spread', paragraphs:largest===null?[
      'Once a test is complete, this shows how closely repeated readings at each point agree.'
    ]:[
      'The largest high-to-low EC spread within a capture was '+valueText(largest,'dS/m')+'. This is repeatability at one spot, not lab-verified accuracy.',
      ...quality.map((v)=>pointName(v)+': '+v.count+' stable readings; spread '+valueText(v.spread,'dS/m')+'.')
    ]},
    {title:'Since last visit', tag:change?.matched.length?(change.matched.length>1?signed(change.meanDelta)+' dS/m mean change':'1 matched point'):'No comparable visit', paragraphs:change?.matched.length?[
      'Compared with '+when(change.previous)+': '+change.matched.length+' of '+p.length+' current points matched by distance, source, method, depth and similar conditions.',
      ...(change.matched.length>1?['Mean change across matched points: '+signed(change.meanDelta)+' dS/m.']:[]),
      ...change.matched.map((v)=>pointName(v.point)+': '+signed(v.delta)+' dS/m.'),
      'Two visits describe a change, not a long-term trend or proof of salt buildup.'
    ]:[change?'The last visit did not have points measured at matching distances under comparable conditions.':'Repeat this survey from the same landmark and direction to build a like-for-like comparison.']},
    {title:'Distance gradient', tag:gradients.length?gradients.length+' comparable '+(gradients.length===1?'segment':'segments'):'Optional spatial view', paragraphs:[
      'Gradient = (EC at the next point − EC at the previous point) ÷ distance between them.',
      ...gradients.map(({start,end,slope})=>num(start.distance)+'–'+num(end.distance)+' m: ('+num(end.ec)+' − '+num(start.ec)+') ÷ '+num(end.distance-start.distance)+' = '+signed(slope)+' dS/m per metre.'),
      gradients.length?'This describes sampled segments only. It does not estimate EC between the points or across the field.':'Add two or more points measured under comparable conditions to calculate a gradient.'
    ]}
  ]
}

function renderHome() {
  const survey=profileSurvey()
  const intelligence=demoEnabled.value?soilIntelligence(exhibitionHistory.at(-1),exhibitionHistory):soilIntelligence(survey,exhibitionHistory.includes(viewedTest)?exhibitionHistory:fieldSurveys())
  renderDashboard({field:field(), survey, intelligence, when, openMetric(key) {
    show('field-analysis')
    if (page==='field-analysis') fieldAnalysis.focusMetric(key)
  }})
  $('#historical-return')?.remove()
  if(viewedTest&&!demoEnabled.value){
    const button=el('button','Historical test · Return to latest')
    button.id='historical-return';button.onclick=()=>{if(exhibitionHistory.includes(viewedTest))demoEnabled.value=true;viewedTest=null;renderHome()}
    $('.home-actions').prepend(button)
  }
}

const recovery = createRecovery($('#recovery'), {
  home: () => show('home'),
  startTest: () => $('#profile-test').click(),
  followup(points) {
    const next={...state,fields:state.fields.map(f=>f.id===field()?.id?{...f,followups:points}:f)}
    localStorage.setItem(storageKey,JSON.stringify(next));state=next
  },
})
const fieldAnalysis=createFieldAnalysis($('#field-analysis'),{
  home:()=>show('home'), startTest:()=>$('#profile-test').click(),
})
const compareSelection=new Set()
let comparisonScope
const testComparison=createTestComparison($('#test-comparison'),{
  back:()=>{show('home');$('#profile-history').click()},
  home:()=>show('home'),
  selection:(first,second)=>{compareSelection.clear();compareSelection.add(first);compareSelection.add(second)},
})
function openTestComparison(){
  const [first,second]=compareSelection
  const tests=(demoEnabled.value?exhibitionHistory:fieldSurveys()).filter(t=>t.points.length)
  testComparison.open({tests,first,second,fieldName:field()?.name??'Exhibition field',dataSource:demoEnabled.value?'Demo history':'Recorded tests'})
}
let presentationTimers=[], presentationActions=[], revealFrame, wantsFirstTest=false
function stopPresentation() {
  presentationTimers.forEach(clearTimeout)
  presentationTimers=[]
  cancelAnimationFrame(revealFrame)
  $('#home').classList.remove('profile-loading','profile-reveal')
  $('#home')?.removeAttribute('aria-busy')
  $('.soil-scanner')?.remove()
  presentationActions.forEach(([button,disabled])=>{button.disabled=disabled})
  presentationActions=[]
}
function presentVirtualTest() {
  const home=$('#home'), scanner=document.createElement('div')
  home.classList.add('profile-loading')
  scanner.className='soil-scanner'
  scanner.innerHTML=`<svg viewBox="0 0 180 180" aria-hidden="true">
    <circle cx="90" cy="90" r="77" fill="#d4e4ce"/><g fill="none" stroke="#84a88b">
    <circle cx="90" cy="90" r="73"/><circle cx="90" cy="90" r="61"/><circle class="scan-pulse" cx="90" cy="90" r="58" stroke-width="2"/></g>
    <circle class="scan-arc" cx="90" cy="90" r="72" fill="none" stroke="#326d4f" stroke-width="3" stroke-dasharray="75 378" stroke-linecap="round"/>
    <path d="M48 114Q90 132 132 114L121 130Q90 146 59 130Z" fill="#a47954"/><path d="M54 117Q90 132 126 117" stroke="#d6b387" fill="none" stroke-width="4"/>
    <g class="scan-plant" fill="#639653"><path d="M90 116Q89 87 104 66" stroke="#3f7448" stroke-width="5" fill="none"/><path d="M93 97Q66 99 60 79Q81 73 93 97M97 86Q101 61 123 64Q119 84 97 86"/></g>
    <g class="scan-orbit" fill="#457d5b"><circle cx="25" cy="90" r="4"/><circle cx="145" cy="127" r="3"/><circle cx="109" cy="26" r="3"/></g></svg><p role="status">Collecting samples</p>`
  $('#home .soil-scene').append(scanner)
  const actions=[...home.querySelectorAll('#profile-report,#improve-soil,#profile-test,#profile-history,.reading-card')]
  presentationActions=actions.map(button=>[button,button.disabled])
  actions.forEach(button=>{button.disabled=true})
  const status=scanner.querySelector('p')
  presentationTimers=[
    setTimeout(()=>{status.textContent='Analysing soil condition'},950),
    setTimeout(()=>{status.textContent='Preparing soil profile'},1950),
    setTimeout(()=>{
      stopPresentation()
      renderHome()
      home.querySelectorAll('.reading-card').forEach((card,i)=>card.style.setProperty('--reveal-delay',i*95+'ms'))
      home.classList.add('profile-reveal')
      if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
        const entries=[...home.querySelectorAll('.reading-value')].map(value=>{
          const node=value.firstChild, final=node.textContent
          return {node,final,value:Number(final),precision:final.split('.')[1]?.length??0}
        })
        const began=performance.now()
        const count=now=>{
          let done=true
          for (const [i,entry] of entries.entries()) {
            if (!Number.isFinite(entry.value)) continue
            const progress=Math.max(0,Math.min(1,(now-began-i*95)/350))
            entry.node.textContent=progress===1?entry.final:(entry.value-(1-progress)**2*10**-entry.precision*2).toFixed(entry.precision)
            if (progress<1) done=false
          }
          if (!done) revealFrame=requestAnimationFrame(count)
        }
        revealFrame=requestAnimationFrame(count)
      }
      presentationTimers=[setTimeout(()=>home.classList.remove('profile-reveal'),850)]
    },3000),
  ]
}
const virtualSampling=createVirtualSampling($('#virtual-test'),{
  cancel:()=>show('home'),
  complete(test) {
    const next={...state,activeId:test.id,surveys:[test,...state.surveys],fields:state.fields.map(f=>f.id===test.fieldId?{...f,environment:{cycle:test.cycle,scenario:test.scenario}}:f)}
    localStorage.setItem(storageKey,JSON.stringify(next))
    state=next;active=test;viewedTest=null
    demoEnabled.value=false
    try {localStorage.setItem('bwc-dashboard-demo','false')} catch { /* session preference */ }
    $('#storage-alert').hidden=true
    show('home')
    presentVirtualTest()
  },
})
function openFieldAnalysis() {
  fieldAnalysis.show({field:field(),survey:profileSurvey(),history:exhibitionHistory.includes(viewedTest)?exhibitionHistory:fieldSurveys(),demo:demoEnabled.value,when})
}
function openRecovery() {
  const selected = field(), survey = profileSurvey()
  const demo = demoEnabled.value
  const baseline = demo ? {...exhibitionSample, ece:true} : {
    ...Object.fromEntries(['ec','moisture','ph','temperature'].map(key=>[key,surveyReading(survey,key)])),
    ece:Boolean(survey?.points.some(point=>Number.isFinite(point.ec)) &&
      survey.points.filter(point=>Number.isFinite(point.ec)).every(point=>point.method==='saturated-paste-extract')),
  }
  const observation=demo?exhibitionHistory.at(-1):survey
  const intelligence=soilIntelligence(observation,demo?exhibitionHistory:fieldSurveys())
  baseline.samples=observation?.source==='virtual'?observation.points:undefined
  recovery.open({id:selected?.id ?? null, name:selected?.name ?? (demo?'Exhibition field':'Soil profile'), intelligence,
    allowFollowup:!demo&&Boolean(selected)&&!exhibitionHistory.includes(viewedTest),
    source:demo?'Demo data':survey?.source==='virtual'?'Virtual soil test':survey?.mode==='demo'?'Saved simulation test':survey?'Saved field test':'No test results', baseline})
}

$('#improve-soil').addEventListener('click',()=>show('recovery'))
$('#profile-test').addEventListener('click',()=>{
  if (controller || pending) return
  if (!field()) { wantsFirstTest=true; $('#add-field').click(); return }
  closeFields()
  show('virtual-test')
})
$('#dashboard-demo').addEventListener('change', (event)=> {
  stopPresentation()
  viewedTest=null
  try { localStorage.setItem('bwc-dashboard-demo', String(event.target.checked)) } catch { /* session preference */ }
  demoEnabled.value = event.target.checked
  if (page==='recovery') openRecovery()
  else if (page==='field-analysis') openFieldAnalysis()
  else if(page==='test-comparison') show('home')
  else renderHome()
})
$('#profile-report').addEventListener('click',()=>show('field-analysis'))
$('#profile-history').addEventListener('click',()=>{
  const list=demoEnabled.value?exhibitionHistory:fieldSurveys()
  const demoList=demoEnabled.value, scope=demoList?'demo':field()?.id
  if(scope!==comparisonScope){compareSelection.clear();comparisonScope=scope}
  const compare=el('button','Compare results')
  compare.type='button';compare.disabled=compareSelection.size!==2
  compare.onclick=()=>{$('#survey-history').close();show('test-comparison')}
  $('#history-list').replaceChildren(...(list.length?list.map((s)=>{
    const b=el('button',s.details.field+' · '+when(s)+' · '+s.points.length+' points'+(s.source==='virtual'?' · Virtual test':s.mode==='demo'?' · Demo':'')+(s.points.length?'':' · Draft'))
    b.type='button'
    b.addEventListener('click',()=>{
      $('#survey-history').close()
      if (!s.points.length){setActive(s);show('sample');return}
      viewedTest=s
      if(demoEnabled.value){demoEnabled.value=false}
      show('home')
    })
    const row=el('div');row.className='history-test-row';row.append(b)
    const coordinates=s.points.filter(p=>Number.isFinite(p.x)&&Number.isFinite(p.y))
    if(coordinates.length){
      const ns='http://www.w3.org/2000/svg', map=document.createElementNS(ns,'svg')
      map.setAttribute('viewBox','0 0 100 56');map.setAttribute('aria-label','Sample positions');map.classList.add('history-thumbnail')
      coordinates.forEach(p=>{const marker=document.createElementNS(ns,'circle');marker.setAttribute('cx',5+p.x*90);marker.setAttribute('cy',4+p.y*48);marker.setAttribute('r',4);map.append(marker)})
      row.prepend(map)
    }
    if(s.points.length){
      b.textContent+=(Number.isFinite(s.cycle)?' · Cycle '+s.cycle:'')+' · '+keys.map((key,i)=>Number.isFinite(surveyReading(s,key))?num(surveyReading(s,key))+[' dS/m','%',' pH','°C'][i]:'—').join(' · ')
      const check=document.createElement('input');check.type='checkbox';check.checked=compareSelection.has(s);check.setAttribute('aria-label','Select test from '+when(s))
      check.onchange=()=>{if(check.checked){if(compareSelection.size===2){check.checked=false;return}compareSelection.add(s)}else compareSelection.delete(s);compare.disabled=compareSelection.size!==2}
      row.prepend(check)
    }
    if(!demoList){
      const remove=el('button','Delete');remove.type='button'
      remove.onclick=()=>{
        if(!confirm('Delete this saved test?'))return
        const surveys=state.surveys.filter(t=>t.id!==s.id)
        const nextActive=active?.id===s.id?surveys.find(t=>t.fieldId===state.selectedFieldId&&t.points.length):active
        const next={...state,surveys,activeId:nextActive?.id}
        try{localStorage.setItem(storageKey,JSON.stringify(next))}catch{row.append(el('small','Could not delete this test.'));return}
        state=next;active=nextActive;if(viewedTest?.id===s.id)viewedTest=null
        renderHome();row.remove();compareSelection.delete(s);compare.disabled=compareSelection.size!==2
      }
      row.append(remove)
    }
    return row
  }):[el('p','No saved tests yet.')]),compare)
  if(!$('#survey-history').open) $('#survey-history').showModal()
})


function renderFieldNav() {
  const selected=field()
  $('#field-list-empty').hidden=state.fields.length>0
  $('#field-list').replaceChildren(...state.fields.map((f)=>{
    const b=el('button')
    b.type='button'; b.className='field-nav-item'
    if (f.id===selected?.id) b.setAttribute('aria-current','page')
    const subtitle=[f.farmer,f.location].filter(Boolean).join(' · ') || (f.demo?'Demo field':'Field profile')
    b.append(el('strong',f.name),el('small',subtitle))
    b.title=f.name+' · '+subtitle
    b.disabled=!!controller || !!pending
    b.addEventListener('click',()=>{
      if (controller || pending) return
      state.selectedFieldId=f.id
      viewedTest=null
      setActive(fieldSurveys().find((s)=>s.points.length) ?? fieldSurveys()[0])
      show(['recovery','field-analysis'].includes(page)?page:'home')
      if (window.matchMedia('(max-width:760px)').matches) closeFields()
    })
    return b
  }))
  $('#add-field').disabled=!!controller||!!pending
}
const closeFields=()=> {
  document.body.classList.remove('fields-open')
  $('#fields-toggle').setAttribute('aria-expanded','false')
}
$('#fields-toggle').addEventListener('click',()=>{
  const open=document.body.classList.toggle('fields-open')
  $('#fields-toggle').setAttribute('aria-expanded',String(open))
})
$('#add-field').addEventListener('click',()=>{
  if (pending||controller) return
  $('#add-field-form').reset()
  $('#field-dialog').showModal()
})
$('#cancel-field').addEventListener('click',()=>$('#field-dialog').close())
$('#field-dialog').addEventListener('close',()=>{wantsFirstTest=false})
$('#add-field-form').addEventListener('submit',(event)=>{
  event.preventDefault()
  if (pending||controller) return
  const {name,farmer,location}=Object.fromEntries([...new FormData(event.currentTarget)].map(([k,v])=>[k,v.trim()]))
  if (!name) { event.currentTarget.elements.namedItem('name').focus(); return }
  const f={id:crypto.randomUUID(),name,farmer,location,demo:false}
  state.fields.unshift(f)
  state.selectedFieldId=f.id
  setActive(undefined)
  const continueTest=wantsFirstTest
  wantsFirstTest=false
  $('#field-dialog').close()
  closeFields()
  show(continueTest?'virtual-test':'home')
})

function renderSimulation() {
  const n = $('#cycles').valueAsNumber
  const values = saltCycles(n)
  $('#cycles-number').value = n
  chart($('#simulation-chart'),values,'poor','cycle','Irrigation cycle','Model salt units','better')
  $('#simulation-result').textContent = 'After '+n+' cycles: '+(n*2)+' units with poorer drainage (green), '+n+' with better drainage (brown).'
}
$('#open-science').addEventListener('click', () => { renderSimulation(); $('#science').showModal() })
$('#cycles').addEventListener('input',renderSimulation)
window.addEventListener('pagehide', () => {controller?.abort(); if(page==='recovery') recovery.close()})
window.addEventListener('pageshow', (event) => {if(event.persisted && page==='recovery') recovery.resume()})
fillDetails()
persist()
show('home', false)
if (import.meta.env.PROD && window.isSecureContext && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register(import.meta.env.BASE_URL+'sw.js').catch(()=>{})
}
