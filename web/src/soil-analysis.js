import { isMetricValue, isTimestamp, metricLabels, sourceLabels } from './measurements.js'
import { ecAssay } from './soil-science-config.js'
import { detectAnomalies, insufficient, linearRegression, measurementChange, minimums, movingAverages, pearsonCorrelation, projectTrend, summarize } from './profiling-math.js'

const metrics = metricLabels.map(({ key }) => key)
const contextKeys = ['moisture', 'temperature']
const controlsFor = (...keys) => contextKeys.filter((key) => !keys.includes(key))
const unavailable = (count, reason) => ({ status: 'unavailable', count, reason })
const protocolFor = (record) => typeof record.comparisonGroup === 'string' ? record.comparisonGroup.trim() || null : null
export const measurementSeriesKey = (record) => JSON.stringify([record.source, protocolFor(record), ecAssay(record)])

function prepare(history) {
  const excluded = { invalidRecords: 0, invalidValues: 0, duplicateIds: 0, duplicateTimestamps: 0 }
  const groups = new Map()
  const identities = new Set()
  let latest = null
  for (const raw of history) {
    if (!raw || typeof raw.source !== 'string' || !Object.hasOwn(sourceLabels, raw.source) || !isTimestamp(raw.testedAt)) {
      excluded.invalidRecords++
      continue
    }
    const readings = Object.fromEntries(metrics.filter((key) => isMetricValue(key, raw[key])).map((key) => [key, raw[key]]))
    const validCount = Object.keys(readings).length
    excluded.invalidValues += metrics.length - validCount
    if (validCount === 0) {
      excluded.invalidRecords++
      continue
    }

    const comparisonGroup = protocolFor(raw)
    const key = measurementSeriesKey(raw)
    const id = typeof raw.id === 'string' && raw.id ? raw.id : null
    const identity = JSON.stringify([key, id])
    if (id && identities.has(identity)) {
      excluded.duplicateIds++
      continue
    }
    if (id) identities.add(identity)
    if (!groups.has(key)) groups.set(key, { key, source: raw.source, comparisonGroup, assay: ecAssay(raw), times: new Map() })
    const series = groups.get(key)
    const time = Date.parse(raw.testedAt)
    const record = { kind: 'measured', id, testedAt: raw.testedAt, time, source: raw.source, comparisonGroup, seriesKey: key, readings }
    // Use the last accepted record at a timestamp. Never combine values from duplicate rows.
    if (series.times.has(time)) excluded.duplicateTimestamps++
    series.times.set(time, record)
    if (!latest || time >= latest.time) latest = record
  }
  const series = [...groups.values()].map(({ times, ...group }) => ({
    ...group, records: [...times.values()].sort((first, second) => first.time - second.time),
  }))
  return { series, latest, excluded }
}

function contextPolicy(source, options) {
  const configured = options.contextSpans?.[source] ?? {}
  // Starter series use illustrative screening spans. Real records default to matching conditions.
  const defaults = source === 'demo' ? { moisture: 5, temperature: 3 } : { moisture: 0, temperature: 0 }
  return Object.fromEntries(contextKeys.map((key) => [key, Number.isFinite(configured[key]) && configured[key] >= 0 ? configured[key] : defaults[key]]))
}

const hasProtocol = ({ source, comparisonGroup }) => source === 'demo' || Boolean(comparisonGroup)
const hasControls = (record, controls) => controls.every((key) => Object.hasOwn(record.readings, key))

