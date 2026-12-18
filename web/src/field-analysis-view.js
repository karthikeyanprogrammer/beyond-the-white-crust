import './field-analysis.css'
import {bindDiagramTooltip} from './diagram-tooltip.js'
import {analysisData,scales,classIndex,bandDescription,interpolation,sampledValue} from './analysis-data.js'
import {fmt,readingText,html,metricArt,distributionChart,sampleChart,reduced} from './analysis-visuals.js'
import {concepts,mathSummary,renderMath} from './analysis-math-view.js'
import {aerialField,beds} from './virtual-field-view.js'
import {historyChart,combinedMap,explainIdw} from './history-visuals.js'
import {distance} from './soil-intelligence.js'
import {virtualReadings,virtualField} from './virtual-field-model.js'

function metricCard(key,value,data,demo,tips) {
  const spec=scales[key], {unit,name,icon}=spec
  const classified=key==='ec'?data.ece:key==='moisture'?demo:true
  const bounds=[...spec.bounds]
  if (key==='temperature'&&value!=null) {bounds[0]=Math.min(0,Math.floor(value/10)*10);bounds[bounds.length-1]=Math.max(50,Math.ceil(value/10)*10)}
  if (key==='ec'&&value!=null) bounds[bounds.length-1]=Math.max(20,Math.ceil(value/5)*5)
  const ratio=n=>(n-bounds[0])/(bounds.at(-1)-bounds[0])*100
  const index=value!=null&&classified?classIndex(key,value):null
  const label=index===null?'':spec.labels[index]
  const note=value==null?'No reading available.':key==='ec'&&!data.ece?'Probe EC indicates conductivity. ECe bands require a saturation extract.':
    key==='moisture'&&!demo?'Interpret this moisture reading using the soil type and probe calibration.':bandDescription(key,index)
  const reading=readingText(value,unit)
  tips[key+'-reading']={title:name,value:reading}
  const measure=label?'<span class="analysis-condition">'+label+'</span>':''
  return `<article class="analysis-metric" id="analysis-${key}" tabindex="-1">
    <div class="analysis-identity"><span class="analysis-icon" aria-hidden="true">${icon}</span><div><h2>${key==='ec'&&!data.ece&&value!=null?'Probe EC':name}</h2><strong data-count="${html(value)}" data-unit="${unit}">${reading}</strong>${measure}</div></div>
    <div class="analysis-scale-block"><div class="analysis-scale">
      ${bounds.slice(0,-1).map((lo,i)=>{
        const hi=bounds[i+1], band=key+'-band-'+i
        const range=key==='ec'&&i===spec.labels.length-1?'Above 16 dS/m':readingText(lo,unit)+' – '+readingText(hi,unit)
        tips[band]={title:classified?spec.labels[i]:name,value:range,detail:classified?bandDescription(key,i):'Reference scale. Conditions depend on the measurement method.'}
        return `<span data-diagram="${band}" style="width:${ratio(hi)-ratio(lo)}%;background:${classified?spec.colors[i]:'#879b8e'}"></span>`
      }).join('')}
      ${value==null?'':`<span class="analysis-marker" data-diagram="${key}-reading" style="--position:${Math.max(0,Math.min(100,ratio(value)))}%"></span>`}
    </div><div class="analysis-ticks">${bounds.map((n,i)=>`<span ${i&&ratio(n)-ratio(bounds[i-1])<6?'class="analysis-tick-offset"':''} style="left:${ratio(n)}%">${fmt(n)}</span>`).join('')}</div></div>
    <div class="analysis-explanation">${metricArt(key,value)}<p>${note}</p><button data-metric-info="${key}" aria-label="About ${name}">i</button></div>
  </article>`
}

