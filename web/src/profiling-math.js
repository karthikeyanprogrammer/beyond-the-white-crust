import { isMetricValue } from './measurements.js'

export const dayMilliseconds = 86_400_000
export const minimums = Object.freeze({ statistics: 3, regression: 5, paired: 10 })
export const insufficient = (count, required, reason = 'too-few-readings') => ({ status: 'insufficient-data', reason, count, required })
const unavailable = (count, reason) => ({ status: 'unavailable', reason, count })

function mean(values) {
  return values.reduce((average, value, index) => average + (value - average) / (index + 1), 0)
}

function median(sorted) {
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[middle] : sorted[middle - 1] / 2 + sorted[middle] / 2
}

export function summarize(values) {
  const sorted = values.filter(Number.isFinite).sort((first, second) => first - second)
  const count = sorted.length
  if (count < minimums.statistics) return insufficient(count, minimums.statistics)
  const average = mean(sorted)
  const standardDeviation = Math.sqrt(sorted.reduce((sum, value) => sum + (value - average) ** 2, 0) / (count - 1))
  if (!Number.isFinite(average) || !Number.isFinite(standardDeviation)) return unavailable(count, 'numeric-range')
  return { status: 'available', count, mean: average, median: median(sorted), min: sorted[0], max: sorted.at(-1), standardDeviation }
}

function orderedPoints(points) {
  const distinct = new Map()
  for (const point of points) {
    if (Number.isFinite(point?.time) && Number.isFinite(point.value)) distinct.set(point.time, point)
  }
  return [...distinct.values()].sort((first, second) => first.time - second.time)
}

export function movingAverages(points) {
  const ordered = orderedPoints(points)
  if (ordered.length < minimums.statistics) return insufficient(ordered.length, minimums.statistics)
  const windows = ordered.slice(2).map((point, index) => ({ time: point.time, value: mean(ordered.slice(index, index + 3).map(({ value }) => value)) }))
  if (windows.some(({ value }) => !Number.isFinite(value))) return unavailable(ordered.length, 'numeric-range')
  return { status: 'available', count: ordered.length, windowSize: 3, latest: windows.at(-1), windows }
}

export function measurementChange(metric, from, to) {
  if (!from || !to || !Number.isFinite(from.time) || !Number.isFinite(to.time) || to.time <= from.time
    || !isMetricValue(metric, from.value) || !isMetricValue(metric, to.value)) return insufficient(from || to ? 1 : 0, 2)
  const elapsedDays = (to.time - from.time) / dayMilliseconds
  const absoluteChange = to.value - from.value
  const ratePerDay = absoluteChange / elapsedDays
  if (!Number.isFinite(absoluteChange) || !Number.isFinite(ratePerDay)) return unavailable(2, 'numeric-range')
  const result = { status: 'available', fromTime: from.time, toTime: to.time, elapsedDays, absoluteChange, ratePerDay }
  if (metric === 'ph') return { ...result, hydrogenActivityRatio: 10 ** (-absoluteChange) }

  // Relative temperature change uses absolute temperature because Celsius has an arbitrary zero.
  const baseline = metric === 'temperature' ? from.value + 273.15 : from.value
  const percentage = baseline === 0 ? null : (absoluteChange / baseline) * 100
  return {
    ...result,
    percentageChange: Number.isFinite(percentage) ? percentage : null,
    percentageBasis: metric === 'temperature' ? 'kelvin' : 'initial-reading',
    percentageReason: baseline === 0 ? 'zero-baseline' : Number.isFinite(percentage) ? null : 'numeric-range',
  }
}

function centeredMoments(pairs) {
  const averageX = mean(pairs.map(([x]) => x))
  const averageY = mean(pairs.map(([, y]) => y))
  let xx = 0
  let yy = 0
  let xy = 0
  for (const [x, y] of pairs) {
    const dx = x - averageX
    const dy = y - averageY
    xx += dx * dx
    yy += dy * dy
    xy += dx * dy
  }
  return { averageX, averageY, xx, yy, xy }
}

const clampCorrelation = (value) => Math.max(-1, Math.min(1, value))

