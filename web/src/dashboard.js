import { soilIllustration } from './soil-illustration.js'
import { bindDiagramTooltip, diagramTips } from './diagram-tooltip.js'
import { exhibitionSample, classIndex, scales } from './analysis-data.js'

export { exhibitionSample }
export const demoEnabled = { value: true }
try { demoEnabled.value = localStorage.getItem('bwc-dashboard-demo') !== 'false' } catch { /* default */ }
const $ = (selector) => document.querySelector(selector)
const make = (tag, text, className) => Object.assign(document.createElement(tag), {textContent:text, className})
const metrics = [
  ['Salinity (EC)', 'ec', 'dS/m', 'ϟ', 7, 'EC indicates dissolved ions. Probe EC and lab ECe use different reference methods.'],
  ['Moisture', 'moisture', '%', '◒', 55, 'Water content depends on the soil and sampling method.'],
  ['Soil pH', 'ph', '', '⚗', 14, 'pH describes acidity or alkalinity.'],
  ['Temperature', 'temperature', '°C', '♨', 42, 'Soil temperature at the time of sampling.'],
]

$('#soil-svg').innerHTML = soilIllustration('profile')
export const surveyReading = (survey,key) => {
  if (survey?.source==='virtual' && Number.isFinite(survey.aggregate?.[key])) return survey.aggregate[key]
  const points = (survey?.points ?? []).map(point=>point[key]).filter(Number.isFinite)
  return points.length ? points.reduce((sum,n)=>sum+n,0)/points.length : null
}
const number = (n) => new Intl.NumberFormat(undefined,{maximumFractionDigits:2}).format(n)
const updateDiagramTooltip = bindDiagramTooltip($('#soil-svg svg'), $('#scene-tooltip'))
const classify = (r) => ({
  ec: r.ec == null ? '' : r.ec > 1.7 ? 'Elevated' : 'Within reference',
  moisture: r.moisture == null ? '' : r.moisture < 24 ? 'Low' : r.moisture > 32 ? 'High' : 'In range',
  ph: r.ph == null ? '' : r.ph < 6.5 ? 'Acidic' : r.ph > 7.5 ? 'Alkaline' : 'Near neutral',
  temperature: r.temperature == null ? '' : r.temperature >= 30 ? 'Warm' : r.temperature < 16 ? 'Cool' : 'Moderate',
})
export function renderDashboard({field,survey,intelligence,when,openMetric}) {
  const r = demoEnabled.value ? exhibitionSample : Object.fromEntries(metrics.map(([,key])=>[key,surveyReading(survey,key)]))
  const demo = demoEnabled.value || survey?.mode === 'demo'
  const virtual = !demoEnabled.value && survey?.source==='virtual'
  const populated = Object.values(r).some(Number.isFinite)
  const flags = demo ? classify(r) : {}
  if (virtual) flags.ec=scales.ec.labels[classIndex('ec',r.ec)]
  else if (!demoEnabled.value) delete flags.ec // Saved probe EC does not use the ECe reference.
  const stressed = Boolean(flags.ec && !['Low','Within reference'].includes(flags.ec))
  $('#dashboard-demo').checked = demoEnabled.value
  $('#home-title').textContent = field?.name ?? (demoEnabled.value ? 'Exhibition field' : 'Soil profile')
  $('#home-context').textContent = survey?.points.length && !demoEnabled.value ? 'Last tested · '+when(survey) : ''
  $('#home-context').hidden = !$('#home-context').textContent
  $('#home-badge').hidden = !populated
  $('#home-badge').textContent = virtual?'Virtual test · '+flags.ec:stressed ? '● Elevated salinity' : demo ? 'Sample readings' : 'Latest readings'
  $('#home-badge').title = demoEnabled.value ? 'Simulated saturated soil extract conductivity (ECe)' : ''
  $('#home-badge').classList.toggle('elevated', stressed)
  const scene = $('.soil-scene')
  scene.classList.toggle('stressed', stressed)
  scene.classList.toggle('salty', virtual?r.ec>0:stressed)
  const density=virtual?Math.min(1,r.ec/6):1
  scene.querySelectorAll('.salt').forEach((salt,i)=>{salt.style.visibility=virtual&&((i*17)%46)/46>=density?'hidden':''})
  scene.querySelector('.crust-mark').style.visibility=virtual&&!stressed?'hidden':''
  scene.style.setProperty('--soil-mid', virtual?`color-mix(in srgb, #b68155 ${100-r.moisture*2}%, #68472e)`:
    r.moisture == null || !demo ? '#9f704c' : r.moisture < 24 ? '#aa764d' : '#865839')
  scene.style.setProperty('--sun', r.temperature != null && r.temperature >= 30 ? '#ffc975' : '#f1d697')
  scene.style.setProperty('--leaf', r.ph != null && demo && (r.ph < 6.5 || r.ph > 7.5) ? '#818f49' : '#658b42')
  $('#profile-test').textContent = populated ? '+ New Test' : 'Start soil test'
  const displayNumber=(value,key)=>virtual?value.toFixed(key==='ec'?2:1):number(value)
  const display = (key,unit) => r[key] == null ? '—' : [displayNumber(r[key],key), unit].filter(Boolean).join(' ')
  const tips=diagramTips(r, {...flags, ec:stressed?'Elevated':flags.ec}, demoEnabled.value||virtual, display)
  if(intelligence?.persistence.length)for(const key of ['salt','crust','roots']) tips[key].detail=[tips[key].detail,intelligence.persistence.length+' locations with repeated elevated ECe.'].filter(Boolean).join(' ')
  updateDiagramTooltip(tips)
  $('#profile-numbers').replaceChildren(...metrics.map(([label,key,unit,icon,max,note])=>{
    const card=make('button','','reading-card')
    card.type='button'; card.dataset.metric=key
    card.title=note
    const value=make('strong',r[key]==null?'—':displayNumber(r[key],key),'reading-value')
    if(r[key]!=null && unit)value.append(make('small',unit,''))
    card.append(make('span',icon+'  '+label,'reading-label'),value)
    if(r[key]!=null) {
      if(flags[key])card.append(make('span',flags[key],'reading-condition'))
      const meter=make('span','','reading-meter'), fill=make('span','','')
      fill.style.width=Math.min(100,Math.max(0,r[key]/max*100))+'%'
      meter.setAttribute('aria-hidden','true');meter.append(fill);card.append(meter)
    }
    const trend=intelligence?.series[key]
    if(trend?.rows.length>1){
      const values=trend.rows.map(p=>p.value), min=Math.min(...values), span=Math.max(...values)-min
      const first=trend.rows[0].cycle,last=trend.rows.at(-1).cycle
      const coords=trend.rows.map(p=>[3+94*(p.cycle-first)/(last-first),span?19-15*(p.value-min)/span:12])
      const spark=make('span','','profile-sparkline')
      spark.innerHTML=`<svg viewBox="0 0 100 24" aria-hidden="true"><polygon points="3,24 ${coords.map(c=>c.join(',')).join(' ')} 97,24"/><polyline points="${coords.map(c=>c.join(',')).join(' ')}"/><circle cx="97" cy="${coords.at(-1)[1]}" r="2.5"/></svg>`
      const change=(trend.delta>0?'↑ +':trend.delta<0?'↓ ':'')+number(trend.delta)+' '+(key==='moisture'?'pp':key==='ph'?'pH units':unit)
      spark.append(make('small',change,''))
      spark.title=trend.rows.slice(-2).map(p=>p.created.slice(0,10)+' · Cycle '+p.cycle+' · '+number(p.value)).join(' → ')+' · '+change
      card.append(spark)
    }
    card.onclick=()=>openMetric(key)
    return card
  }))
}
