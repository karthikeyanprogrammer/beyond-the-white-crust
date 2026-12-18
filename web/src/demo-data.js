import { createMeasurement, withMeasurements } from './measurements.js'

const day = 24 * 60 * 60 * 1000
const starterSeries = {
  'plot-1': [
    [0.89, 31.0, 24.8, 7.1], [0.96, 30.5, 25.1, 7.1], [1.04, 29.8, 25.0, 7.2],
    [1.11, 29.3, 25.7, 7.1], [1.24, 28.4, 26.1, 7.2], [1.33, 27.7, 26.0, 7.2],
    [1.46, 27.1, 26.7, 7.2], [1.54, 26.5, 27.1, 7.3], [1.67, 25.6, 27.0, 7.3],
    [1.79, 24.8, 27.6, 7.3], [1.93, 24.1, 28.0, 7.4], [2.05, 23.4, 28.2, 7.4],
  ],
  'plot-2': [
    [1.16, 26.2, 25.5, 7.1], [1.19, 25.8, 25.8, 7.1], [1.17, 26.5, 25.3, 7.0],
    [1.21, 26.0, 26.1, 7.1], [1.15, 26.9, 25.9, 7.1], [1.12, 27.2, 25.4, 7.0],
    [1.18, 26.8, 25.7, 7.1], [1.22, 26.1, 26.3, 7.2], [1.20, 26.4, 26.0, 7.1],
    [1.16, 27.0, 25.6, 7.2], [1.19, 26.6, 25.9, 7.1], [1.18, 26.5, 25.9, 7.1],
  ],
  'plot-3': [
    [1.52, 28.1, 25.4, 7.2], [1.96, 23.6, 27.1, 7.3], [2.28, 21.4, 28.6, 7.3],
    [1.25, 33.2, 24.2, 7.2], [1.43, 30.5, 25.6, 7.2], [1.83, 25.7, 27.4, 7.3],
    [2.35, 20.8, 29.0, 7.4], [1.18, 34.1, 24.5, 7.2], [1.48, 31.6, 25.7, 7.2],
    [1.87, 26.2, 27.5, 7.3], [2.16, 22.9, 28.2, 7.3], [1.61, 29.5, 25.9, 7.2],
  ],
}

export const starterPlotIds = Object.keys(starterSeries)

const demoTests = [
  { ec: 1.8, moisture: 26, temperature: 28, ph: 7.4 },
  { ec: 2.4, moisture: 21, temperature: 30, ph: 7.6 },
  { ec: 2.1, moisture: 29, temperature: 27, ph: 7.5 },
]

export function demoOrigin(now) {
  const date = new Date(now)
  date.setHours(8, 30, 0, 0)
  date.setDate(date.getDate() - 14)
  return date.toISOString()
}

export function createDemoTest(index, options = {}) {
  const scenario = index % demoTests.length
  return createMeasurement(demoTests[scenario], { ...options, source: 'demo', demoScenario: `sample-${scenario}` })
}

export function completeDemoTest(plot) {
  const previous = plot.measurements.findLast(({ source, demoScenario }) =>
    source === 'demo' && /^sample-[0-2]$/.test(demoScenario))
  const next = previous ? Number(previous.demoScenario.at(-1)) + 1 : 0
  return createDemoTest(next)
}

export function restoreLegacySamples(plot, count) {
  const firstDate = Date.parse(plot.createdAt) + 13 * day
  const records = Array.from({ length: count }, (_, index) => createDemoTest(index, {
    id: `legacy-${plot.id}-${index + 1}`,
    testedAt: new Date(firstDate + Math.floor(index * (day / 2) / count)).toISOString(),
  }))
  return withMeasurements(plot, records)
}

export function isStarterPlot(plot) {
  return Object.hasOwn(starterSeries, plot.id)
}

export function addDemoHistory(plot) {
  if (!isStarterPlot(plot)) return plot
  const origin = Date.parse(plot.createdAt)
  const existing = new Set(plot.measurements.map(({ id }) => id))
  const missing = starterSeries[plot.id].flatMap(([ec, moisture, temperature, ph], index) => {
    const id = `demo-history-${plot.id}-${index + 1}`
    if (existing.has(id)) return []
    return [createMeasurement({ ec, moisture, temperature, ph }, {
      id,
      testedAt: new Date(origin + (index + 1) * day).toISOString(),
      source: 'demo',
      demoScenario: plot.id,
    })]
  })
  return missing.length ? withMeasurements(plot, [...plot.measurements, ...missing]) : plot
}

export function clearDemoHistory(plot) {
  if (!plot.measurements.some(({ source }) => source === 'demo')) return plot
  return withMeasurements(plot, plot.measurements.filter(({ source }) => source !== 'demo'))
}
