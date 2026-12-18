import assert from 'node:assert/strict'
import test from 'node:test'
import { addDemoHistory } from '../src/demo-data.js'
import { createMeasurement } from '../src/measurements.js'
import { detectAnomalies, linearRegression, measurementChange, movingAverages, pearsonCorrelation, projectTrend, summarize } from '../src/profiling-math.js'
import { analyzePlotHistory, comparePlotHistories } from '../src/soil-analysis.js'

const origin = Date.parse('2026-05-01T10:00:00.000Z')
const atDay = (day) => origin + day * 86_400_000
const points = (values, days = values.map((_, index) => index)) => values.map((value, index) => ({ time: atDay(days[index]), value }))
const closeTo = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-10, `${actual} != ${expected}`)
const record = (day, changes = {}) => ({
  id: `record-${day}`, testedAt: new Date(atDay(day)).toISOString(), source: 'demo', ec: 1 + day / 10,
  moisture: 25, temperature: 26, ph: 7, ...changes,
})
const records = (count, make = (day) => record(day)) => Array.from({ length: count }, (_, index) => make(index))

test('summaries use three finite values and sample standard deviation', () => {
  const stats = summarize([4, NaN, 1, null, 3, 2, Infinity])
  assert.equal(stats.count, 4)
  assert.equal(stats.mean, 2.5)
  assert.equal(stats.median, 2.5)
  assert.equal(stats.min, 1)
  assert.equal(stats.max, 4)
  closeTo(stats.standardDeviation, Math.sqrt(5 / 3))
  assert.equal(summarize([4, 2]).status, 'insufficient-data')
  assert.equal(summarize([4, 4, 4]).standardDeviation, 0)
})

test('moving averages use three successive distinct tests even when dates are uneven', () => {
  const timed = points([2, 4, 8, 10], [0, 1, 4, 10])
  const average = movingAverages([...timed].reverse())
  assert.equal(average.windows.length, 2)
  assert.equal(average.windows[0].time, atDay(4))
  closeTo(average.windows[0].value, 14 / 3)
  closeTo(average.latest.value, 22 / 3)
  assert.equal(movingAverages([timed[0], timed[0], timed[1]]).status, 'insufficient-data')
})

test('change uses actual elapsed time and handles zero baselines', () => {
  const [first, later] = points([2, 3], [0, 2.5])
  const change = measurementChange('ec', first, later)
  assert.equal(change.absoluteChange, 1)
  assert.equal(change.percentageChange, 50)
  assert.equal(change.elapsedDays, 2.5)
  assert.equal(change.ratePerDay, 0.4)
  assert.equal(measurementChange('ec', { ...first, value: 0 }, later).percentageChange, null)
  assert.equal(measurementChange('ec', first, { ...later, time: first.time }).status, 'insufficient-data')
})

test('pH changes use hydrogen ion activity ratios and temperature percentages use Kelvin', () => {
  const ph = measurementChange('ph', ...points([7, 6]))
  assert.equal(ph.absoluteChange, -1)
  assert.equal(ph.hydrogenActivityRatio, 10)
  assert.equal(Object.hasOwn(ph, 'percentageChange'), false)
  closeTo(measurementChange('ph', ...points([6, 7])).hydrogenActivityRatio, 0.1)
  const heat = measurementChange('temperature', ...points([0, 10]))
  assert.equal(heat.absoluteChange, 10)
  assert.equal(heat.percentageBasis, 'kelvin')
  closeTo(heat.percentageChange, 1000 / 273.15)
  assert.equal(measurementChange('temperature', ...points([-273.15, 0])).percentageReason, 'zero-baseline')
})

test('regression uses distinct elapsed days and recovers known linear and imperfect fits', () => {
  const days = [0, 1, 3, 6, 10]
  const fit = linearRegression(points(days.map((day) => 2 + 3 * day), days))
  closeTo(fit.slopePerDay, 3)
  closeTo(fit.intercept, 2)
  closeTo(fit.rSquared, 1)
  assert.equal(fit.originTime, origin)
  assert.equal(fit.direction, 'rising')

  const imperfect = linearRegression(points([1, 2, 1, 4, 5]))
  closeTo(imperfect.slopePerDay, 1)
  closeTo(imperfect.intercept, 0.6)
  closeTo(imperfect.rSquared, 25 / 33)
  assert.equal(linearRegression(points([10, 8, 6, 4, 2])).direction, 'falling')
  assert.equal(linearRegression(points([1, 2, 3, 4, 5], [0, 0, 1, 2, 3])).status, 'insufficient-data')
})

