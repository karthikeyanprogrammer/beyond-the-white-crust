import {interpolation} from './analysis-data.js'
import {fmt,html} from './analysis-visuals.js'

export const concepts=[
  ['mean','μ','Arithmetic mean'],['range','↔','Range'],['sd','σ','Standard deviation'],
  ['gradient','Δ','Spatial gradient'],['interpolation','ƒ','Linear interpolation'],['change','%','Percentage change'],
]
export function mathSummary(key,d) {
  if(d.virtual&&d.ecPoints.length<2&&['range','sd'].includes(key)) return 'At least two samples needed'
  const s=d.statistics, seg=d.segments[0]
  const value=key==='gradient'?seg?.slope:key==='interpolation'?interpolation(seg,seg?(seg.start.distance+seg.end.distance)/2:NaN):key==='change'?d.change:s?.[key]
  if (!Number.isFinite(value)) return 'Insufficient comparable data'
  return fmt(value,key==='gradient'?4:2)+(key==='change'?'%':key==='gradient'?' dS/m per m':' dS/m')
}
const svg=(inner)=>'<svg class="math-diagram" viewBox="0 0 380 150" aria-hidden="true">'+inner+'</svg>'
const line=(x1,y1,x2,y2,cls='')=>`<line class="${cls}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`
const dot=(x,y)=>`<circle cx="${x}" cy="${y}" r="5" fill="#2b7154"/>`
const txt=(x,y,label)=>`<text x="${x}" y="${y}">${html(label)}</text>`
function barVisual(values,labels,mean) {
  const max=Math.max(.01,...values)*1.1, slot=330/values.length, y=v=>116-v/max*96
  return svg(line(23,116,355,116)+values.map((v,i)=>`<rect class="math-bar" x="${23+i*slot+slot*.16}" y="${y(v)}" width="${slot*.68}" height="${116-y(v)}" rx="3"/>`+(values.length<=9?txt(23+(i+.5)*slot,137,labels[i]):'')).join('')
    +(mean==null?'':line(23,y(mean),355,y(mean),'math-mean')))
}