function fieldDiagram(d,tips) {
  const pts=d.transect, pad=55, width=790
  const position=(p,i)=>d.virtual&&Number.isFinite(p.x)&&Number.isFinite(p.y)
    ? [beds.x+p.x*beds.width,beds.y+p.y*beds.height]
    : [d.spatial?pad+(p.distance-pts[0].distance)/(pts.at(-1).distance-pts[0].distance)*width:pad+(pts.length===1?.5:i/(pts.length-1))*width,138]
  const positions=new Map(pts.map((p,i)=>[p.index,position(p,i)]))
  const stats=d.statistics
  const colors=['#4a8b50','#c9a63e','#dd8240','#bb5544']
  const color=ec=>colors[Math.min(3,Math.floor((stats?.range?(ec-stats.min)/stats.range:0)*4))]
  const bands=d.segments.map((s,i)=>{
    const [x1,y1]=positions.get(s.start.index), [x2,y2]=positions.get(s.end.index)
    const midpoint=(s.start.distance+s.end.distance)/2
    tips['segment-'+i]={title:'Transect estimate',value:readingText(interpolation(s,midpoint),'dS/m'),detail:'Midpoint · '+fmt(midpoint)+' m'}
    return `<defs><linearGradient id="analysis-segment-${i}" gradientUnits="userSpaceOnUse" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"><stop stop-color="${color(s.start.ec)}"/><stop offset="1" stop-color="${color(s.end.ec)}"/></linearGradient></defs>
      <path data-diagram="segment-${i}" d="M${x1} ${y1}L${x2} ${y2}" stroke="url(#analysis-segment-${i})" stroke-width="${d.virtual?30:60}" opacity=".83"/>`
  }).join('')
  const nodes=pts.map((p,i)=>{
    const [x,y]=position(p,i)
    tips['point-'+p.index]={title:'Sample '+p.label,value:readingText(p.ec,'dS/m'),detail:[
      'Moisture '+readingText(sampledValue(p,'moisture'),'%'),'pH '+fmt(sampledValue(p,'ph')),
      'Temperature '+readingText(sampledValue(p,'temperature'),'°C'),Number.isFinite(p.distance)?fmt(p.distance)+(d.virtual?' virtual m':' m'):'',
    ].filter(Boolean).join(' · ')}
    return `<g class="analysis-sample" data-point="${p.index}" data-diagram="point-${p.index}" role="button" tabindex="0" aria-pressed="false" transform="translate(${x} ${y})">
      <circle r="18" fill="${stats?color(p.ec):'#817d61'}"/><text y="5">${html(p.label.slice(0,4))}</text>
    </g>`
  }).join('')
  if(d.virtual) return aerialField('analysis-virtual',bands+nodes).replace('class="virtual-aerial"','class="virtual-aerial analysis-field virtual-map"')
  return `<svg viewBox="0 0 900 275" class="analysis-field" aria-label="Field illustration and sampling locations">
    <defs><pattern id="analysis-crop-rows" width="42" height="42" patternUnits="userSpaceOnUse"><rect width="42" height="42" fill="#a78558"/><path d="M8 0v42m20-42v42" stroke="#66834a" stroke-width="10"/><path d="M8 0v42m20-42v42" stroke="#a8b77a" stroke-width="2" stroke-dasharray="5 4"/></pattern></defs>
    <rect width="900" height="275" fill="#d2b990"/><rect x="21" y="19" width="858" height="237" rx="14" fill="url(#analysis-crop-rows)"/>
    <path d="M21 138h858" stroke="#caaa80" stroke-width="70"/>${bands}${nodes}
  </svg>`
}

