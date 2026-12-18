import { saltMass, equilibrium } from './accumulation-model.js'
import { withinField } from './field-geometry.js'
import { estimateAt } from './spatial-model.js'

export const dailyDefaults = Object.freeze({ input: 5, removal: .015, days: 90, regional: false, zones: {} })
export const quantities = {
  concentration: 'Concentration',
  accumulated: 'Accumulated change',
  daily: 'Daily change',
  equilibrium: 'Equilibrium',
  distance: 'Distance from equilibrium'
}

export function regionAt(field, { x, y }) {
  return Number(x >= field.width / 2) + 2 * Number(y >= field.height / 2)
}

export function initialAt(field, grid, { x, y }) {
  if (!withinField(field,x,y)) return null
  return estimateAt(grid.sites,x,y,field.method,field.power,field.sigma)?.tds ?? null
}

export function dailyParameters(field, conditions, point) {
  const zone = conditions.regional ? conditions.zones[regionAt(field,point)] : null
  return { initial: point.tds, input: zone?.input ?? conditions.input, removal: zone?.removal ?? conditions.removal }
}

export function dailyValue(params, day, mode = 'concentration') {
  if (!Number.isFinite(params.initial)) return null
  const current = saltMass(params,day)
  if (mode === 'accumulated') return current - params.initial
  if (mode === 'daily') return (1-params.removal)*params.input - params.removal*current
  if (mode === 'equilibrium') return equilibrium(params)
  if (mode === 'distance') {
    const limit = equilibrium(params)
    return limit === null ? null : Math.abs(current-limit)
  }
  return current
}

export function temporalDomain(field, grid, conditions, mode) {
  let min = mode === 'concentration' ? grid.min : 0
  let max = mode === 'concentration' ? grid.max : 0
  for (const point of grid.supported) {
    const params = dailyParameters(field,conditions,point)
    for (const day of [0,conditions.days]) {
      const value = dailyValue(params,day,mode)
      if (value !== null) { min = Math.min(min,value); max = Math.max(max,value) }
    }
  }
  if (mode === 'daily' || mode === 'accumulated') {
    const extent = Math.max(1,Math.abs(min),Math.abs(max))
    return { min:-extent,max:extent,base:0 }
  }
  return { min,max,base:min }
}

export function locationSeries(field, conditions, point) {
  const params = dailyParameters(field,conditions,point)
  return Array.from({length:conditions.days+1},(_,day)=>dailyValue(params,day))
}
