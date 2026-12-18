import Chart from 'chart.js/auto'

export function sampleProjectionChart(canvas,samples,projected) {
  return new Chart(canvas,{type:'bar',data:{labels:samples.map((_,i)=>'Sample '+(i+1)),datasets:[
    {label:'Recorded baseline',data:samples.map(p=>p.ec),backgroundColor:'#a67750'},
    {label:'Projected',data:projected,backgroundColor:'#397258'},
  ]},options:{responsive:true,maintainAspectRatio:false,interaction:{mode:'index',intersect:false},
    scales:{y:{beginAtZero:true,title:{display:true,text:'ECe (dS/m)'}}}}})
}

const names = {ec:'Salinity (dS/m)', moisture:'Moisture (%)'}
const units = {ec:' dS/m', moisture:'%'}
const line = (label, data, color, dashed=false) => ({
  label, data, borderColor:color, backgroundColor:color, borderWidth:2,
  borderDash:dashed?[5,5]:[], pointRadius:2, pointHoverRadius:5, pointStyle:'line', tension:.24,
})

export function recoveryChart(canvas, metric, baseline, states, comparison = false) {
  const reference = baseline[metric]
  const datasets = comparison
    ? [{label:names[metric], data:[reference, states.at(-1)[metric]], backgroundColor:['#a67750','#397258'], borderRadius:6, maxBarThickness:42}]
    : [line('Treatment',states.map(s=>s[metric]),'#2c765a'),
      line('Unchanged reference',states.map(()=>reference),'#a3714a',true)]
  return new Chart(canvas, {
    type:comparison?'bar':'line',
    data:{labels:comparison?['Before','Projected']:states.map(s=>String(s.n)),datasets},
    options:{responsive:true,maintainAspectRatio:false,animation:{duration:matchMedia('(prefers-reduced-motion: reduce)').matches?0:180},
      interaction:{mode:'index',intersect:false},
      plugins:{legend:{display:!comparison,position:'bottom',labels:{usePointStyle:true,boxWidth:8,font:{size:10}}},
        tooltip:{callbacks:{title:(items)=>comparison?items[0].label:'Day '+items[0].label,
          label:(item)=>item.dataset.label+': '+Number(item.raw.toFixed(3))+units[metric]}}},
      scales:{x:{grid:{display:false},ticks:{maxTicksLimit:8,callback:value=>comparison?(value===0?'Before':'Projected'):'Day '+value}},
        y:{beginAtZero:true,suggestedMax:metric==='moisture'?Math.max(30,reference):reference,
          grid:{color:'#d1d9ce80'},ticks:{maxTicksLimit:5,callback:(value)=>value+units[metric]}}},
    },
  })
}

export function updateRecoveryChart(chart, metric, states, initial, total) {
  chart.data.labels = Array.from({length:total+1},(_,i)=>String(i))
  chart.data.datasets[0].data = states.map(s=>s[metric])
  chart.data.datasets[1].data = chart.data.labels.map(()=>initial)
  chart.update()
}

