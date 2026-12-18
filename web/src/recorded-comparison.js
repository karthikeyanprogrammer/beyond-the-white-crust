import Chart from 'chart.js/auto'
import './test-comparison.css'
import {compareSoilTests} from './test-comparison-model.js'
import {soilIntelligence,keys} from './soil-intelligence.js'
import {comparisonIconPaths,comparisonTransitionPaths,comparisonValue} from './recovery.js'
import {mountRecoveryScene} from './recovery-visual.js'
import {bindDiagramTooltip} from './diagram-tooltip.js'
import {combinedMap} from './history-visuals.js'
import {aerialField,beds} from './virtual-field-view.js'
import {fmt,html,readingText,reduced} from './analysis-visuals.js'
import {scales} from './analysis-data.js'

const spec=k=>scales[k]
const sign=(value,unit)=>value==null?'—':Math.abs(value)<1e-9?'Unchanged':(value<0?'↓ ':'↑ ')+readingText(Math.abs(value),unit)
const changeUnit=k=>k==='moisture'?'pp':k==='ph'?'pH units':spec(k).unit
const validPosition=p=>Number.isFinite(p.x)&&Number.isFinite(p.y)&&p.x>=0&&p.x<=1&&p.y>=0&&p.y<=1
const position=p=>[beds.x+p.x*beds.width,beds.y+p.y*beds.height]
const captions=['Earlier test','Later test']

