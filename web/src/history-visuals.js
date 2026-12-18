import Chart from 'chart.js/auto'
import {estimateEC,intelligenceConfig} from './soil-intelligence.js'
import {fmt,html,reduced} from './analysis-visuals.js'
import {aerialField,beds} from './virtual-field-view.js'

export function historyChart(canvas,series,tests,key) {
  const datasets=[{label:'Matched samples',data:series.rows.map(r=>({x:r.cycle,y:r.value})),borderColor:'#317157',pointRadius:5}]
  if(series.moving.some(Number.isFinite))datasets.push({label:'3-test mean',data:series.rows.map((r,i)=>({x:r.cycle,y:series.moving[i]})),borderColor:'#ad7041',borderDash:[4,3]})
  if(series.fit)datasets.push({label:'Linear fit',data:series.rows.map(r=>({x:r.cycle,y:series.fit.intercept+series.fit.slope*r.cycle})),borderColor:'#747389',pointRadius:0,borderDash:[3,4]})
  datasets.push({label:'All sampled means',showLine:false,pointStyle:'rectRot',pointRadius:5,backgroundColor:'#ab8057',data:tests.flatMap(t=>Number.isFinite(t.cycle)&&Number.isFinite(t.aggregate?.[key])?[{x:t.cycle,y:t.aggregate[key],date:t.created,count:t.points.length}]:[])})
  return new Chart(canvas,{type:'line',data:{datasets},options:{responsive:true,maintainAspectRatio:false,animation:{duration:reduced()?0:490},plugins:{tooltip:{callbacks:{afterLabel:context=>context.raw.date?context.raw.date.slice(0,10)+' · '+context.raw.count+' samples':''}}},scales:{x:{type:'linear',title:{display:true,text:'Virtual cycle'}}}}})
}

export function combinedMap(engine,tips,coverage=false,{id='combined', markers=true, overlay=''}={}) {
  const cols=28,rows=16,w=beds.width/cols,h=beds.height/rows
  const colors=['#43834a','#caa744','#d28a44','#b95042']
  const cells=Array.from({length:cols*rows},(_,i)=>{
    const x=i%cols,y=Math.floor(i/cols), estimate=estimateEC({x:(x+.5)/cols,y:(y+.5)/rows},engine)
    if(!estimate?.weights.length)return ''
    const key=id+'-idw-'+i
    tips[key]={title:'Estimated ECe',value:fmt(estimate.value)+' dS/m',detail:estimate.weights.length+' locations · nearest '+fmt(estimate.nearest)+' virtual m'}
    return `<rect data-hover-only data-diagram="${key}" x="${beds.x+x*w}" y="${beds.y+y*h}" width="${w+.3}" height="${h+.3}" fill="${colors[Math.min(3,Math.floor(estimate.value/2))]}" opacity=".63"/>`
  }).join('')
  const pins=engine.locations.map((g,i)=>{
    const p=g.observations.at(-1), key='location-'+i
    tips[key]={title:'Sampled location',value:fmt(p.ec)+' dS/m',detail:g.observations.length+' observations · '+p.test.created.slice(0,10)+' · '+fmt(p.moisture)+'% · pH '+fmt(p.ph)+' · '+fmt(p.temperature)+'°C'}
    return `<g data-location="${i}" role="button" tabindex="0" data-diagram="${key}" transform="translate(${beds.x+g.x*beds.width} ${beds.y+g.y*beds.height})"><circle r="${p.test.id===engine.active.id?9:6}" fill="${p.test.id===engine.active.id?'#f8f5dc':'#527c62'}" stroke="#214532" stroke-width="3"/>${g.observations.length>1?'<circle r="13" fill="none" stroke="#f8f5dc" stroke-width="2" pointer-events="none"/>':''}</g>`
  }).join('')
  const coverageLayer=engine.coverageGrid.map(p=>`<rect x="${beds.x+(p.x-.05)*beds.width}" y="${beds.y+(p.y-.05)*beds.height}" width="${beds.width/10}" height="${beds.height/10}" fill="${p.covered?'#8bbb85':'#e1bd84'}" opacity=".55"/>`).join('')
  return aerialField(id,(coverage?coverageLayer:cells)+(markers?pins:'')+overlay)
}
export function explainIdw(body,engine) {
  body.innerHTML='<p>EC = Σ(w × ECᵢ) ÷ Σw. Weight = exp(−λΔt) ÷ dᵖ.</p><label>Horizontal position<input type="range" min="0" max="100" value="50"></label><label>Vertical position<input type="range" min="0" max="100" value="50"></label><div class="idw-preview"></div><pre></pre>'
  const inputs=[...body.querySelectorAll('input')]
  const update=()=>{
    const [x,y]=inputs.map(i=>i.valueAsNumber/100), result=estimateEC({x,y},engine)
    body.querySelector('.idw-preview').innerHTML=aerialField('idw-math',(result?.weights??[]).map(({p,w})=>`<path d="M${beds.x+x*beds.width} ${beds.y+y*beds.height}L${beds.x+p.x*beds.width} ${beds.y+p.y*beds.height}" stroke="#fff8da" stroke-width="${2+Math.min(8,w*1000)}"/>`).join('')+`<circle cx="${beds.x+x*beds.width}" cy="${beds.y+y*beds.height}" r="11" fill="#fff4ce"/>`)
    body.querySelector('pre').textContent=result?[
      'p = '+intelligenceConfig.power+' · λ = '+intelligenceConfig.decay+' per virtual cycle',
      ...result.weights.map(({p,d,w})=>fmt(d,3)+' m → weight '+fmt(w,6)+' × '+fmt(p.ec,3)+' dS/m = '+fmt(w*p.ec,6)),
      (result.weights.length?'Weighted estimate: ':'Exact-location reading: ')+fmt(result.value,4)+' dS/m',
    ].join('\n'):'Insufficient local coverage for an estimate.'
  }
  inputs.forEach(i=>i.oninput=update);update()
}