test('projections are conditional on matched recent conditions, fit, horizon, and valid range', () => {
  const fit = linearRegression(points([1, 2, 3, 4, 5]))
  const projection = projectTrend('ec', fit)
  assert.equal(projection.kind, 'projected')
  closeTo(projection.value, 6)
  assert.equal(projection.time, atDay(5))
  const future = projectTrend('ec', fit, { asOfTime: atDay(6) })
  assert.equal(future.time, atDay(7))
  assert.equal(future.extrapolationDays, 3)
  closeTo(future.value, 8)
  assert.equal(projectTrend('ec', fit, { asOfTime: atDay(8) }).reason, 'unsupported-horizon')
  assert.equal(projectTrend('ec', fit, { horizonDays: 5 }).reason, 'unsupported-horizon')
  assert.equal(projectTrend('ec', fit, { latestTime: atDay(5) }).reason, 'latest-conditions-unmatched')
  assert.equal(projectTrend('ph', linearRegression(points([6, 8, 10, 12, 14]))).reason, 'outside-metric-range')
  const constant = linearRegression(points([3, 3, 3, 3, 3]))
  assert.equal(constant.slopePerDay, 0)
  assert.equal(constant.rSquared, null)
  assert.equal(projectTrend('ec', constant).reason, 'weak-or-constant-fit')
  assert.equal(projectTrend('ec', linearRegression(points([2, 1, 2, 1, 2]))).reason, 'weak-or-constant-fit')
})

test('Pearson correlation needs ten complete pairs and variation in both inputs', () => {
  const x = Array.from({ length: 10 }, (_, index) => index + 1)
  closeTo(pearsonCorrelation(x.map((value) => [value, 3 * value + 2])).r, 1)
  closeTo(pearsonCorrelation(x.map((value) => [value, -2 * value])).r, -1)
  closeTo(pearsonCorrelation(x.map((value) => [value, (value - 5.5) ** 2])).r, 0)
  assert.equal(pearsonCorrelation(x.map((value) => [value, 3])).reason, 'constant-series')
  assert.equal(pearsonCorrelation(x.map((value) => [value, value < 10 ? value : null])).status, 'insufficient-data')
})

test('modified Z-score flags a known extreme after ten valid readings', () => {
  const timed = points([1, 2, 3, 4, 5, 6, 7, 8, 9, 20])
  const unusual = detectAnomalies(timed)
  assert.equal(unusual.median, 5.5)
  assert.equal(unusual.medianAbsoluteDeviation, 2.5)
  assert.deepEqual(unusual.flagged.map(({ value }) => value), [20])
  closeTo(unusual.flagged[0].score, 0.6745 * 14.5 / 2.5)
  assert.equal(detectAnomalies(timed.slice(1)).status, 'insufficient-data')
  assert.deepEqual(detectAnomalies(points(Array(10).fill(2))).flagged, [])
  assert.equal(detectAnomalies(points([...Array(9).fill(2), 3])).reason, 'zero-median-deviation')
})

test('profile summarizes raw readings and fits only a screened, distinct subset', () => {
  const history = [
    ...records(10, (day) => record(day, { moisture: 22 + day / 2, temperature: 24 + day / 4, ph: 7 + day / 100 })),
    record(10, { moisture: 74, temperature: 41 }),
    record(11, { ec: 3, moisture: null }),
  ]
  const profile = analyzePlotHistory(history)
  const model = profile.series[0]
  const ec = model.metrics.ec
  assert.equal(profile.latest.kind, 'measured')
  assert.equal(ec.latest.value, 3)
  assert.equal(ec.statistics.count, 12)
  assert.equal(ec.changes.previous.comparable, false)
  closeTo(ec.changes.first.ratePerDay, 2 / 11)
  assert.equal(ec.regression.status, 'insufficient-data')
  assert.equal(ec.comparability.comparableCount, 1)
  const withMissingContext = analyzePlotHistory([...history.slice(0, 10), history.at(-1)]).series[0]
  assert.equal(withMissingContext.metrics.ec.regression.count, 10)
  assert.equal(withMissingContext.metrics.ec.projection.reason, 'latest-conditions-unmatched')
  const relationships = analyzePlotHistory(history.slice(0, 10)).series[0].relationships
  assert.ok(Object.values(relationships).every(({ r }) => Math.abs(r - 1) < 1e-10))
})