export function createTestComparison(root,{back,home,selection}) {
  let list, result, name, source, basis, metric, mapMode, selected, hover, scenes=[], tipsBinding, chart, deltaChart, mapsCache
  const $=q=>root.querySelector(q)
  function close(){
    scenes.forEach(s=>s.destroy());scenes=[]
    tipsBinding?.destroy();tipsBinding=null
    chart?.destroy();chart=null
    deltaChart?.destroy();deltaChart=null
    root.querySelector('dialog[open]')?.close()
  }
  const chartBox='<div class="recorded-chart"><canvas id="recorded-chart" role="img" aria-label="Recorded soil readings comparison"></canvas></div><div id="recorded-delta-panel" hidden><h3>Change at matched locations</h3><div class="recorded-chart"><canvas id="recorded-delta-chart" role="img" aria-label="Changes at matched sampling locations"></canvas></div></div>'
  const paired=()=>Object.values(result.matched).some(m=>m.rows.length)
  function set(first,second) {
    result=compareSoilTests(first,second)
    selection(result.earlier,result.later)
    selected=hover=null;mapsCache=null
    if(!paired()){basis='all';mapMode='samples'}
  }
  const testLabel=t=>'Test '+(list.indexOf(t)+1)+' · '+new Date(t.created).toLocaleDateString()+(Number.isFinite(t.cycle)?' · Cycle '+t.cycle:'')+' · '+t.points.length+' samples'
  function render(){
    close()
    const salinity=result.matched.ec, percentage=salinity.percent
    const summary=percentage==null?readingText(result.all.ec.a,'dS/m')+' → '+readingText(result.all.ec.b,'dS/m'):sign(percentage,'%')
    const summaryText=percentage==null?'Sampled mean salinity':percentage<0?'Salinity reduction at matched locations':percentage>0?'Salinity increase at matched locations':'Matched salinity unchanged'
    root.innerHTML=`<div class="recorded-head"><div><p class="eyebrow">${html(name)}</p><h1 id="test-comparison-title" tabindex="-1">Compare soil tests</h1><span class="chip">${html(source)}</span></div><div><button data-compare-action="back">← Test history</button> <button data-compare-action="home">Soil profile</button></div></div>
    <div class="recorded-select">${[result.earlier,result.later].map((test,i)=>`<label>${captions[i]}<select data-compare-test="${i}">${list.map((t,j)=>`<option value="${j}" ${t===test?'selected':''} ${t.id===(i?result.earlier:result.later).id?'disabled':''}>${html(testLabel(t))}</option>`).join('')}</select></label>`).join('')}</div>
    <p class="recorded-eligibility"><span class="chip">${result.status}</span> <button data-compare-action="eligibility" aria-label="About comparability">i</button></p>
    <div class="comparison-page">
      <div class="comparison-scenes">${captions.map((caption,i)=>`<figure class="comparison-scene-card"><figcaption>${caption}</figcaption>
        <div class="soil-scene recovery-scene" id="recorded-scene-${i}"></div><div class="comparison-scene-values"><div class="comparison-scene-primary"><span>Sampled ECe / EC</span><strong>${readingText(i?result.all.ec.b:result.all.ec.a,'dS/m')}</strong></div></div>
      </figure>`).join('')}</div>
      <div class="reduction-summary recorded-summary" data-direction="${percentage==null||percentage===0?'neutral':percentage<0?'down':'up'}"><strong>${summary}</strong><div><h2>${summaryText}</h2><p>${percentage==null?'Full-test means may reflect different sampling coverage.':'Calculated from the mean of the same matched locations.'}</p></div><button data-compare-action="formula" class="math-trigger" aria-label="Explain salinity comparison">ƒ(x)</button></div>
      <div><div class="analysis-segments recorded-basis" aria-label="Comparison basis"><button data-compare-basis="all">All samples</button><button data-compare-basis="matched" ${paired()?'':'disabled'}>Matched locations</button></div><div class="comparison-metrics" id="recorded-metrics"></div></div>
      <section class="analysis-section recorded-section"><div class="analysis-section-head"><h2>Spatial comparison</h2>
      <div class="analysis-segments"><button data-compare-map="samples">Sample maps</button><button data-compare-map="change" ${paired()?'':'disabled'}>Change between tests</button></div></div>
      <div id="recorded-maps"></div><p class="analysis-muted" id="recorded-legend"></p></section>
      <section class="analysis-section recorded-section"><div class="analysis-section-head"><h2>Reading comparison</h2></div><div id="recorded-graph-controls" class="analysis-segments"></div>${chartBox}</section>
    </div>
    <div id="recorded-tooltip" role="tooltip" hidden></div>
    <dialog id="recorded-dialog" aria-labelledby="recorded-dialog-title"><h2 id="recorded-dialog-title"></h2><div id="recorded-dialog-body"></div><form method="dialog"><button>Close</button></form></dialog>`
    for(const [i,test] of [result.earlier,result.later].entries()){
      const readings=Object.fromEntries(keys.map(k=>[k,i?result.all[k].b:result.all[k].a]))
      const ece=test.points.length>0&&test.points.every(p=>p.method==='saturated-paste-extract')
      const scene=mountRecoveryScene($('#recorded-scene-'+i),'recorded-scene-'+i,$('#recorded-tooltip'),{...readings,ece})
      scene.update({...readings,ec:ece?readings.ec:null,reduction:null},0,{})
      scenes.push(scene)
    }
    renderCards(false);renderMaps();renderChart()
  }

  function renderCards(animate){
    root.querySelectorAll('[data-compare-basis]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.compareBasis===basis)))
    const cards=$('#recorded-metrics')
    cards.innerHTML=keys.map(k=>{
      const {a,b,delta,percent}=result[basis][k]
      const direction=delta==null||Math.abs(delta)<1e-9?'neutral':delta<0?'down':'up'
      return `<article class="comparison-metric" data-direction="${direction}">
        <div class="comparison-metric-name"><span class="comparison-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="${comparisonIconPaths[k]}"/></svg></span><h2>${spec(k).name}</h2></div>
        <div class="comparison-reading comparison-reading-before"><span class="comparison-reading-label">Earlier</span>${comparisonValue(a,spec(k).unit)}</div>
        <div class="comparison-transition" aria-hidden="true"><span class="comparison-arrow"><svg viewBox="0 0 24 24"><path d="${comparisonTransitionPaths[delta==null?'unavailable':direction]}"/></svg></span></div>
        <div class="comparison-reading comparison-reading-after"><span class="comparison-reading-label">Later</span>${comparisonValue(b,spec(k).unit)}<small>${delta==null?'Comparison unavailable':sign(delta,changeUnit(k))}${percent!=null&&delta!==0?' · '+fmt(Math.abs(percent))+'%':''}</small></div>
      </article>`
    }).join('')
    if(animate&&!reduced())cards.animate([{opacity:.45,translate:'0 4px'},{opacity:1,translate:'0 0'}],220)
  }

  function pairTooltip(pair){
    const k=metric, a=pair.p[k], b=pair.q[k], valid=Number.isFinite(a)&&Number.isFinite(b)
    return {title:'Matched location',value:readingText(a,spec(k).unit)+' → '+readingText(b,spec(k).unit),
      detail:[valid?sign(b-a,changeUnit(k)):'',valid&&k==='ec'&&a>0?fmt((b-a)/a*100)+'% change':'',pair.d>.001?fmt(pair.d,3)+' virtual m apart':'Same coordinates'].filter(Boolean).join(' · ')}
  }
  function marker(p,i,j,tips){
    const pairIndex=result.pairs.findIndex(pair=>i?pair.q===p:pair.p===p)
    const matched=pairIndex>=0, key='recorded-'+i+'-'+j
    const [x,y]=position(p)
    tips[key]=matched?pairTooltip(result.pairs[pairIndex]):{title:(i?'Later only':'Earlier only')+' · '+p.label,value:readingText(p[metric],spec(metric).unit)}
    const delta=matched?result.pairs[pairIndex].q[metric]-result.pairs[pairIndex].p[metric]:null
    const change=mapMode==='change'&&matched&&Number.isFinite(delta)
    return `<g class="recorded-pin ${matched?'is-matched':i?'is-later':'is-earlier'}" transform="translate(${x} ${y})" data-diagram="${key}" ${matched?'role="button" data-pair="'+pairIndex+'"':''}>
      <circle r="15"/><text y="5">${change?(Math.abs(delta)<1e-9?'=':delta>0?'↑':'↓'):html(p.label?.slice(0,3)||'•')}</text>
      ${change?`<text class="recorded-map-delta" y="-21">${html(sign(delta,changeUnit(metric)))}</text>`:''}</g>`
  }
  function renderMaps(){
    tipsBinding?.destroy()
    const tips={}
    root.querySelectorAll('[data-compare-map]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.compareMap===mapMode)))
    if(mapMode==='change'){
      const overlay=result.pairs.flatMap(({p},i)=>validPosition(p)&&result.matched[metric].rows.some(r=>r.i===i)?[marker(p,0,i,tips)]:[]).join('')
      $('#recorded-maps').innerHTML=aerialField('recorded-change',overlay)
      $('#recorded-legend').textContent='Change at matched sample positions · '+spec(metric).name
    }else{
      mapsCache??=[result.earlier,result.later].map((t,i)=>{
        const cloudTips={}
        const hasECe=t.points.every(p=>p.method==='saturated-paste-extract')
        const map=hasECe?combinedMap(soilIntelligence(t),cloudTips,false,{id:'recorded-map-'+i,markers:false}):aerialField('recorded-map-'+i)
        return {map,tips:cloudTips}
      })
      $('#recorded-maps').innerHTML='<div class="comparison-scenes">'+[result.earlier,result.later].map((t,i)=>{
        const {map,tips:cachedTips}=mapsCache[i]
        Object.assign(tips,cachedTips)
        const points=t.points.filter(validPosition)
        const overlay=points.map((p,j)=>marker(p,i,j,tips)).join('')
        return `<figure class="comparison-scene-card"><figcaption>${captions[i]}</figcaption>${map.replace('</svg>',overlay+'</svg>')}${points.length?'':'<p class="analysis-muted">Sampling coordinates unavailable.</p>'}</figure>`
      }).join('')+'</div>'
      $('#recorded-legend').textContent='Matched · cream marker. Earlier only · ochre. Later only · sage. Estimated ECe: green <2, yellow 2–4, orange 4–6, red ≥6 dS/m. Unshaded areas lack support.'
    }
    tipsBinding=bindDiagramTooltip($('#recorded-maps'),$('#recorded-tooltip'))
    tipsBinding(tips);syncPins()
  }
  function syncPins(){
    root.querySelectorAll('[data-pair]').forEach(n=>n.classList.toggle('is-highlighted',Number(n.dataset.pair)===(hover??selected)))
  }
  function renderChart(){
    chart?.destroy()
    deltaChart?.destroy();deltaChart=null
    const {name,unit}=spec(metric), rows=result.matched[metric].rows
    $('#recorded-graph-controls').innerHTML=keys.map(k=>`<button data-compare-metric="${k}" aria-pressed="${k===metric}">${spec(k).name}</button>`).join('')
    const labels=['All-sample mean',...rows.map(r=>'Match '+(r.i+1))]
    chart=new Chart($('#recorded-chart'),{type:'bar',data:{labels,datasets:[{
      label:'Earlier test',data:[result.all[metric].a,...rows.map(r=>r.a)],backgroundColor:['#a57850',...rows.map(r=>r.i===selected?'#744323':'#bb925c')],borderRadius:5,maxBarThickness:54,
    },{
      label:'Later test',data:[result.all[metric].b,...rows.map(r=>r.b)],backgroundColor:['#487b60',...rows.map(r=>r.i===selected?'#194b36':'#6f9b7c')],borderRadius:5,maxBarThickness:54,
    }]},options:{responsive:true,maintainAspectRatio:false,animation:{duration:reduced()?0:360},interaction:{mode:'index',intersect:false},
      onClick:(_,items)=>{if(items[0]?.index>0){selected=rows[items[0].index-1].i;syncPins();renderChart()}},
      scales:{y:{title:{display:true,text:unit?name+' ('+unit+')':name}}},
      plugins:{tooltip:{callbacks:{label:ctx=>ctx.dataset.label+' · '+readingText(ctx.raw,unit)}}}}})
    $('#recorded-delta-panel').hidden=!rows.length
    if(rows.length)deltaChart=new Chart($('#recorded-delta-chart'),{type:'bar',data:{labels:rows.map(r=>'Match '+(r.i+1)),datasets:[{
      data:rows.map(r=>r.delta),backgroundColor:rows.map(r=>r.delta<0?(r.i===selected?'#793b34':'#b36259'):r.delta>0?(r.i===selected?'#224d34':'#5c8565'):'#94856c'),borderRadius:5,maxBarThickness:56,
    }]},options:{responsive:true,maintainAspectRatio:false,animation:{duration:reduced()?0:360},
      onClick:(_,items)=>{if(items.length){selected=rows[items[0].index].i;syncPins();renderChart()}},
      scales:{y:{title:{display:true,text:'Change ('+changeUnit(metric)+')'}}},
      plugins:{legend:{display:false},tooltip:{callbacks:{label:c=>sign(c.raw,changeUnit(metric))}}}}})
  }
  function dialog(formula){
    const ec=result.matched.ec
    $('#recorded-dialog-title').textContent=formula?'Salinity calculation':'Comparison eligibility'
    $('#recorded-dialog-body').innerHTML=formula&&ec.percent!=null?
      `<p>Compare readings at the same or nearby coordinates within the same field, scenario and model version.</p><code>Change (%) = (later mean − earlier mean) ÷ earlier mean × 100</code><pre>Earlier: (${ec.rows.map(r=>fmt(r.a,4)).join(' + ')}) ÷ ${ec.rows.length} = ${fmt(ec.a,4)} dS/m\nLater: (${ec.rows.map(r=>fmt(r.b,4)).join(' + ')}) ÷ ${ec.rows.length} = ${fmt(ec.b,4)} dS/m\n(${fmt(ec.b,4)} − ${fmt(ec.a,4)}) ÷ ${fmt(ec.a,4)} × 100 = ${fmt(ec.percent,4)}%</pre>`:
      `<p>${result.status}. Comparisons require compatible measurement methods and nearby coordinates. Differences between full-test averages can reflect different sampling locations.</p>${formula?'<p>A salinity percentage requires matched ECe readings and a positive earlier mean.</p>':''}`
    $('#recorded-dialog').showModal()
  }
  root.addEventListener('click',e=>{
    const button=e.target.closest('[data-compare-action],[data-compare-basis],[data-compare-map],[data-compare-metric],[data-pair]')
    if(!button)return
    const {compareAction,compareBasis,compareMap,compareMetric,pair}=button.dataset
    if(compareAction==='back')back()
    if(compareAction==='home')home()
    if(compareAction==='formula'||compareAction==='eligibility')dialog(compareAction==='formula')
    if(compareBasis){basis=compareBasis;renderCards(true)}
    if(compareMap){mapMode=compareMap;renderMaps()}
    if(compareMetric){metric=compareMetric;renderMaps();renderChart();$('[data-compare-metric="'+metric+'"]').focus()}
    if(pair!=null){selected=Number(pair);syncPins();renderChart()}
  })
  root.addEventListener('keydown',e=>{
    if(e.target.matches('[data-pair]')&&['Enter',' '].includes(e.key)){e.preventDefault();selected=Number(e.target.dataset.pair);syncPins();renderChart()}
  })
  root.addEventListener('pointerover',e=>{
    const pin=e.target.closest('[data-pair]')
    if(pin){hover=Number(pin.dataset.pair);syncPins()}
  })
  root.addEventListener('pointerout',e=>{
    if(e.target.closest('[data-pair]')&&!e.relatedTarget?.closest?.('[data-pair]')){hover=null;syncPins()}
  })
  root.addEventListener('change',e=>{
    if(e.target.dataset.compareTest==null)return
    const second=Number(e.target.dataset.compareTest),test=list[Number(e.target.value)]
    set(second?result.earlier:test,second?test:result.later);render()
    $('[data-compare-test="'+(test===result.earlier?0:1)+'"]').focus({preventScroll:true})
  })
  return {close,open({tests,first,second,fieldName,dataSource}){
    list=tests;name=fieldName;source=dataSource;basis='all';metric='ec';mapMode='samples';set(first,second);render()
  }}
}

