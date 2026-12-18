export const sourceLabels = Object.freeze({ demo: 'Demo', manual: 'Manual', sensor: 'Sensor' })

export const metricLabels = [
  { key: 'ec', name: 'Conductivity (EC)', unit: 'dS/m', icon: 'conductivity' },
  { key: 'moisture', name: 'Moisture', unit: '%', icon: 'moisture', changeUnit: 'percentage points' },
  { key: 'temperature', name: 'Temperature', unit: '°C', icon: 'temperature' },
  { key: 'ph', name: 'pH', unit: '', icon: 'acidity' },
]

export function uniqueId() {
  return crypto.randomUUID?.() ?? crypto.getRandomValues(new Uint32Array(4)).join('-')
}

export function isTimestamp(value) {
  if (typeof value !== 'string' || !Number.isFinite(Date.parse(value))) return false
  return new Date(value).toISOString() === value
}

export function isMetricValue(key, value) {
  if (!Number.isFinite(value)) return false
  switch (key) {
    case 'ec': return value >= 0
    case 'moisture': return value >= 0 && value <= 100
    case 'temperature': return value >= -273.15
    case 'ph': return value >= 0 && value <= 14
    default: return false
  }
}

export function isMeasurement(record) {
  return typeof record?.id === 'string' && Boolean(record.id) && isTimestamp(record.testedAt)
    && typeof record.source === 'string' && Object.hasOwn(sourceLabels, record.source)
    && metricLabels.every(({ key }) => isMetricValue(key, record[key]))
}

export function createMeasurement(readings, { source, testedAt = new Date().toISOString(), id = uniqueId(), demoScenario, comparisonGroup,
  ecMethod, ecReferenceTemperatureC, moistureCalibration, dissolvedSolids } = {}) {
  const { ec, moisture, temperature, ph } = readings
  const record = { id, testedAt, ec, moisture, temperature, ph, source }
  if (source === 'demo' && demoScenario) record.demoScenario = demoScenario
  if (typeof comparisonGroup === 'string' && comparisonGroup.trim()) record.comparisonGroup = comparisonGroup.trim()
  if (typeof ecMethod === 'string' && ecMethod.trim()) record.ecMethod = ecMethod.trim()
  if (Number.isFinite(ecReferenceTemperatureC)) record.ecReferenceTemperatureC = ecReferenceTemperatureC
  if (moistureCalibration) record.moistureCalibration = { ...moistureCalibration }
  if (dissolvedSolids) record.dissolvedSolids = { ...dissolvedSolids }
  if (!isMeasurement(record)) throw new TypeError('Invalid soil measurement')
  return record
}

export function withMeasurements(plot, measurements) {
  const records = [...measurements].sort((first, second) => Date.parse(first.testedAt) - Date.parse(second.testedAt))
  return { ...plot, measurements: records, lastTestedAt: records.at(-1)?.testedAt ?? null }
}

export function appendMeasurement(plot, record) {
  if (!isMeasurement(record)) throw new TypeError('Invalid soil measurement')
  if (plot.measurements.some(({ id }) => id === record.id)) return plot
  return withMeasurements(plot, [...plot.measurements, record])
}

export function removeMeasurement(plot, recordId) {
  return withMeasurements(plot, plot.measurements.filter(({ id }) => id !== recordId))
}