export function createFieldAnalysis(root,{home,startTest}) {
  let charts=[], updateTips, counter, d, current, selected, distribution, bars, historicalChart, latestMap, latestTips, cachedMap
  const counting = new Set()
  const $=q=>root.querySelector(q)
  function close() {
    charts.forEach(c=>c.destroy());charts=[]
    historicalChart?.destroy();historicalChart=null
    updateTips?.destroy();updateTips=null
    counter?.disconnect();counter=null
    for (const frame of counting) cancelAnimationFrame(frame)
    counting.clear()
    root.querySelector('dialog[open]')?.close()
  }
  function highlight(index, choose=false) {
    if (choose) selected=index
    const next=index??selected
    if (current===next&&!choose) return
    current=next
    root.querySelectorAll('[data-point]').forEach(node=>{
      node.classList.toggle('is-selected',Number(node.dataset.point)===next)
      node.setAttribute('aria-pressed',String(Number(node.dataset.point)===selected))
    })
    if (distribution) {
      distribution.canvas.dataset.selected=next??''
      distribution.update('none')
    }
  }
  function panel(title,render) {
    $('#analysis-dialog-title').textContent=title
    render($('#analysis-dialog-body'))
    $('#analysis-dialog').showModal()
  }
  function math(key,index) {
    panel(concepts.find(c=>c[0]===key)[2],body=>renderMath(body,key,d,d.segments[index]))
  }
  function show({field,survey,history,demo,when}) {
    close();selected=current=null;distribution=bars=null
    d=analysisData(survey,history,demo)
    const tips={}
    const metricCards=Object.keys(scales).map(key=>metricCard(key,d.readings[key],d,demo,tips)).join('')
    const diagram=fieldDiagram(d,tips)
    latestMap=diagram; latestTips=tips;cachedMap=null
    const historicalKeys=Object.keys(scales).filter(key=>d.intelligence.series[key].rows.length>1)
    const empty=!Object.values(d.readings).some(Number.isFinite)
    root.innerHTML=`<div class="analysis-content">
      <header class="analysis-header"><div><p class="eyebrow">${html(field?.name??(demo?'Exhibition field':'Field profile'))}</p><h1 id="analysis-title" tabindex="-1">Soil analysis</h1>
      <div class="analysis-meta">${survey?(demo?'Last saved test · ':'Last tested · ')+html(when(survey)):''}${demo||survey?.mode==='demo'?'<span class="chip">'+(demo?'Demo · Simulated ECe':d.virtual?'Virtual test · Simulated ECe':'Saved simulation')+'</span>':''}</div></div><button data-analysis-action="home">← Back to soil profile</button></header>
      ${empty?'<div class="analysis-empty"><strong>No soil readings yet</strong><button class="primary" data-analysis-action="test">Start soil test</button></div>':''}
      <div class="analysis-metrics">${metricCards}</div>
      <section class="analysis-section" aria-labelledby="distribution-title"><div class="analysis-section-head"><div><h2 id="distribution-title">Salinity distribution</h2>
        <p>${d.segments.length?'Sampled transect · Shaded segments are estimates':d.virtual?'Selected locations · Simulated readings':d.spatial?'Sampled transect · Individual readings':d.ecPoints.length?'Sample order · Schematic positions':'Sampling locations'}</p></div>
        ${d.segments.length?'<button data-analysis-math="interpolation" aria-label="Interpolation formula">ƒ(x)</button>':''}</div>
        ${d.virtual&&d.intelligence.tests.length>1?'<div class="analysis-segments"><button data-map="latest" aria-pressed="true">Latest test</button><button data-map="combined" aria-pressed="false">Combined observations</button><button data-map="coverage" aria-pressed="false">Coverage</button><button data-idw>ƒ(x) IDW</button></div>':''}
        <div id="analysis-map">${diagram}</div><p id="analysis-map-legend" class="analysis-muted" hidden>Estimated ECe · Unshaded areas lack local support</p>
        ${d.ecPoints.length?`<div class="analysis-chart"><canvas id="analysis-distribution-chart" aria-label="Salinity by sampling location" role="img"></canvas></div>`:'<div class="analysis-empty-graph">Salinity samples will appear here.</div>'}
        ${d.segments.length?`<div class="analysis-gradients">${d.segments.map((s,i)=>`<button data-analysis-math="gradient" data-segment="${i}">${html(s.start.label)} → ${html(s.end.label)} <strong>${s.slope<0?'↓':s.slope>0?'↑':'='} ${s.slope>0?'+':''}${fmt(s.slope,4)} dS/m per m</strong> <span>ƒ(x)</span></button>`).join('')}</div>`:'<p class="analysis-muted">Gradient and interpolation need two comparable samples at different known distances.</p>'}
      </section>
      <section id="analysis-sample-section" class="analysis-section" aria-labelledby="sample-comparison-title"><div class="analysis-section-head"><h2 id="sample-comparison-title">Sample comparison</h2>${historicalKeys.length?'<button data-observation-view="time">Over time →</button>':''}</div>
      ${d.points.length>1?`<div class="analysis-segments" aria-label="Comparison metric">${Object.entries(scales).map(([key,s])=>`<button data-sample-metric="${key}" aria-pressed="${key==='ec'}">${s.name}</button>`).join('')}</div><div class="analysis-chart"><canvas id="analysis-sample-chart" aria-label="Compare samples" role="img"></canvas><div class="analysis-empty-graph" id="analysis-sample-empty" hidden>No comparable readings for this metric.</div></div>`:'<div class="analysis-empty-graph">Add multiple sampling points to compare readings.</div>'}
      </section>
      ${historicalKeys.length?`<section id="historical-analysis" class="analysis-section" hidden><div class="analysis-section-head"><h2>Observations over time</h2><div><button data-observation-view="samples">Across locations</button> <button data-history-math>ƒ(x)</button></div></div><div class="analysis-segments">${historicalKeys.map(key=>`<button data-history-key="${key}">${scales[key].name}</button>`).join('')}</div><div class="analysis-chart"><canvas id="analysis-history-chart" role="img" aria-label="Matched readings by virtual cycle"></canvas></div></section>`:''}
      <section class="analysis-section" aria-labelledby="behind-title"><div class="analysis-section-head"><h2 id="behind-title">Behind the numbers</h2></div>
      <div class="analysis-concepts">${concepts.map(([key,symbol,name])=>`<button data-analysis-math="${key}"><span class="analysis-concept-symbol">${symbol}</span><span><strong>${name}</strong><small>${mathSummary(key,d)}</small></span><span class="analysis-concept-action">ƒ(x) ↗</span></button>`).join('')}
      ${d.virtual?'<button data-extra-math="coordinates">ƒ(x) Coordinate geometry</button><button data-extra-math="environment">ƒ(x) Virtual environment</button><button data-extra-math="sampling">ƒ(x) Sampling strategy</button>':''}</div></section>
      <div id="analysis-tooltip" role="tooltip" hidden></div>
      </div><dialog id="analysis-dialog" aria-labelledby="analysis-dialog-title"><h2 id="analysis-dialog-title"></h2><div id="analysis-dialog-body"></div><form method="dialog"><button>Close</button></form></dialog>`
    updateTips=bindDiagramTooltip($('.analysis-content'),$('#analysis-tooltip'))
    updateTips(tips)
    if (d.ecPoints.length) {
      const canvas=$('#analysis-distribution-chart')
      canvas.dataset.selected=''
      distribution=distributionChart(canvas,d,highlight);charts.push(distribution)
      canvas.addEventListener('pointerleave',()=>highlight(null))
    }
    if (d.points.length>1) setMetric('ec')
    if (historicalKeys.length) setHistory(historicalKeys[0])
    if (!reduced()) {
      counter=new IntersectionObserver(entries=>entries.forEach(({target,isIntersecting})=>{
        if (!isIntersecting) return
        target.classList.add('analysis-scale-visible');counter.unobserve(target)
        const amount=target.querySelector('[data-count]')
        if (!amount.dataset.count) return
        const value=Number(amount.dataset.count), start=performance.now()
        let frame
        const tick=now=>{
          counting.delete(frame)
          const fraction=Math.max(0,Math.min(1,(now-start)/450))
          amount.textContent=readingText(value*(1-(1-fraction)**3),amount.dataset.unit)
          if(fraction<1){frame=requestAnimationFrame(tick);counting.add(frame)}
        }
        frame=requestAnimationFrame(tick);counting.add(frame)
      }),{threshold:.2})
      root.querySelectorAll('.analysis-metric').forEach(el=>counter.observe(el))
    } else root.querySelectorAll('.analysis-metric').forEach(el=>el.classList.add('analysis-scale-visible'))
  }
  function setHistory(key) {
    historicalChart?.destroy()
    historicalChart=historyChart($('#analysis-history-chart'),d.intelligence.series[key],d.intelligence.tests,key)
    root.querySelectorAll('[data-history-key]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.historyKey===key)))
  }
  function setMap(mode) {
    let view=latestMap,tips=latestTips
    if(mode==='combined'){
      if(!cachedMap){const combinedTips={...latestTips};cachedMap={svg:combinedMap(d.intelligence,combinedTips),tips:combinedTips}}
      view=cachedMap.svg;tips=cachedMap.tips
    }
    if(mode==='coverage'){tips={...latestTips};view=combinedMap(d.intelligence,tips,true)}
    updateTips.destroy()
    $('#analysis-map').innerHTML=view
    $('#analysis-map-legend').hidden=mode==='latest'
    $('#analysis-map-legend').textContent=mode==='coverage'?'Green · near a sampled location. Tan · limited coverage.':'Estimated ECe · Unshaded areas lack local support'
    root.querySelectorAll('[data-map]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.map===mode)))
    updateTips=bindDiagramTooltip($('.analysis-content'),$('#analysis-tooltip'));updateTips(tips)
    if(mode==='latest')highlight(selected,true)
  }
  function setMetric(key) {
    root.querySelectorAll('[data-sample-metric]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.sampleMetric===key)))
    const canvas=$('#analysis-sample-chart')
    const usable=(key!=='ec'||d.statistics)&&d.points.some(p=>sampledValue(p,key)!==null)
    canvas.hidden=!usable
    $('#analysis-sample-empty').hidden=!!usable
    if (usable) {
      const next=sampleChart(canvas,d,key,bars)
      if (!bars) charts.push(next)
      bars=next
    }
  }
  root.addEventListener('click',event=>{
    const button=event.target.closest('[data-analysis-action],[data-analysis-math],[data-metric-info],[data-point],[data-sample-metric],[data-map],[data-idw],[data-history-key],[data-history-math],[data-location],[data-observation-view],[data-extra-math]')
    if (!button) return
    const {analysisAction,analysisMath,metricInfo,point,sampleMetric,segment}=button.dataset
    if (analysisAction==='home') home()
    if (analysisAction==='test') startTest()
    if (analysisMath) math(analysisMath,Number(segment))
    if (metricInfo) panel(scales[metricInfo].name,body=>{
      const context=metricInfo==='ec'&&!d.ece?'Probe EC and laboratory ECe use different measurement methods. ':''
      const values=d.virtual?d.points.map(p=>sampledValue(p,metricInfo)).filter(Number.isFinite):[]
      const mean=values.length?`<code>(${values.map(v=>fmt(v,4)).join(' + ')}) ÷ ${values.length} ≈ ${readingText(d.readings[metricInfo],scales[metricInfo].unit)}</code><p>${metricInfo==='ph'?'Descriptive average of the sampled pH readings. A mixture could have a different pH.':'Arithmetic mean of the selected samples.'}</p>`:''
      body.innerHTML=`<div class="analysis-info-art">${metricArt(metricInfo,d.readings[metricInfo])}</div><p>${html(context+scales[metricInfo].note)}</p>${mean}`
    })
    if (point!=null) highlight(Number(point),true)
    if (sampleMetric) setMetric(sampleMetric)
    if(button.dataset.map)setMap(button.dataset.map)
    if(button.hasAttribute('data-idw'))panel('Inverse distance weighting',body=>explainIdw(body,d.intelligence))
    if(button.dataset.extraMath==='coordinates')panel('Coordinate geometry',body=>{
      const [a,b]=d.points
      body.innerHTML=a&&b&&Number.isFinite(a.x)&&Number.isFinite(b.x)?`<code>d = √[((x₂ − x₁) × width)² + ((y₂ − y₁) × height)²]</code><pre>√[(${fmt((b.x-a.x)*virtualField.width,4)})² + (${fmt((b.y-a.y)*virtualField.height,4)})²] = ${fmt(distance(a,b),4)} virtual m</pre>`:'<p>Two located samples are required.</p>'
    })
    if(button.dataset.extraMath==='environment')panel('Virtual environment',body=>{
      body.innerHTML='<code>EC(x,y,t) = 1.2 + 4.8x + 0.5 sin(2πx) sin(πy) + scenario term</code><p>Explore the underlying model at the first sample coordinate.</p><label>Virtual cycle <input type="range" min="0" max="100" value="0"></label><output></output>'
      const slider=body.querySelector('input'), point=d.points.find(p=>Number.isFinite(p.x)&&Number.isFinite(p.y))??{x:.5,y:.5}
      const update=()=>{const r=virtualReadings(point,virtualField,{cycle:slider.valueAsNumber,scenario:d.intelligence.active.scenario});body.querySelector('output').textContent='Cycle '+slider.value+' · '+fmt(r.ec)+' dS/m at ('+fmt(point.x)+', '+fmt(point.y)+')'}
      slider.oninput=update;update()
    })
    if(button.dataset.extraMath==='sampling')panel('Sampling strategy',body=>{
      body.innerHTML='<p>Coverage gaps are ranked by distance to the nearest historical sample. Repeat locations take priority for matching across cycles.</p>'+d.intelligence.suggestions.map(s=>`<p>(${fmt(s.x)}, ${fmt(s.y)}) · ${html(s.reason)}</p>`).join('')
    })
    if(button.dataset.location!=null)panel('Location observations',body=>{
      body.innerHTML=d.intelligence.locations[Number(button.dataset.location)].observations.map(p=>`<p>${html(p.test.created.slice(0,10))} · Cycle ${fmt(p.test.cycle)} · ${fmt(p.ec)} dS/m · ${fmt(p.moisture)}% · pH ${fmt(p.ph)} · ${fmt(p.temperature)}°C</p>`).join('')
    })
    if(button.dataset.historyKey)setHistory(button.dataset.historyKey)
    if(button.dataset.observationView){
      const time=button.dataset.observationView==='time'
      $('#analysis-sample-section').hidden=time
      $('#historical-analysis').hidden=!time
      if(time)historicalChart?.resize()
      else bars?.resize()
    }
    if(button.hasAttribute('data-history-math')){
      const key=$('[data-history-key][aria-pressed=true]').dataset.historyKey, s=d.intelligence.series[key]
      panel('Historical calculations',body=>{body.innerHTML=`<p>Matched sample means by virtual cycle</p><pre>${s.rows.map(r=>r.cycle+': '+fmt(r.value,4)).join('\n')}</pre><p>Weighted mean = Σ(value × exp(−λΔcycle)) ÷ Σweights</p><pre>${s.weights.map(r=>fmt(r.value,4)+' × '+fmt(r.weight,4)).join(' + ')} → ${fmt(s.weighted,4)}</pre><p>Moving mean = mean of three consecutive matched observations.</p><pre>${s.moving.map(v=>fmt(v,4)).join(' · ')}</pre><p>Least-squares slope = Σ[(x−x̄)(y−ȳ)] ÷ Σ[(x−x̄)²]</p><pre>${s.fit?'Slope '+fmt(s.fit.slope,4)+' per cycle · R² '+fmt(s.fit.r2,3):'Three distinct cycles required.'}</pre>`})
    }
  })
  root.addEventListener('keydown',e=>{
    if (e.target.matches('[data-point]')&&(e.key==='Enter'||e.key===' ')) {e.preventDefault();highlight(Number(e.target.dataset.point),true)}
  })
  return {show,close,focusMetric(key){const related=$('[data-history-key="'+key+'"]');if(related){$('[data-observation-view=time]').click();related.click();$('#historical-analysis').scrollIntoView();return}const card=$('#analysis-'+key);card?.focus({preventScroll:true});card?.scrollIntoView({block:'start'})}}
}

