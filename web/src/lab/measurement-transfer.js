import { storage } from './experiment.js'
import { readFields, writeFields } from './spatial-model.js'

const format = 'beyond-the-white-crust.measurements'
const identified = r => typeof r?.id === 'string' && r.id.trim().length > 0
const coordinate = p => Number.isFinite(p?.x) && Number.isFinite(p?.y)
const tds = r => r?.quantity === 'tds' && r.unit === 'ppm' && Number.isFinite(r.tds) && r.tds >= 0
const fieldValid = f => identified(f) && f.quantity === 'tds' && f.unit === 'ppm' &&
  Number.isFinite(f.width) && f.width > 0 && Number.isFinite(f.height) && f.height > 0 &&
  typeof f.demo === 'boolean' && ['idw','nearest','mean','gaussian','triangular'].includes(f.method) &&
  Array.isArray(f.points) && f.points.every(p => identified(p) && coordinate(p) &&
    p.quantity === 'tds' && p.unit === 'ppm' && (p.tds === null || tds(p)) &&
    p.x >= 0 && p.x <= f.width && p.y >= 0 && p.y <= f.height) &&
  (f.boundary == null || (Array.isArray(f.boundary) && f.boundary.length >= 3 && f.boundary.every(coordinate)))

export function exportMeasurements() {
  return { format, version: 1, exportedAt: new Date().toISOString(), samples: storage.read().samples, fields: readFields() }
}

export function mergeMeasurements(input, current) {
  if (input?.format !== format || input.version !== 1 || !Array.isArray(input.samples) || !Array.isArray(input.fields) ||
    !input.samples.every(s => identified(s) && tds(s) && typeof s.name === 'string') || !input.fields.every(fieldValid)) {
    throw new Error('Choose a valid Beyond the White Crust measurement export.')
  }
  const merge = (old, incoming) => {
    const records = new Map(old.map(r => [r.id, r]))
    for (const r of incoming) if (!records.has(r.id)) records.set(r.id, r)
    return [...records.values()]
  }
  return { samples: merge(current.samples, input.samples), fields: merge(current.fields, input.fields) }
}

export function importMeasurements(input) {
  const db = storage.read()
  const fields = readFields()
  const merged = mergeMeasurements(input, {samples: db.samples, fields})
  const samplesAdded = merged.samples.length - db.samples.length
  const fieldsAdded = merged.fields.length - fields.length
  if (fieldsAdded) writeFields(merged.fields)
  try {
    if (samplesAdded) storage.write({...db, samples:merged.samples, nextSample:Math.max(db.nextSample ?? 1, merged.samples.length+1)})
  } catch (error) {
    if (fieldsAdded) writeFields(fields)
    throw error
  }
  return {samplesAdded, fieldsAdded}
}

export function installMeasurementTransfer(panel) {
  const file = panel.querySelector('[data-import-measurements]')
  const status = panel.querySelector('[data-transfer-status]')
  panel.querySelector('[data-export-measurements]').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(exportMeasurements(),null,2)],{type:'application/json'})
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'beyond-white-crust-measurements.json'
    link.click()
    setTimeout(() => URL.revokeObjectURL(url),1000)
    status.textContent = 'Measurement export downloaded.'
  })
  file.addEventListener('change', async () => {
    const selected = file.files[0]
    if (!selected) return
    try {
      const {samplesAdded, fieldsAdded} = importMeasurements(JSON.parse(await selected.text()))
      status.textContent = `Added ${samplesAdded} samples and ${fieldsAdded} surveys. Existing records were kept. Reload to refresh open workspaces.`
    } catch (error) { status.textContent = error.message }
    finally { file.value = '' }
  })
}
