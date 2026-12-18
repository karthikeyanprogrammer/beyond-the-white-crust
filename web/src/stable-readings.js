import { isMetricValue } from './measurements.js'
import { readingKeys } from './sensor-protocol.js'
import { stabilitySettings } from './acquisition-config.js'

export function createStableWindow(settings = stabilitySettings) {
  const window = []
  let previous
  return {
    reset() { window.length = 0 },
    add(reading, receivedAt) {
      if (!Number.isFinite(receivedAt) || !Number.isSafeInteger(reading?.seq) || reading.seq < 1
        || !readingKeys.every((key) => isMetricValue(key, reading.readings?.[key]))) {
        window.length = 0
        return { count: 0, stable: false }
      }
      if (previous && reading.seq <= previous.seq) return null
      const key = JSON.stringify(reading.provenance)
      if (previous && (reading.seq !== previous.seq + 1 || key !== previous.key
        || receivedAt - previous.time > settings.maximumGapMs || receivedAt < previous.time)) window.length = 0
      previous = { seq: reading.seq, key, time: receivedAt }
      window.push({ values: reading.readings, time: receivedAt })
      if (window.length > settings.samples) window.shift()
      if (window.length < settings.samples) return { count: window.length, stable: false }
      const spanMs = receivedAt - window[0].time
      if (spanMs < settings.minimumSpanMs) return { count: window.length, stable: false }

      const spread = Object.fromEntries(readingKeys.map((metric) => {
        const values = window.map(({ values }) => values[metric])
        return [metric, Math.max(...values) - Math.min(...values)]
      }))
      if (readingKeys.some((metric) => spread[metric] > settings.maximumSpread[metric] + 1e-9)) return { count: window.length, stable: false }
      const readings = Object.fromEntries(readingKeys.map((metric) => [
        metric, window.reduce((average, { values }, index) => average + (values[metric] - average) / (index + 1), 0),
      ]))
      return { count: window.length, stable: true, readings, spanMs, spread, samples: window.map(({ values }) => Object.fromEntries(readingKeys.map((key) => [key, values[key]]))), provenance: reading.provenance }
    },
  }
}