export function renderMath(body,key,d,selectedSegment) {
  if(d.virtual&&d.ecPoints.length<2&&['range','sd'].includes(key)) {
    body.innerHTML='<p>At least two samples are needed to describe variation.</p>';return
  }
  const s=d.statistics, values=d.ecPoints.map(p=>p.ec), seg=selectedSegment??d.segments[0]
  let equation='', definitions='', solution='', note='', graphic=''
  if (key==='mean'&&s) {
    equation='μ = Σxᵢ / n';definitions='xᵢ = individual EC readings. n = number of valid samples.'
    solution=values.map(v=>fmt(v)).join(' + ')+' = '+fmt(s.sum)+'\n'+fmt(s.sum)+' ÷ '+s.n+' = '+fmt(s.mean)+' dS/m'
    graphic=barVisual(values,d.ecPoints.map(p=>p.label),s.mean)
  }
  if (key==='range'&&s) {
    equation='Range = maximum − minimum';definitions='The endpoints are the largest and smallest sampled EC values.'
    solution=fmt(s.max)+' − '+fmt(s.min)+' = '+fmt(s.range)+' dS/m'
    const x=v=>s.range===0?190:40+(v-s.min)/s.range*300
    graphic=svg(line(40,78,340,78)+line(x(s.min),78,x(s.max),78,'math-slope')+values.map(v=>dot(x(v),78)).join('')+txt(x(s.min),106,fmt(s.min))+(s.range?txt(x(s.max),106,fmt(s.max)):''))
  }
  if (key==='sd'&&s) {
    equation='σ = √[Σ(xᵢ − μ)² / n]';definitions='μ = sample set mean. n = number of readings. σ describes spread within this sampled set.'
    solution=values.map(v=>'('+fmt(v)+' − '+fmt(s.mean)+')²').join(' + ')+' = '+fmt(s.squares,4)+'\n√('+fmt(s.squares,4)+' ÷ '+s.n+') = '+fmt(s.sd,4)+' dS/m'
    note='A larger σ means greater variation among these samples. It does not establish variation across the whole field.'
    const x=v=>s.range===0?190:40+(v-s.min)/s.range*300, slot=Math.min(18,95/values.length)
    graphic=svg(line(x(s.mean),20,x(s.mean),127,'math-mean')+txt(x(s.mean),143,'Mean')+values.map((v,i)=>line(x(s.mean),26+i*slot,x(v),26+i*slot,'math-slope')+dot(x(v),26+i*slot)).join(''))
  }
  if ((key==='gradient'||key==='interpolation')&&seg) {
    const {start:a,end:b,slope}=seg, dx=b.distance-a.distance
    const falling=b.ec<a.ec, y1=falling?35:105, y2=b.ec===a.ec?y1:falling?105:35
    equation=key==='gradient'?'Gradient = (EC₂ − EC₁) / (d₂ − d₁)':'EC(x) = EC₁ + [(EC₂ − EC₁) / (d₂ − d₁)] × (x − d₁)'
    definitions='EC₁ and EC₂ are the readings at distances d₁ and d₂. x is a position between those points.'
    solution='ΔEC = '+fmt(b.ec)+' − '+fmt(a.ec)+' = '+fmt(b.ec-a.ec)+' dS/m\nΔdistance = '+fmt(b.distance)+' − '+fmt(a.distance)+' = '+fmt(dx)+' m\n'+fmt(b.ec-a.ec)+' ÷ '+fmt(dx)+' = '+fmt(slope,4)+' dS/m per m'
    note=d.virtual?'Distances use a virtual field 100 m wide and 56.25 m deep. Estimates apply only along the sampled line.':'The estimate applies only between these comparable samples along the sampled line.'
    graphic=svg(line(48,y1,328,y2,'math-slope')+line(48,y1,328,y1,'math-run')+line(328,y1,328,y2,'math-run')+dot(48,y1)+dot(328,y2)+txt(48,135,a.label+' · '+fmt(a.distance)+' m')+txt(328,135,b.label+' · '+fmt(b.distance)+' m')+(key==='interpolation'?'<circle id="math-moving-point" r="7" fill="#bd7849"/>':''))
    if (key==='interpolation') {
      body.innerHTML=graphic+`<label class="math-slider">Distance <output id="math-distance"></output><input id="math-x" type="range" min="0" max="1000" value="500"></label><code>${html(equation)}</code><p>${html(definitions)}</p><pre id="math-solution"></pre><small>${html(note)}</small>`
      const slider=body.querySelector('#math-x')
      const update=()=>{
        const f=slider.valueAsNumber/1000, x=a.distance+dx*f, ec=interpolation(seg,x)
        const marker=body.querySelector('#math-moving-point')
        marker.setAttribute('cx',48+280*f);marker.setAttribute('cy',y1+(y2-y1)*f)
        body.querySelector('#math-distance').textContent=fmt(x)+' m'
        body.querySelector('#math-solution').textContent=solution+'\n'+fmt(a.ec)+' + '+fmt(slope,4)+' × ('+fmt(x)+' − '+fmt(a.distance)+') = '+fmt(ec,4)+' dS/m estimated'
      }
      slider.oninput=update;update();return
    }
  }
  if (key==='change'&&d.change!==null) {
    equation='Change (%) = (new − original) / original × 100'
    definitions='Original and new values are means over the same matched sample locations.'
    solution='('+fmt(d.latest)+' − '+fmt(d.original)+') ÷ '+fmt(d.original)+' × 100 = '+fmt(d.change)+'%'
    note='Uses comparable readings from the previous survey. A zero original value has no defined percentage change.'
    graphic=barVisual([d.original,d.latest],['Previous','Latest'])
  }
  body.innerHTML=equation?graphic+'<code>'+html(equation)+'</code><p>'+html(definitions)+'</p><pre>'+html(solution)+'</pre>'+(note?'<small>'+html(note)+'</small>':''):
    '<p>Insufficient comparable data for this calculation.</p>'
}