export function linearRegression(points) {
  const ordered = orderedPoints(points)
  const count = ordered.length
  if (count < minimums.regression) return insufficient(count, minimums.regression, 'too-few-distinct-times')
  const originTime = ordered[0].time
  const lastTime = ordered.at(-1).time
  const spanDays = (lastTime - originTime) / dayMilliseconds
  const { averageX, averageY, xx, yy, xy } = centeredMoments(ordered.map(({ time, value }) => [(time - originTime) / dayMilliseconds, value]))
  const slopePerDay = xy / xx
  const intercept = averageY - slopePerDay * averageX
  if (![xx, yy, xy, slopePerDay, intercept].every(Number.isFinite)) return unavailable(count, 'numeric-range')
  const rSquared = yy === 0 ? null : clampCorrelation(xy / Math.sqrt(xx) / Math.sqrt(yy)) ** 2
  return { status: 'available', count, originTime, lastTime, spanDays, slopePerDay, intercept, rSquared,
    direction: slopePerDay > 0 ? 'rising' : slopePerDay < 0 ? 'falling' : 'flat', strength: rSquared }
}

export function pearsonCorrelation(pairs) {
  const valid = pairs.filter((pair) => Array.isArray(pair) && Number.isFinite(pair[0]) && Number.isFinite(pair[1]))
  const count = valid.length
  if (count < minimums.paired) return insufficient(count, minimums.paired, 'too-few-paired-readings')
  const { xx, yy, xy } = centeredMoments(valid)
  if (xx === 0 || yy === 0) return unavailable(count, 'constant-series')
  if (![xx, yy, xy].every(Number.isFinite)) return unavailable(count, 'numeric-range')
  return { status: 'available', count, r: clampCorrelation(xy / Math.sqrt(xx) / Math.sqrt(yy)) }
}

export function detectAnomalies(points) {
  const ordered = orderedPoints(points)
  const count = ordered.length
  if (count < minimums.paired) return insufficient(count, minimums.paired, 'too-few-paired-readings')
  const values = ordered.map(({ value }) => value).sort((first, second) => first - second)
  const center = median(values)
  const mad = median(values.map((value) => Math.abs(value - center)).sort((first, second) => first - second))
  const threshold = 3.5
  if (!Number.isFinite(mad)) return unavailable(count, 'numeric-range')
  if (mad === 0 && values[0] !== values.at(-1)) return unavailable(count, 'zero-median-deviation')

  // Modified Z-score flags potential outliers for review, without dropping any measurements.
  const flagged = mad === 0 ? [] : ordered.flatMap((point) => {
    const score = 0.6745 * (point.value - center) / mad
    return Math.abs(score) > threshold ? [{ ...point, score }] : []
  })
  return { status: 'available', count, median: center, medianAbsoluteDeviation: mad, threshold, flagged }
}

export function projectTrend(metric, fit, { horizonDays = 1, minimumRSquared = 0.6, latestTime = fit.lastTime, asOfTime = latestTime } = {}) {
  if (fit.status !== 'available') return unavailable(fit.count, fit.reason ?? 'no-fit')
  if (fit.lastTime !== latestTime) return unavailable(fit.count, 'latest-conditions-unmatched')
  if (!Number.isFinite(horizonDays) || horizonDays <= 0 || !Number.isFinite(asOfTime)) return unavailable(fit.count, 'unsupported-horizon')
  const time = Math.max(asOfTime, latestTime) + horizonDays * dayMilliseconds
  const extrapolationDays = (time - fit.lastTime) / dayMilliseconds
  if (!Number.isFinite(new Date(time).getTime()) || extrapolationDays > fit.spanDays) return unavailable(fit.count, 'unsupported-horizon')
  if (!Number.isFinite(minimumRSquared) || minimumRSquared < 0 || minimumRSquared > 1) return unavailable(fit.count, 'invalid-fit-threshold')
  if (fit.rSquared === null || fit.rSquared < minimumRSquared) return unavailable(fit.count, 'weak-or-constant-fit')
  const value = fit.intercept + fit.slopePerDay * (fit.spanDays + extrapolationDays)
  if (!isMetricValue(metric, value)) return unavailable(fit.count, 'outside-metric-range')
  return { status: 'available', kind: 'projected', count: fit.count, time, horizonDays, extrapolationDays, value }
}
