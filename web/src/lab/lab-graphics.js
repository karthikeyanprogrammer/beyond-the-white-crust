export const fmt = (x, digits=3) => Number.isFinite(x) ? Number(x).toFixed(digits) : '—'

export function graph({maxX,maxY,minY=0,xLabel,yLabel,draw,timeScale=false}) {
  const l=65,r=24,top=28,bottom=45
  const w=timeScale?l+r+731*maxX/10:950
  const h=timeScale?385:300
  const x=v=>l+v/maxX*(w-l-r)
  const y=v=>h-bottom-(v-minY)/(maxY-minY)*(h-top-bottom)
  const grid=Array.from({length:6},(_,i)=>{
    const a=maxX*i/5,b=minY+(maxY-minY)*i/5
    return `<path class="graph-grid" d="M${x(a)} ${top}V${h-bottom}M${l} ${y(b)}H${w-r}"/>
      <text x="${x(a)}" y="${h-bottom+18}" text-anchor="middle">${fmt(a,1)}</text><text x="${l-8}" y="${y(b)+4}" text-anchor="end">${fmt(b,2)}</text>`
  }).join('')
  return `<svg xmlns="http://www.w3.org/2000/svg" class="lab-chart" style="--chart-width:${timeScale?w/820*100:100}%" viewBox="0 0 ${w} ${h}" role="group" aria-label="${yLabel} by ${xLabel}">
    ${grid}<path class="graph-axis" d="M${l} ${top}V${h-bottom}H${w-r}"/>
    <text x="${l}" y="16">${yLabel}</text><text x="${w-r}" y="${h-6}" text-anchor="end">${xLabel}</text>
    ${draw(x,y)}</svg>`
}

export function apparatus(state) {
  return `<svg class="apparatus ${state}" viewBox="0 0 245 220" aria-label="Conceptual TDS probe and soil-water extract" role="img">
    <defs><clipPath id="extract"><path d="M44 111h100v72q0 14-16 14H60q-16 0-16-14Z"/></clipPath></defs>
    <path class="cable" d="M94 59V35q0-22 28-22h54q18 0 18 17v18"/>
    <rect x="165" y="48" width="62" height="53" rx="7" fill="#103c32"/>
    <path d="M175 77h9l5-8 4 11 5-5h16" fill="none" stroke="#83e3b5"/>
    <circle class="signal-led" cx="215" cy="60" r="3" fill="#71dda1"/>
    <g class="probe"><rect x="86" y="54" width="16" height="48" rx="4" fill="#205341"/><path d="M90 101v19m8-19v19" stroke="#205341" stroke-width="2"/></g>
    <path d="M38 110h112l-6 70q-1 20-16 20H61q-15 0-17-20Z" fill="#fff6" stroke="#3c7368" stroke-width="2"/>
    <g clip-path="url(#extract)"><path class="liquid-surface" d="M42 146q27-7 52 0t52 0v54H42" fill="#5caa98" opacity=".74"/>
    ${Array.from({length:22},(_,i)=>`<circle class="ion" style="--delay:${-i*.29}s" cx="${51+(i*31)%86}" cy="${150+(i*19)%45}" r="${i%3===0?2.3:1.35}" fill="${i%3===0?'#835239':'#146b72'}"/>`).join('')}
    <path class="probe-field" d="M74 162q20-24 40 0M68 171q26-29 52 0M80 157q14-16 28 0" fill="none" stroke="#326c70" stroke-dasharray="3 3"/></g>
    <path class="glass-shine" d="M48 117l5 57q2 13 10 16m75-67-4 52"/>
    <path d="M127 128h11m-8 9h8m-11 9h11" stroke="#3c7368"/>
  </svg>`
}

export const line=(x1,y1,x2,y2,cls)=>`<line class="${cls}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`
export const point=(x,y,action,index,description,cls='')=>`<circle class="graph-point ${cls}" cx="${x}" cy="${y}" r="5" role="button" tabindex="0" data-act="${action}" data-i="${index}" aria-label="${description}"><title>${description}</title></circle>`
export const path=(points,x,y,cls)=>points.length ? `<path class="${cls}" d="${points.map(([a,b],i)=>`${i?'L':'M'}${x(a)} ${y(b)}`).join(' ')}"/>` : ''