test('source and protocol groups stay separate even if timestamps overlap', () => {
  const simulated = records(6)
  const measured = records(6, (day) => record(day, { source: 'sensor', comparisonGroup: 'probe-a / depth-10cm' }))
  const unverified = records(6, (day) => record(day, { source: 'sensor', ec: 9 }))
  const manual = records(3, (day) => record(day, { source: 'manual', ec: 4 }))
  const profile = analyzePlotHistory([...simulated, ...measured, ...unverified, ...manual])
  assert.deepEqual(profile.series.map(({ count }) => count), [6, 6, 6, 3])
  assert.equal(profile.series[1].metrics.ec.regression.status, 'available')
  assert.equal(profile.series[2].metrics.ec.statistics.mean, 9)
  assert.deepEqual(profile.series[2].metrics.ec.timeline.map(({ value }) => value), Array(6).fill(9))
  assert.equal(profile.series[2].metrics.ec.regression.reason, 'protocol-unspecified')
  assert.equal(profile.series[3].relationships.moisture.reason, 'protocol-unspecified')
  assert.equal(profile.excluded.duplicateTimestamps, 0)
  const varied = measured.map((item, index) => ({ ...item, temperature: 24 + index / 2 }))
  assert.equal(analyzePlotHistory(varied).series[0].metrics.ec.regression.count, 1)
  assert.equal(analyzePlotHistory(varied, { contextSpans: { sensor: { temperature: 3 } } }).series[0].metrics.ec.regression.count, 6)
  assert.equal(createMeasurement(measured[0], { source: 'sensor', comparisonGroup: ' probe-a ' }).comparisonGroup, 'probe-a')
})

test('invalid readings, invalid dates, and duplicates do not inflate counts', () => {
  const data = [record(0), record(1, { ec: null, moisture: 105 }), record(2, { id: 'duplicate-time', ec: 8 }),
    record(2, { ec: 3 }), record(3, { id: 'record-0' }), record(4, { testedAt: 'invalid' }),
    record(5, { source: 'unknown' }), record(6, { ec: NaN, moisture: null, ph: 20, temperature: -280 })]
  const profile = analyzePlotHistory(data)
  assert.deepEqual(profile.excluded, { invalidRecords: 3, invalidValues: 6, duplicateIds: 1, duplicateTimestamps: 1 })
  assert.equal(profile.latest.readings.ec, 3)
  assert.equal(profile.series[0].count, 3)
  assert.equal(profile.series[0].metrics.ec.statistics.count, 2)
  assert.equal(profile.series[0].metrics.ec.statistics.status, 'insufficient-data')
  assert.equal(analyzePlotHistory([]).status, 'insufficient-data')
})

test('plot comparison uses an overlapping timeframe, common source, and matched conditions', () => {
  const first = records(5, (day) => record(day, { ec: day + 1 }))
  const second = records(5, (day) => record(day + 2, { ec: day + 4 }))
  const comparison = comparePlotHistories(first, second).comparisons[0].metrics.ec
  assert.equal(comparison.status, 'available')
  assert.equal(comparison.first.mean, 4)
  assert.equal(comparison.second.mean, 5)
  assert.equal(comparison.meanDifference, -1)
  assert.equal(comparison.medianDifference, -1)
  assert.deepEqual(comparison.window, { start: atDay(2), end: atDay(4) })
  assert.equal(comparePlotHistories(first, second.map((entry) => ({ ...entry, source: 'sensor' }))).status, 'insufficient-data')
  assert.equal(comparePlotHistories(first, second.map((entry) => ({ ...entry, moisture: 70 }))).comparisons[0].metrics.ec.reason, 'conditions-differ')
})

test('simulated starter data gives inspectable profiles without modifying saved readings', () => {
  const plot = addDemoHistory({ id: 'plot-2', createdAt: new Date(origin).toISOString(), measurements: [] })
  const saved = structuredClone(plot.measurements)
  const result = analyzePlotHistory(plot.measurements)
  assert.equal(result.series[0].metrics.ec.statistics.count, 12)
  assert.equal(result.series[0].metrics.ec.comparability.comparableCount, 12)
  assert.equal(result.series[0].metrics.ec.regression.status, 'available')
  assert.deepEqual(plot.measurements, saved)
})
