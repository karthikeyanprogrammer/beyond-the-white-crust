import { addDemoHistory, demoOrigin, restoreLegacySamples, starterPlotIds } from './demo-data.js'
import { isMeasurement, isTimestamp, uniqueId, withMeasurements } from './measurements.js'

export const storageKey = 'beyond-the-white-crust.plots.v3'
const previousKeys = ['beyond-the-white-crust.plots.v2', 'beyond-the-white-crust.plots.v1']

export function createPlot(name, { id = uniqueId(), createdAt = new Date().toISOString() } = {}) {
  return { id, name, createdAt, lastTestedAt: null, measurements: [] }
}

function defaultPlots(createdAt) {
  return starterPlotIds.map((id, index) => createPlot(`Plot ${index + 1}`, { id, createdAt }))
}

function parsePlots(raw) {
  const plots = JSON.parse(raw)
  const valid = Array.isArray(plots) && plots.every((plot) =>
    typeof plot?.id === 'string' && plot.id && typeof plot.name === 'string' && plot.name.trim()
  ) && new Set(plots.map(({ id }) => id)).size === plots.length
  if (!valid) throw new TypeError('Invalid plot profiles')
  return plots
}

function readCurrent(raw) {
  return parsePlots(raw).map((plot) => {
    if (!isTimestamp(plot.createdAt) || !Array.isArray(plot.measurements)) throw new TypeError('Invalid plot history')
    const records = new Map()
    for (const record of plot.measurements) {
      if (isMeasurement(record) && !records.has(record.id)) records.set(record.id, record)
    }
    return withMeasurements(plot, [...records.values()])
  })
}

function migratePlots(raw, createdAt) {
  return parsePlots(raw).map(({ id, name, sampleTests }) => {
    const plot = createPlot(name, { id, createdAt })
    if (Number.isSafeInteger(sampleTests) && sampleTests > 0) return restoreLegacySamples(plot, sampleTests)
    return plot
  })
}

export function loadPlots() {
  const origin = demoOrigin(new Date())
  try {
    const current = localStorage.getItem(storageKey)
    if (current !== null) return { plots: readCurrent(current), available: true }

    let plots = defaultPlots(origin)
    for (const key of previousKeys) {
      const previous = localStorage.getItem(key)
      if (previous === null) continue
      plots = migratePlots(previous, origin)
      break
    }
    plots = plots.map(addDemoHistory)
    try {
      localStorage.setItem(storageKey, JSON.stringify(plots))
      return { plots, available: true }
    } catch {
      return { plots, available: false }
    }
  } catch {
    return { plots: defaultPlots(origin).map(addDemoHistory), available: false }
  }
}

export function updateSavedPlots(fallback, update) {
  try {
    const raw = localStorage.getItem(storageKey)
    const previous = raw === null ? fallback : readCurrent(raw)
    const plots = update(previous)
    localStorage.setItem(storageKey, JSON.stringify(plots))
    return plots
  } catch {
    return null
  }
}

export function suggestPlotName(plots) {
  const names = new Set(plots.map(({ name }) => name.trim().toLowerCase()))
  let number = 1
  while (names.has(`plot ${number}`)) number++
  return `Plot ${number}`
}