function selectComparable(records, controls, spans, anchors) {
  if (anchors.length === 0) return { selected: [], reason: 'no-anchor' }
  if (!anchors.every((record) => hasControls(record, controls))) return { selected: [], reason: 'missing-conditions' }
  const limits = Object.fromEntries(controls.map((key) => {
    const values = anchors.map(({ readings }) => readings[key])
    return [key, [Math.min(...values), Math.max(...values)]]
  }))
  if (controls.some((key) => limits[key][1] - limits[key][0] > spans[key])) return { selected: [], reason: 'conditions-differ' }

  const selected = []
  for (let index = records.length - 1; index >= 0; index--) {
    const record = records[index]
    if (!hasControls(record, controls)) continue
    if (controls.some((key) => Math.max(limits[key][1], record.readings[key]) - Math.min(limits[key][0], record.readings[key]) > spans[key])) continue
    for (const key of controls) {
      limits[key][0] = Math.min(limits[key][0], record.readings[key])
      limits[key][1] = Math.max(limits[key][1], record.readings[key])
    }
    selected.push(record)
  }
  return { selected: selected.reverse(), ranges: limits }
}

function cohortFor(records, controls, spans, protocolKnown, anchors) {
  const latestWithContext = records.findLast((record) => hasControls(record, controls))
  const references = anchors ?? (latestWithContext ? [latestWithContext] : [])
  const result = protocolKnown
    ? selectComparable(records, controls, spans, references)
    : { selected: [], reason: 'protocol-unspecified' }
  const reason = result.reason === 'no-anchor' && records.length ? 'missing-conditions' : result.reason
  return {
    ...result, reason,
    comparability: {
      controls, spans, protocolKnown, eligibleCount: records.length, comparableCount: result.selected.length,
      ranges: result.ranges ?? null, reason: reason ?? null,
    },
  }
}

function pointFor(record, key) {
  if (!record) return null
  const { id, time, testedAt, readings } = record
  return { id, time, testedAt, value: readings[key] }
}

function changeFor(key, from, latest, controls, spans, protocolKnown) {
  const change = measurementChange(key, pointFor(from, key), pointFor(latest, key))
  if (change.status !== 'available') return change
  const context = cohortFor([from, latest], controls, spans, protocolKnown, [from, latest]).comparability
  return { ...change, comparability: context, comparable: context.comparableCount === 2 }
}

function analyzeMetric(series, key, options, spans, protocolKnown) {
  const records = series.records.filter(({ readings }) => Object.hasOwn(readings, key))
  const latest = records.at(-1)
  const points = records.map((record) => pointFor(record, key))
  const controls = controlsFor(key)
  const { selected, comparability, reason } = cohortFor(records, controls, spans, protocolKnown)
  const comparablePoints = selected.map((record) => pointFor(record, key))
  const regression = reason ? insufficient(0, minimums.regression, reason) : linearRegression(comparablePoints)
  const anomalies = reason ? insufficient(0, minimums.paired, reason) : detectAnomalies(comparablePoints)
  return {
    latest: latest ? { kind: 'measured', ...points.at(-1), source: series.source } : null,
    timeline: points,
    statistics: summarize(points.map(({ value }) => value)),
    changes: {
      previous: changeFor(key, records.at(-2), latest, controls, spans, protocolKnown),
      first: changeFor(key, records.length > 1 ? records[0] : null, latest, controls, spans, protocolKnown),
    },
    movingAverage: movingAverages(points),
    regression,
    projection: projectTrend(key, regression, {
      latestTime: latest?.time,
      asOfTime: options.asOfTime,
      horizonDays: options.horizonDays,
      minimumRSquared: Number.isFinite(options.minimumRSquared) && options.minimumRSquared >= 0 && options.minimumRSquared <= 1
        ? options.minimumRSquared : undefined,
    }),
    anomalies,
    comparability,
  }
}

function analyzeSeries(series, options) {
  const { records, ...identity } = series
  const spans = contextPolicy(series.source, options)
  const protocolKnown = hasProtocol(series)
  const relationships = Object.fromEntries(['moisture', 'temperature', 'ph'].map((key) => {
    const paired = records.filter(({ readings }) => Object.hasOwn(readings, 'ec') && Object.hasOwn(readings, key))
    const { selected, comparability, reason } = cohortFor(paired, controlsFor('ec', key), spans, protocolKnown)
    const result = reason
      ? insufficient(0, minimums.paired, reason)
      : pearsonCorrelation(selected.map(({ readings }) => [readings.ec, readings[key]]))
    return [key, { ...result, comparability }]
  }))
  return {
    ...identity, status: 'available', protocolKnown, count: records.length, latest: records.at(-1),
    metrics: Object.fromEntries(metrics.map((key) => [key, analyzeMetric(series, key, options, spans, protocolKnown)])),
    relationships,
  }
}

