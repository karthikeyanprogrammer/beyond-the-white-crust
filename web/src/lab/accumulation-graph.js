export const number = value => new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 }).format(value)

export function graph(rows, reference, state, equilibrium) {
  const x = cycle => 66 + cycle / (rows.length - 1) * 527
  const caps = rows.concat(reference ?? [])
  const net = state.mode === 'Net Change'
  const balance = state.mode === 'Mass Balance'
  const selected = (state.active && reference ? reference : rows)[state.cycle]
  const high = Math.max(1, ...(balance ? [selected.previous + selected.input] :
    caps.map(r => net ? r.change : r.mass)))
  const visibleEquilibrium = equilibrium !== null && equilibrium <= high * 1.8
  const max = Math.max(high, !net && !balance && visibleEquilibrium ? equilibrium : 0)
  const low = net ? Math.min(0, ...caps.map(r => r.change)) : 0
  const y = v => 284 - (v - low) / (max - low) * 247
  const path = data => data.map(r => `${x(r.cycle)},${y(r.mass)}`).join(' ')
  const curve = (data, colour) => `<polyline points="${path(data)}" fill="none" stroke="${colour}" stroke-width="2.5" stroke-dasharray="6 5" opacity=".65"/>
    <polyline points="${path(data.slice(0, state.cycle + 1))}" fill="none" stroke="${colour}" stroke-width="3.6"/>
    ${data.map(r => `<circle cx="${x(r.cycle)}" cy="${y(r.mass)}" r="${r.cycle === state.cycle ? 6.1 : 2.7}" stroke="${r.cycle === state.cycle ? '#fbf8e9' : 'none'}" stroke-width="1.6" fill="${colour}"/>`).join('')}`
  const bars = (data, comparison = false) => data.slice(1).map(r => {
    const w = Math.min(24, 360 / data.length) * (reference ? .52 : 1)
    return `<rect x="${x(r.cycle) - w * (comparison ? 0 : 1)}" y="${Math.min(y(0),y(r.change))}" width="${w}" height="${Math.abs(y(0)-y(r.change))}" fill="${comparison ? '#7150b8' : r.change < 0 ? '#177ead' : '#c75b12'}" opacity="${r.cycle <= state.cycle ? 1 : .54}"/>`
  }).join('')
  const segments = (names, values, xpos, colors) => {
    let base = 0
    return values.map((v, i) => {
      const bottom = y(base)
      base += v
      return `<rect x="${xpos}" y="${y(base)}" width="86" height="${bottom-y(base)}" fill="${colors[i]}"><title>${names[i]} · ${number(v)} mg</title></rect>`
    }).join('')
  }
  const ticks = [...new Set(Array.from({ length: 6 }, (_, i) => Math.round(i * (rows.length - 1) / 5)))]
  return `<svg viewBox="0 0 632 331" data-ac-chart role="group" aria-label="${state.mode} graph in milligrams">
    <defs><linearGradient id="ac-fill" x2="0" y2="1"><stop stop-color="#c75b12" stop-opacity=".28"/><stop offset="1" stop-color="#c75b12" stop-opacity=".02"/></linearGradient></defs>
    <text x="65" y="19">${net ? 'Net salt change (mg)' : 'Modelled salt mass (mg)'}</text>
    ${Array.from({ length: 5 }, (_, i) => {
      const v = low + (max - low) * i / 4
      return `<path d="M66 ${y(v)}H593" class="ac-gridline"/><text x="59" y="${y(v)+4}" text-anchor="end">${number(v)}</text>`
    }).join('')}
    <path d="M66 37V284H593 M66 ${y(0)}H593" class="ac-axis"/>
    ${balance ? `
      ${segments(['Previous mass','Introduced'], [selected.previous,selected.input], 185, ['#be7131','#339ffc'])}
      ${segments(['Retained','Removed'], [selected.mass,selected.removed], 387, ['#c75b12','#168778'])}
      <text x="228" y="306" text-anchor="middle">Previous + introduced</text>
      <text x="430" y="306" text-anchor="middle">Retained + removed</text>`
      : `
      ${ticks.map(t => `<text x="${x(t)}" y="302" text-anchor="middle">${t}</text>`).join('')}
      <text x="593" y="322" text-anchor="end">Irrigation cycles</text>
      ${net ? bars(rows) + (reference ? bars(reference,true) : '') : `
        <polygon points="${path(rows)} 593,284 66,284" fill="url(#ac-fill)"/>
        ${curve(rows, '#c75b12')}${reference ? curve(reference,'#7150b8') : ''}
        ${visibleEquilibrium ? `<path class="ac-eq-line" d="M66 ${y(equilibrium)}H593"/><text class="ac-eq-label" x="590" y="${y(equilibrium)-6}" text-anchor="end">Equilibrium · ${number(equilibrium)} mg</text>` : ''}`}
      <path d="M${x(state.cycle)} 37V284" class="ac-cursor"/>
      <rect x="60" y="26" width="540" height="267" fill="transparent" data-ac-plot/>
      ${reference && !net ? [rows,reference].map((data,i)=> `<polyline points="${path(data)}" class="ac-curve-hit" data-curve="${i}" tabindex="0" role="button" aria-label="Select scenario ${i ? 'B' : 'A'}"/>`).join('') : ''}
      ${!net && visibleEquilibrium ? `<path class="ac-eq-hit" d="M66 ${y(equilibrium)}H593" data-equilibrium tabindex="0" role="button" aria-label="Explain equilibrium"><title>Equilibrium = A(1 − k) / k</title></path>` : ''}
    `}
  </svg>`
}
