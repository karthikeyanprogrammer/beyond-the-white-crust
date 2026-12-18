import Chart from 'chart.js/auto'
import {scales, sampledValue} from './analysis-data.js'

export const fmt=(n, digits=2)=>Number.isFinite(n)?Number(n.toFixed(digits)).toString():'—'
export const readingText=(n,unit)=>Number.isFinite(n)?fmt(n)+(unit==='%'||unit==='°C'?unit:unit?' '+unit:''):'—'
export const html=(s)=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
export const reduced=()=>matchMedia('(prefers-reduced-motion: reduce)').matches

export function metricArt(key,value) {
  const proportion=value==null?0:Math.max(0,Math.min(1,value/(key==='ec'?16:key==='moisture'?55:50)))
  const terrain='<path fill="#c9dfcb" d="M0 0h200v76H0z"/><path fill="#9ab182" d="M0 58q50-22 100 0t100 0v20H0z"/><path fill="'+(key==='moisture'&&value!=null?'hsl(26 38% '+(54-proportion*29)+'%)':'#a97a54')+'" d="M0 71h200v49H0z"/><path fill="#755238" d="M0 102q60-9 107 0t93 0v18H0z"/>'
  const plant='<path class="analysis-stem" fill="#648c49" d="M97 72q0-21 7-34m-3 18q-16 0-21-14 16-2 21 14m1-4q4-18 22-17-1 16-22 17" stroke="#648c49" stroke-width="3"/><path d="M98 72q-4 20 2 39m-3-29-16 12m16-7 16 11" fill="none" stroke="#efd09e" stroke-width="2"/>'
  const dots=(count,fill,cls)=>Array.from({length:count},(_,i)=>`<circle class="${cls}" style="--i:${i}" cx="${13+i*37%174}" cy="${78+i*13%28}" r="2.6" fill="${fill}"/>`).join('')
  const inside={
    ec:terrain+plant+dots(Math.ceil(proportion*30),'#fff1d1','analysis-crystal'),
    moisture:terrain+plant+dots(Math.ceil(proportion*17),'#95e4ef','analysis-drop'),
    ph:'<rect width="200" height="120" fill="#e8e2cc"/><path d="M79 19h42m-34 0v26l-27 49q-5 11 9 11h62q14 0 9-11l-27-49V19" fill="#fbfaf1" stroke="#50766a" stroke-width="3"/><path d="M74 76h52l11 21q2 4-6 4H69q-8 0-6-4z" fill="'+(value==null?'#bcbaad':value<6.5?'#d9a04a':value<=7.5?'#7eaa66':'#8074b4')+'"/>'+(value==null?'':'<g class="analysis-bubbles" fill="#fff9cf"><circle cx="85" cy="88" r="3"/><circle cx="105" cy="83" r="3"/><circle cx="115" cy="93" r="2"/></g>'),
    temperature:terrain+'<circle cx="152" cy="31" r="18" fill="#edbc65"/><path d="M66 78V25a9 9 0 0 1 18 0v53a15 15 0 1 1-18 0Z" fill="#fff8e4" stroke="#59685e" stroke-width="3"/>'+(value==null?'':'<circle cx="75" cy="90" r="9" fill="#ca633f"/><path class="analysis-thermometer" d="M75 90V'+(90-proportion*62)+'" stroke="#ca633f" stroke-width="7" stroke-linecap="round"/>'),
  }
  return `<svg viewBox="0 0 200 120" aria-hidden="true">${inside[key]}</svg>`
}

const options=()=>({responsive:true,maintainAspectRatio:false,animation:{duration:reduced()?0:650},plugins:{legend:{display:false}},interaction:{mode:'nearest',intersect:true}})
export function distributionChart(canvas,data,highlight) {
  const {transect,spatial,segments}=data
  const segmentStarts=new Set(segments.map(s=>s.start.index))
  const values=transect.flatMap((p,i)=>[
    ...(spatial&&i&&!segmentStarts.has(transect[i-1].index)?[{x:(transect[i-1].distance+p.distance)/2,y:null}]:[]),
    {x:spatial?p.distance:i,y:p.ec,index:p.index,label:p.label},
  ])
  const o=options()
  if (!reduced()) o.animation.delay=context=>context.type==='data'?Math.min(context.dataIndex,12)*27:0
  return new Chart(canvas,{type:'line',data:{labels:spatial?undefined:transect.map(p=>p.label),datasets:[{
    data:values,tension:0,showLine:spatial,pointRadius:ctx=>ctx.raw?.index===canvas.dataset.selected*1 && canvas.dataset.selected!==''?8:5,
    pointHoverRadius:8,borderColor:'#38785b',backgroundColor:'#5b997532',pointBackgroundColor:'#28634b',fill:spatial,
  }]},options:{...o,onHover:(_,items,chart)=>highlight(items.length?chart.data.datasets[0].data[items[0].index].index:null),
    onClick:(_,items,chart)=>{if(items.length)highlight(chart.data.datasets[0].data[items[0].index].index,true)},
    plugins:{...o.plugins,tooltip:{callbacks:{title:items=>items[0].raw.label,label:item=>readingText(item.raw.y,'dS/m')}}},
    scales:{x:{type:spatial?'linear':'category',title:{display:true,text:spatial?(data.virtual?'Distance along transect (virtual m)':'Distance from reference (m)'):'Sampling point'}},
      y:{beginAtZero:true,title:{display:true,text:data.ece?'Simulated or supported ECe (dS/m)':'Electrical conductivity (dS/m)'},grid:{color:'#dce2d8'}}}}})
}

export function sampleChart(canvas,data,key,chart) {
  const metric=scales[key], values=data.points.map(p=>sampledValue(p,key)), finite=values.filter(Number.isFinite)
  const min=Math.min(...finite), max=Math.max(...finite)
  const dataset={data:values,backgroundColor:values.map(v=>v===null||min===max?'#6e9a82':v===max?'#24684d':v===min?'#bc8954':'#83a794'),borderRadius:7,maxBarThickness:64}
  if (chart) {chart.data.datasets[0]=dataset;chart.options.scales.y.title.text=metric.unit||'pH';chart.update();return chart}
  return new Chart(canvas,{type:'bar',data:{labels:data.points.map(p=>p.label),datasets:[dataset]},
    options:{...options(),scales:{y:{beginAtZero:true,title:{display:true,text:metric.unit||'pH'}}}}})
}

