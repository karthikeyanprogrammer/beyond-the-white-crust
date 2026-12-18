export const recoveryConfig = Object.freeze({
  targetECe: 1.7, residualECe: 0.8, removal: 0.20,
  targetMoisture: 26, irrigationGain: 0.30, mulchedIrrigationGain: 0.40,
  evaporation: 0.04, mulchedEvaporation: 0.015,
  minCycles: 1, maxCycles: 20, initialCycles: 8, cycleMs: 720,
  assumptions: Object.freeze({waterSuitable:true, drainageAdequate:true, evaporationMatters:true}),
})

const valid = (value, max = Infinity) => Number.isFinite(value) && value >= 0 && value <= max
export const canSimulate = ({ec, moisture, ece}) => (ece && valid(ec)) || valid(moisture, 100)
const has = (remedies, name) => remedies.includes(name)

export function recommend(baseline, assumptions, selected = [], config = recoveryConfig) {
  const highECe = baseline.ece && valid(baseline.ec) && baseline.ec > config.targetECe
  const belowMoisture = valid(baseline.moisture, 100) && baseline.moisture < config.targetMoisture
  return [
    ...(highECe && assumptions.waterSuitable && assumptions.drainageAdequate ? ['leach'] : []),
    ...(!assumptions.drainageAdequate && has(selected, 'leach') ? ['drain'] : []),
    ...(belowMoisture ? ['irrigate'] : []),
    ...(valid(baseline.moisture, 100) && assumptions.evaporationMatters ? ['mulch'] : []),
  ]
}

export function simulateRecovery(baseline, remedies, assumptions, cycles, config = recoveryConfig) {
  const n = valid(cycles) ? Math.min(cycles, config.maxCycles) : 0
  const initial = baseline.ece && valid(baseline.ec) ? baseline.ec : null
  const irrigating = has(remedies, 'irrigate') && assumptions.waterSuitable
  const mulched = has(remedies, 'mulch')
  const removal = has(remedies, 'leach') && assumptions.waterSuitable
    && (assumptions.drainageAdequate || has(remedies, 'drain')) ? config.removal : 0
  const floor = initial === null ? null : Math.min(initial, config.residualECe)
  const ec = initial === null ? null : floor + (initial - floor) * (1 - removal) ** n
  const moistureStart = valid(baseline.moisture, 100) ? baseline.moisture : null
  const moistureTarget = irrigating && moistureStart !== null && moistureStart < config.targetMoisture
    ? config.targetMoisture : moistureStart
  const moistureRate = moistureTarget !== moistureStart
    ? (mulched ? config.mulchedIrrigationGain : config.irrigationGain)
    : assumptions.evaporationMatters && !irrigating ? (mulched ? config.mulchedEvaporation : config.evaporation) : 0
  const destination = moistureTarget !== moistureStart ? moistureTarget : moistureRate ? 0 : moistureStart
  const moisture = moistureStart === null ? null : destination + (moistureStart - destination) * (1 - moistureRate) ** n
  return {
    n, ec, moisture, removal, floor, moistureRate, destination,
    reduction: initial > 0 ? 100 * (initial - ec) / initial : null,
    ph: Number.isFinite(baseline.ph) ? baseline.ph : null,
    temperature: Number.isFinite(baseline.temperature) ? baseline.temperature : null,
  }
}

export function projectSamples(baseline, remedies, assumptions, cycles, scope, location) {
  if(!baseline.samples?.length)return simulateRecovery(baseline,remedies,assumptions,cycles)
  const samples=baseline.samples.filter(p=>!location||p.id===location)
  const projections=samples.map(p=>{
    const original={...p,ece:baseline.ece}
    const excluded=scope&&!scope.includes(p.id)
    const projected=simulateRecovery(original,remedies,assumptions,excluded?0:cycles)
    return excluded?{...projected,removal:0,moistureRate:0}:projected
  })
  if(projections.length===1)return projections[0]
  const average=values=>{const v=values.filter(Number.isFinite);return v.length?v.reduce((a,b)=>a+b,0)/v.length:null}
  const result=Object.fromEntries(['ec','moisture','ph','temperature','removal','floor','destination','moistureRate'].map(k=>[k,average(projections.map(p=>p[k]))]))
  const start=average(samples.map(p=>p.ec))
  return {...result,n:cycles,reduction:baseline.ece&&start>0?100*(start-result.ec)/start:null}
}

