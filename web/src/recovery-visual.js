import {soilIllustration} from './soil-illustration.js'
import {bindDiagramTooltip, diagramTips} from './diagram-tooltip.js'
import {recoveryConfig as config} from './recovery-model.js'

const drops = (type, coordinates, topic=type) => coordinates.map(([x, y], i) =>
  `<circle class="recovery-flow" data-diagram="${topic}" data-kind="${type}" data-flow="${i}" cx="${x}" cy="${y}" r="7"/>`).join('')
const mini = {
  leach:'<path d="M92 53v45m52-54v65m52-54v48" stroke="#70c1d4" stroke-dasharray="7 5" stroke-width="4"/><path class="mini-process mini-down" d="m92 75-5 8a5 5 0 1 0 10 0zm52-13-5 8a5 5 0 1 0 10 0zm52 12-5 8a5 5 0 1 0 10 0z" fill="#8edcea"/>',
  drain:'<path d="M53 108h176l38-12" fill="none" stroke="#354848" stroke-width="17"/><path d="M53 108h176l38-12" fill="none" stroke="#8dbec7" stroke-width="8"/><path class="mini-process mini-side" d="M100 108h52m26 0h40" stroke="#e4fafb" stroke-width="3" stroke-dasharray="6 8"/>',
  irrigate:'<path d="M40 54h176" stroke="#294943" stroke-width="7" stroke-linecap="round"/><circle cx="92" cy="55" r="4" fill="#94d6e2"/><circle cx="158" cy="55" r="4" fill="#94d6e2"/><path class="mini-process mini-down" d="m92 63-4 7a4 4 0 1 0 8 0zm66 1-4 7a4 4 0 1 0 8 0z" fill="#9ae3ed"/>',
  mulch:'<path d="m26 55 21-6 23 6 18-5 27 6 20-7 24 6 23-6 25 6 28-5 16 6" stroke="#e8bf78" fill="none" stroke-width="8"/><path class="mini-process mini-up" d="M68 45v-9m145 11V36" stroke="#f8f0d3" stroke-width="3" stroke-dasharray="3 3"/>',
}

export function remedyArt(key) {
  return `<svg viewBox="0 0 270 128" aria-hidden="true">
    <path d="M0 0h270v56H0z" fill="#c8dfd2"/><path d="M0 45q57-19 118 0t152-3v21H0z" fill="#a5bb8a"/>
    <path d="M0 56h270v72H0z" fill="#a8754c"/><path d="M0 108q75-12 149 0t121-1v21H0z" fill="#785338"/>
    <path d="M125 55q0-15 9-31" stroke="#5e843e" stroke-width="4" fill="none"/>
    <path d="M129 41q-21 2-26-16 16-4 26 16m2-5q6-20 26-17-2 18-26 17" fill="#749a4d"/>
    <path d="M125 56q-4 23 3 44m-4-32-15 14m16-3 17 12" stroke="#edc39b" stroke-width="2" fill="none"/>
    <path d="m53 79 3 3-3 3-3-3zm120 9 3 3-3 3-3-3zm53 4 3 3-3 3-3-3z" fill="#fff1d6"/>
    ${mini[key]}</svg>`
}

function equipment(remedies) {
  return [
    remedies.includes('mulch') ? '<path class="recovery-mulch" data-diagram="mulch" d="M32 185l55 4 45-7 51 2m69 3 62-3 65 2 45-4m103 2 59 2 63-5 57 4m66 0 59-4 64 5 57-5m53 5 58-4 63 4" />' : '',
    remedies.includes('drain') ? '<path class="recovery-drain" data-diagram="drain" d="M90 302h914l186-30"/><path class="recovery-perforation" pointer-events="none" d="M100 302h904l186-30"/>'
      + drops('drain',[160,330,500,670,840,1004].map(x=>[x,302])) : '',
    remedies.includes('irrigate') ? '<path class="recovery-drip" data-diagram="irrigate" d="M100 180h222m60 0h225m53 0h234m42 0h193"/>'
      + [175,450,718,1015].map(x=>`<ellipse class="moisture-plume" cx="${x}" cy="223" rx="30" ry="17"/>`).join('')
      + drops('drip',[145,420,701,1000].map(x=>[x,186]),'water') : '',
    remedies.includes('leach') ? drops('leach',[79,260,353,559,620,805,901,1100].map(x=>[x,173]),'water') : '',
    remedies.length ? drops('evaporate',[271,509,813,1108].map(x=>[x,177])) : '',
  ].join('')
}

