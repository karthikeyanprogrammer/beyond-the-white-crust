export const metrics = ['ec', 'moisture', 'temperature']
export const comparisonLimits = { moisture: 5, temperature: 3 }
export const readingIsValid = (r) => r && metrics.every((key) => Number.isFinite(r[key]))
  && r.ec >= 0 && r.moisture >= 0 && r.moisture <= 100 && r.temperature >= -273.15

export function pointFromCapture({ distance, label, notes, result, id, depth }) {
  if (!Number.isFinite(distance) || distance < 0 || !readingIsValid(result?.readings)
    || !Number.isFinite(depth) || depth <= 0 || !Number.isInteger(result.count) || result.count < 1
    || typeof result.provenance?.simulated !== 'boolean') throw new TypeError('Invalid point or readings.')
  return { id, distance, depth, label, notes, ...Object.fromEntries(metrics.map((key) => [key, result.readings[key]])),
     ...(Number.isFinite(result.readings.ph) ? { ph: result.readings.ph } : {}),
    count: result.count, spread: result.spread?.ec, samples: result.samples?.map((r) => r.ec),
    source: result.provenance.simulated ? 'demo' : 'live',
    method: result.provenance.ecMethod ?? '', group: result.provenance.comparisonGroup ?? '' }
}

export function fieldFinding(points) {
  if (points.length < 2) return { kind: 'single' }
  if (new Set(points.map((p) => [p.source,p.method,p.group,p.depth].join('|'))).size !== 1) return { kind: 'conditions' }
  const span = (key) => Math.max(...points.map((p) => p[key])) - Math.min(...points.map((p) => p[key]))
  if (span('moisture') > comparisonLimits.moisture || span('temperature') > comparisonLimits.temperature) return { kind: 'conditions' }
  const ordered = [...points].sort((a,b) => b.ec - a.ec)
  const [lead, second] = ordered
  const gap = lead.ec - second.ec
  if (gap <= Math.max(0.01, lead.spread ?? 0, second.spread ?? 0) + 1e-9) return { kind: 'close' }
  return { kind: 'lead', point: lead, gap }
}

export const demoReading = (distance) => {
  const index = Math.round(distance / 10) % 3
  return { ph: [6.6, 7, 7.4][index], ec: [0.8, 1.18, 1.7][index], moisture: [26,27,28][index], temperature: [25,25.5,26][index] }
}

export function saltCycles(n) {
  return Array.from({length: n + 1}, (_, i) => ({ cycle: i, poor: i * 2, better: i }))
}
export const sameSurveyField = (a, b) => !!a && !!b &&
  ['field','landmark','direction','depth'].every((key) =>
    String(a[key] ?? '').trim().toLowerCase() === String(b[key] ?? '').trim().toLowerCase())

export function surveyStats(points, metric) {
  const values = points.map((p) => p[metric]).filter(Number.isFinite).sort((a,b)=>a-b)
  const n = values.length
  if (!n) return null
  const min = values[0], max = values.at(-1)
  const mean = values.reduce((a,b)=>a+b,0) / n
  const h = Math.floor(n/2)
  const median = n%2 ? values[h] : (values[h-1]+values[h])/2
  return {n, min, max, mean, median, range:max-min,
    sd:n>1?Math.sqrt(values.reduce((a,b)=>a+(b-mean)**2,0)/(n-1)):null}
}

export const comparablePoints = (a,b) =>
  a.source === b.source && a.depth === b.depth && a.method === b.method && a.group === b.group
  && Math.abs(a.moisture-b.moisture) <= comparisonLimits.moisture
  && Math.abs(a.temperature-b.temperature) <= comparisonLimits.temperature

export function surveyGradients(points) {
  const sorted = [...points].sort((a,b)=>a.distance-b.distance)
  return sorted.flatMap((end,i)=>{
    const start=sorted[i-1]
    if (!start || start.distance>=end.distance || !comparablePoints(start,end)) return []
    return [{start,end,slope:(end.ec-start.ec)/(end.distance-start.distance)}]
  })
}

export function previousSurveyChange(current, surveys) {
  const previous = surveys.filter((s)=>s.id!==current.id && s.fieldId===current.fieldId && s.mode===current.mode && s.created<current.created
      && s.points.length && sameSurveyField(current.details,s.details))
    .sort((a,b)=>b.created.localeCompare(a.created))[0]
  if (!previous) return null
  const matched = current.points.flatMap((p)=>{
    const old=previous.points.find((q)=>p.distance===q.distance && comparablePoints(p,q))
    return old ? [{point:p,delta:p.ec-old.ec}] : []
  })
  return {previous, matched, meanDelta:matched.length?matched.reduce((a,b)=>a+b.delta,0)/matched.length:null}
}

export function withFieldProfiles(raw, makeId) {
  const fields = Array.isArray(raw?.fields) ? [...raw.fields] : []
  const surveys = Array.isArray(raw?.surveys) ? raw.surveys : []
  const valid = new Set(fields.map((f)=>f.id))
  const migrated = new Map(fields.filter((f)=>f.legacyKey).map((f)=>[f.legacyKey,f]))
  const cleanSurveys = surveys.map((survey)=>{
    if (valid.has(survey.fieldId)) return survey
    const d=survey.details ?? {}
    // Match the old profile by its known scope, not just by a possibly shared name.
    const key=JSON.stringify([survey.mode,...['field','landmark','direction'].map((k)=>String(d[k]??'').trim().toLowerCase())])
    let field=migrated.get(key)
    if (!field) {
      field={id:makeId(),name:d.field||'Imported field',farmer:'',location:'',demo:survey.mode==='demo',legacyKey:key}
      fields.push(field); migrated.set(key,field); valid.add(field.id)
    }
    return {...survey,fieldId:field.id}
  })
  const selected = fields.find((f)=>f.id===raw?.selectedFieldId)
    ?? fields.find((f)=>f.id===cleanSurveys.find((s)=>s.id===raw?.activeId)?.fieldId)
    ?? fields.find((f)=>!f.demo) ?? fields[0]
  return {fields,surveys:cleanSurveys,selectedFieldId:selected?.id,activeId:raw?.activeId}
}
export const surveysForField = (state, id) => id ? state.surveys.filter((s)=>s.fieldId===id) : []