// Histories use the UTC timestamp format stored by the app. A comparison group
// identifies a consistent method, calibration, and sampling depth for real readings.
// The optional context spans screen readings in percentage points and °C.
export function analyzePlotHistory(history, options = {}) {
  const { series, latest, excluded } = prepare(history)
  return {
    status: series.length ? 'available' : 'insufficient-data',
    latest,
    activeSeriesKey: latest?.seriesKey ?? null,
    series: series.map((group) => analyzeSeries(group, options)),
    sufficiency: minimums,
    excluded,
  }
}

function compareMetric(first, second, key, spans) {
  const readingsFor = (series) => series.records.filter(({ readings }) => Object.hasOwn(readings, key))
  const a = readingsFor(first)
  const b = readingsFor(second)
  if (a.length === 0 || b.length === 0) return insufficient(0, minimums.statistics, 'no-shared-timespan')
  const start = Math.max(a[0].time, b[0].time)
  const end = Math.min(a.at(-1).time, b.at(-1).time)
  if (start > end) return insufficient(0, minimums.statistics, 'no-shared-timespan')

  const inWindow = (record) => start <= record.time && record.time <= end
  const aWindow = a.filter(inWindow)
  const bWindow = b.filter(inWindow)
  if (aWindow.length === 0 || bWindow.length === 0) return insufficient(0, minimums.statistics, 'no-shared-timespan')
  const combined = [...aWindow, ...bWindow].sort((left, right) => left.time - right.time)
  const controls = controlsFor(key)
  const anchors = [aWindow, bWindow].map((records) => records.findLast((record) => hasControls(record, controls)))
  if (anchors.some((record) => !record)) return insufficient(0, minimums.statistics, 'missing-conditions')
  const { selected, comparability, reason } = cohortFor(combined, controls, spans, hasProtocol(first), anchors)
  const pool = new Set(selected)
  const sum = (records) => summarize(records.filter((record) => pool.has(record)).map(({ readings }) => readings[key]))
  const firstStatistics = sum(aWindow)
  const secondStatistics = sum(bWindow)
  const count = Math.min(firstStatistics.count, secondStatistics.count)
  if (firstStatistics.status !== 'available' || secondStatistics.status !== 'available') {
    return { ...insufficient(count, minimums.statistics, reason ?? 'too-few-comparable-per-plot'), first: firstStatistics, second: secondStatistics, comparability }
  }
  const meanDifference = firstStatistics.mean - secondStatistics.mean
  const medianDifference = firstStatistics.median - secondStatistics.median
  if (!Number.isFinite(meanDifference) || !Number.isFinite(medianDifference)) return unavailable(count, 'numeric-range')
  return { status: 'available', first: firstStatistics, second: secondStatistics, meanDifference, medianDifference, window: { start, end }, comparability }
}

export function comparePlotHistories(firstHistory, secondHistory, options = {}) {
  const first = prepare(firstHistory).series
  const second = new Map(prepare(secondHistory).series.map((series) => [series.key, series]))
  const comparisons = first.flatMap((series) => {
    const other = second.get(series.key)
    if (!other) return []
    const { key, source, comparisonGroup } = series
    const spans = contextPolicy(source, options)
    return [{ key, source, comparisonGroup, metrics: Object.fromEntries(metrics.map((metric) => [metric, compareMetric(series, other, metric, spans)])) }]
  })
  const sufficient = comparisons.some(({ metrics: results }) => Object.values(results).some(({ status }) => status === 'available'))
  return { status: sufficient ? 'available' : 'insufficient-data', comparisons }
}
