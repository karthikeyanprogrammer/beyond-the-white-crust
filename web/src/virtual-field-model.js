export const virtualField = Object.freeze({
  version:'2.0', id:'irrigation-gradient-v2', width:100, height:56.25, maxSamples:5, lineTolerance:0.5,
  ec:{base:1.2, gradient:4.8, variation:.5, min:0, max:8},
  moisture:{base:30, gradient:-12, variation:2, min:0, max:100},
  ph:{base:6.8, gradient:.8, variation:.1, min:0, max:14},
  temperature:{base:27, gradient:6, variation:1, min:15, max:45},
})
export const scenarios=Object.freeze({stable:{ec:0,moisture:0},dry:{ec:.22,moisture:-.65},managed:{ec:-.24,moisture:.52}})
export const validLocation=({x,y})=>[x,y].every(v=>Number.isFinite(v)&&v>=0&&v<=1)
export function virtualReadings(location, config=virtualField, environment={cycle:0,scenario:'stable'}) {
  if (!validLocation(location)) throw new RangeError('Choose a location inside the field.')
  const {x,y}=location
  const waves={ec:Math.sin(2*Math.PI*x)*Math.sin(Math.PI*y),moisture:Math.sin(Math.PI*y),ph:Math.sin(2*Math.PI*y),temperature:Math.sin(Math.PI*y)}
  return Object.fromEntries(Object.entries(waves).map(([key,wave])=>{
    const {base,gradient,variation,min,max}=config[key]
    const temporal=scenarios[environment.scenario]?.[key]??0
    const cycle=Number.isFinite(environment.cycle)?Math.max(0,environment.cycle):0
    const value=base+gradient*x+variation*wave+temporal*cycle*(.55+.45*x)
    if (!Number.isFinite(value)) throw new TypeError('Invalid field simulation.')
    return [key,Math.max(min,Math.min(max,value))]
  }))
}

export function createVirtualTest(field, locations, makeId, created=new Date().toISOString(), environment={cycle:0,scenario:'stable'}) {
  if (!field?.id || !locations.length || locations.length>virtualField.maxSamples) throw new RangeError('Select one to five samples.')
  if (!Number.isInteger(environment.cycle)||environment.cycle<0||!Object.hasOwn(scenarios,environment.scenario)) throw new RangeError('Invalid virtual environment.')
  const points=locations.map(({x,y},i)=>({
    id:makeId(), label:'ABCDE'[i], x,y, ...virtualReadings({x,y},virtualField,environment),
    source:'virtual', method:'saturated-paste-extract', group:virtualField.id,
  }))
  const aggregate=Object.fromEntries(['ec','moisture','ph','temperature'].map(key=>[key,points.reduce((n,p)=>n+p[key],0)/points.length]))
  return {id:makeId(),fieldId:field.id, created, mode:'demo', source:'virtual', modelVersion:virtualField.version,
    configurationId:virtualField.id, cycle:environment.cycle, scenario:environment.scenario, sampleCount:points.length,
    details:{field:field.name}, points, aggregate}
}

// Distances exist only for a straight virtual transect. The tolerance is in virtual metres.
export function virtualTransect(points, config=virtualField) {
  if (points.length<2 || !points.every(validLocation)) return null
  const coords=points.map(p=>({x:p.x*config.width,y:p.y*config.height}))
  let a,b,length=0
  for (const p of coords) for (const q of coords) {
    const size=Math.hypot(q.x-p.x,q.y-p.y)
    if (size>length){a=p;b=q;length=size}
  }
  if (!length) return null
  if (a.x>b.x || a.x===b.x&&a.y>b.y) [a,b]=[b,a]
  const dx=(b.x-a.x)/length,dy=(b.y-a.y)/length
  const projected=coords.map((p,i)=>({...points[i],distance:Math.max(0,(p.x-a.x)*dx+(p.y-a.y)*dy)}))
  if (coords.some(p=>Math.abs((p.x-a.x)*dy-(p.y-a.y)*dx)>config.lineTolerance) ||
      new Set(projected.map(p=>p.distance.toFixed(6))).size!==points.length) return null
  return projected
}