const format = (value, unit) => !Number.isFinite(value) ? '—' : `${Number(value.toFixed(2))}${!unit || unit === '%' || unit === '°C' ? '' : ' '}${unit}`
export {format}

export function mountRecoveryScene(root, id, tooltip, baseline, remedies = []) {
  root.innerHTML = soilIllustration(id, equipment(remedies))
  const updateTips = bindDiagramTooltip(root.firstElementChild, tooltip)
  const salts = [...root.querySelectorAll('.salt')]
  const deposit = root.querySelector('.crust-mark')
  const flows = [...root.querySelectorAll('.recovery-flow')]
  const moisturePlumes = [...root.querySelectorAll('.moisture-plume')]
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  let lastCycle
  return {
    update(state, progress, assumptions) {
      const ec = state.ec
      const stress = ec === null ? 0 : Math.min(1, Math.max(0, (ec - config.targetECe) / 2))
      const density = ec === null ? 0 : Math.min(1, ec / Math.max(3.5, baseline.ec))
      const moisture = state.moisture
      root.classList.toggle('salty', density > 0)
      deposit.style.visibility = stress > 0 ? '' : 'hidden'
      deposit.style.opacity = stress
      root.style.setProperty('--recovery-stress', String(stress * 100) + '%')
      root.style.setProperty('--droop', (stress * 15) + 'deg')
      root.style.setProperty('--droop-left', (-stress * 15) + 'deg')
      root.style.setProperty('--soil-mid', moisture == null ? '#9f704c' :
        `color-mix(in srgb, #b07c51 ${Math.max(0, 100 - moisture * 2.5)}%, #69482f)`)
      const fractionRemoved = state.reduction === null ? 0 : state.reduction / 100
      salts.forEach((salt, index) => {
        const visible = (index * 17 % salts.length) / salts.length < density
        salt.style.visibility = visible ? '' : 'hidden'
        salt.style.translate = reduced.matches ? '' : `0 ${fractionRemoved * (11 + index % 8)}px`
      })
      const wetting = assumptions.waterSuitable && moisture != null && baseline.moisture != null
        ? Math.min(1, Math.max(0, moisture-baseline.moisture)/6) : 0
      moisturePlumes.forEach(plume=>{
        plume.setAttribute('rx', 30 + wetting * 42)
        plume.setAttribute('ry', 17 + wetting * 21)
        plume.style.opacity = wetting * .38
      })
      for (const flow of flows) {
        const type = flow.dataset.kind
        const active = type === 'leach' || type === 'drip' ? assumptions.waterSuitable : type === 'drain' ? state.removal > 0 : assumptions.evaporationMatters
        const phase = reduced.matches ? .3 : (progress * (type === 'evaporate' && remedies.includes('mulch') ? .23 : 1) + Number(flow.dataset.flow) * .16) % 1
        flow.style.visibility = active && (type !== 'evaporate' || !remedies.includes('mulch') || phase < .24) ? '' : 'hidden'
        flow.style.opacity = Math.sin(phase * Math.PI).toFixed(2)
        const travel = phase * 185
        const rise = Math.max(0, Number(flow.getAttribute('cx')) + travel - 1004) * 30 / 186
        const depth = type === 'leach' ? state.removal > 0 ? 111 : 64 : type === 'drip' ? 59 : -31
        flow.style.translate = type === 'drain' ? `${travel}px ${-rise}px` : `0 ${phase * depth}px`
      }
      const cycle = Math.floor(progress)
      if (lastCycle === cycle) return
      lastCycle = cycle
      updateTips({
        ...diagramTips(state, {ec:stress>0?'Elevated':'',moisture:moisture!=null && moisture<config.targetMoisture?'Low':''}, baseline.ece, (key,unit)=>format(state[key],unit)),
        water:{title:'Water movement', detail:'Illustrated movement during a simulated day.'},
        drain:{title:'Drainage pipe', detail:'Provides an outlet for water below the root zone.'},
        mulch:{title:'Mulch cover', detail:'Slows evaporation from the soil surface.'},
        irrigate:{title:'Drip line', detail:'Delivers water near plant roots.'},
        evaporate:{title:'Evaporation', detail:'Water vapour leaves the surface.'},
      }, {preserve:true})
    },
    destroy: updateTips.destroy,
  }
}

