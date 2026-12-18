import { isMetricValue } from './measurements.js'
import { demoSoil, ecAssay, getCrop, minimumReportedChange, osmoticCoefficient, priorities, references } from './soil-science-config.js'

const digits = new Intl.NumberFormat(undefined, { maximumFractionDigits: 3 })
const n = (value) => digits.format(value)
const unavailable = (reason) => ({ status: 'unavailable', reason })
const estimate = (value, unit) => ({ status: 'available', value, unit })
const clamp = (value, min, max) => Math.max(min, Math.min(max, value))

export function estimateOsmoticPotential(ec) {
  return isMetricValue('ec', ec) ? ec === 0 ? 0 : -osmoticCoefficient * ec : null
}

export function estimateRelativeYield(ec, crop) {
  if (!isMetricValue('ec', ec) || !isMetricValue('ec', crop?.threshold) || !Number.isFinite(crop?.slope) || crop.slope <= 0) return null
  return clamp(100 - crop.slope * Math.max(0, ec - crop.threshold), 0, 100)
}

export function estimateExcessConcentration(ec, target, calibration) {
  const { factor, minEc, maxEc } = calibration ?? {}
  if (!isMetricValue('ec', ec) || !isMetricValue('ec', target) || !Number.isFinite(factor) || factor <= 0
    || !isMetricValue('ec', minEc) || !isMetricValue('ec', maxEc) || minEc >= maxEc
    || Math.min(ec, target) < minEc || Math.max(ec, target) > maxEc) return null
  const value = Math.max(0, ec - target) * factor
  return Number.isFinite(value) ? value : null
}

export function compareWithRange(value, [min, max]) {
  if (![value, min, max].every(Number.isFinite) || min > max) return unavailable('Invalid reading or reference range.')
  const difference = value - clamp(value, min, max)
  return { status: 'available', value, min, max, difference, position: difference < 0 ? 'below' : difference > 0 ? 'above' : 'within' }
}

export function assessMoisture(value, calibration) {
  const { basis, wiltingPoint, fieldCapacity, lowWaterFraction } = calibration ?? {}
  if (basis !== 'volumetric' || ![value, wiltingPoint, fieldCapacity].every((item) => isMetricValue('moisture', item))
    || fieldCapacity <= wiltingPoint || !Number.isFinite(lowWaterFraction) || lowWaterFraction <= 0 || lowWaterFraction >= 1) {
    return unavailable('Needs calibrated volumetric moisture, field capacity and wilting point.')
  }
  const lower = wiltingPoint + lowWaterFraction * (fieldCapacity - wiltingPoint)
  const availableFraction = clamp((value - wiltingPoint) / (fieldCapacity - wiltingPoint), 0, 1)
  return { ...compareWithRange(value, [lower, fieldCapacity]), wiltingPoint, fieldCapacity, lowWaterFraction, availableFraction }
}

const ecMethodNote = 'Needs saturated-paste extract EC referenced to 25 °C. Probe EC and other extracts cannot be substituted.'

function salinityModels(record, crop, assay) {
  if (!isMetricValue('ec', record.ec) || !['extract-25', 'simulated-extract'].includes(assay)) {
    const unavailableModel = unavailable(ecMethodNote)
    return { deviation: unavailableModel, osmotic: unavailableModel, yield: unavailableModel, excess: unavailableModel }
  }
  const { ec } = record
  const calibration = record.dissolvedSolids ?? (record.source === 'demo' ? demoSoil.dissolvedSolids : null)
  const concentration = estimateExcessConcentration(ec, crop.threshold, calibration)
  return {
    deviation: { ...compareWithRange(ec, [0, crop.threshold]), targetDifference: ec - crop.threshold },
    osmotic: estimate(estimateOsmoticPotential(ec), 'MPa'),
    yield: estimate(estimateRelativeYield(ec, crop), '%'),
    excess: concentration === null ? unavailable(calibration
      ? 'ECe or the crop target is outside the applicable conversion range.'
      : 'Needs a dissolved-solids factor calibrated for the extract chemistry.') : { ...estimate(concentration, 'mg/L'), factor: calibration.factor },
  }
}

function salinityInsight(profile) {
  const { record, crop, salinity } = profile
  if (salinity.deviation.status !== 'available') return {
    id: 'salinity', metric: 'ec', tone: 'neutral', priority: priorities.method, category: 'Salinity',
    title: 'Extract test needed', summary: 'The EC reading cannot establish crop salinity exposure.',
    explanation: ecMethodNote, action: 'Ask a soil laboratory for saturated-paste extract EC at 25 °C.', references: [references.osmotic, references.yield],
  }

  const above = salinity.deviation.position === 'above'
  return {
    id: 'salinity', metric: 'ec', tone: above ? 'caution' : 'positive', priority: above ? priorities.salinity : priorities.salinityPositive, category: 'Salinity',
    title: above ? 'Above the salt threshold' : 'Within the salt threshold',
    summary: above ? `${n(salinity.deviation.difference)} dS/m above the ${crop.name.toLowerCase()} reference.` : `At or below ${n(crop.threshold)} dS/m for ${crop.name.toLowerCase()}.`,
    explanation: `Maas–Hoffman estimates the effect of salinity on ${crop.yieldBasis} from representative root-zone ECe. Actual yield also depends on variety and growing conditions. Dissolved solids are estimated per litre of extract and depend on its ionic composition.`,
    facts: [['Extract EC', `${n(record.ec)} dS/m`], ['Crop threshold', `${n(crop.threshold)} dS/m`], ['Modelled relative yield', `${n(salinity.yield.value)}%`],
      ['Extract osmotic potential', `${n(salinity.osmotic.value)} MPa`], ['Estimated excess dissolved solids', salinity.excess.status === 'available' ? `${n(salinity.excess.value)} mg/L extract` : salinity.excess.reason]],
    equations: [
      ['Difference from the crop threshold', 'ΔECe = ECe − t', `${n(record.ec)} − ${n(crop.threshold)} = ${n(salinity.deviation.targetDifference)} dS/m`],
      ['Maas–Hoffman yield', `Yᵣ = clamp(100 − b × max(0, ECe − t), 0, 100)`, `100 − ${n(crop.slope)} × max(0, ${n(record.ec)} − ${n(crop.threshold)}) → ${n(salinity.yield.value)}%`],
      ['Osmotic potential of the extract', `Ψₛ ≈ −${osmoticCoefficient.toFixed(6)} × ECe`, `−${osmoticCoefficient.toFixed(6)} × ${n(record.ec)} ≈ ${n(salinity.osmotic.value)} MPa`],
      ...(salinity.excess.status === 'available' ? [['Excess dissolved solids in the extract', 'ΔTDS ≈ k × max(0, ECe − t)',
        `${n(salinity.excess.factor)} × max(0, ${n(record.ec)} − ${n(crop.threshold)}) ≈ ${n(salinity.excess.value)} mg/L`]] : []),
    ],
    action: above ? 'Confirm the result with representative root-zone samples before drawing a crop conclusion.' : 'Check additional root-zone samples before generalising to the plot.',
    references: [references.yield, references.osmotic, references.dissolved],
  }
}

function combinedInsight({ record, crop, moisture, salinity }) {
  if (moisture.status !== 'available' || salinity.deviation.position !== 'above') return null
  const low = moisture.position === 'below'
  return {
    id: 'water-stress', metric: 'moisture', tone: 'caution', priority: low ? priorities.combined : priorities.osmoticRisk, category: 'Water uptake',
    title: low ? 'Possible root water stress' : 'Water present, uptake may be limited',
    summary: low ? 'Salinity is high and available moisture is low.' : 'Salinity can limit uptake even when soil contains water.',
    explanation: 'Dissolved salts can make water harder for roots to take up, even when soil moisture is present. This screen suggests possible physiological drought. Confirm with plant observations and representative root-zone samples.',
    facts: [['Extract EC', `${n(record.ec)} dS/m`], ['Crop threshold', `${n(crop.threshold)} dS/m`], ['Volumetric moisture', `${n(record.moisture)}%`], ['Moisture screen lower limit', `${n(moisture.min)}%`]],
    equations: [['Combined screen', `ECe > crop threshold AND θ ${low ? '<' : '≥'} screening limit`,
      `${n(record.ec)} > ${n(crop.threshold)} dS/m AND ${n(record.moisture)} ${low ? '<' : '≥'} ${n(moisture.min)}%`]],
    action: 'Resample moisture and extract EC at the same root-zone depth, and check plants for signs of stress.', references: [references.water, references.osmotic],
  }
}

function moistureInsight(profile) {
  const result = profile.moisture
  if (result.status !== 'available') return { id: 'moisture', metric: 'moisture', tone: 'neutral', priority: priorities.trend - 1, category: 'Moisture',
    title: 'Moisture needs soil context', summary: 'A water-content percentage alone cannot show plant-available water.', explanation: result.reason,
    action: 'Record volumetric moisture and obtain local field capacity and wilting point values.', references: [references.water] }
  const within = result.position === 'within'
  return {
    id: 'moisture', metric: 'moisture', tone: within ? 'positive' : 'caution', priority: within ? priorities.moisturePositive : priorities.moisture, category: 'Moisture',
    title: within ? 'Moisture in the reference band' : result.position === 'below' ? 'Low available moisture' : 'Moisture above field capacity',
    summary: within ? 'The reading falls within the soil’s screening band.' : result.position === 'below' ? 'The reading is below the available-water screen.' : 'The reading is above the reference after drainage.',
    explanation: 'The band runs from the selected fraction of available water to field capacity. It depends on soil calibration and sampling depth. Above field capacity does not by itself establish waterlogging.',
    facts: [['Volumetric moisture', `${n(result.value)}%`], ['Screening band', `${n(result.min)}–${n(result.max)}%`], ['Available water fraction', `${n(result.availableFraction * 100)}%`]],
    equations: [['Available fraction, bounded to 0–100%', 'f = (θ − θWP) ÷ (θFC − θWP)', `(${n(result.value)} − ${n(result.wiltingPoint)}) ÷ (${n(result.fieldCapacity)} − ${n(result.wiltingPoint)}) → ${n(result.availableFraction * 100)}%`]],
    action: 'Compare readings taken at the same depth and a similar point in the watering cycle.', references: [references.water],
  }
}

function rangeInsight(metric, result, crop) {
  if (result.status !== 'available') return null
  const within = result.position === 'within'
  const ph = metric === 'ph'
  const category = ph ? 'pH' : 'Temperature'
  const unit = ph ? '' : ' °C'
  const bound = result.position === 'above' ? result.max : result.min
  return {
    id: metric, metric, category, tone: within ? 'positive' : 'caution', priority: within
      ? (ph ? priorities.phPositive : priorities.temperaturePositive) : (ph ? priorities.ph : priorities.temperature),
    title: ph ? (within ? 'pH in the crop’s range' : `pH ${result.position} crop range`) : (within ? 'Germination range met' : `Temperature ${result.position} germination band`),
    summary: ph ? `Cultivation reference for ${crop.name.toLowerCase()}.` : `Seed germination reference for ${crop.name.toLowerCase()}.`,
    explanation: ph ? 'The pH reading is compared with a cultivation reference. A pH reading alone cannot establish nutrient supply or fertility.'
      : 'This is a seed germination reference, with depth, time of day and cultivar affecting interpretation. It does not describe suitability at every growth stage.',
    facts: [[`Recorded ${category.toLowerCase()}`, `${n(result.value)}${unit}`], ['Reference band', `${n(result.min)}–${n(result.max)}${unit}`]],
    equations: [['Distance from the reference band', 'Δ = reading − nearest point in band', within ? `${n(result.value)} is within range → 0${unit}` : `${n(result.value)} − ${n(bound)} = ${n(result.difference)}${unit}`]],
    action: ph ? 'Confirm pH across representative samples taken with the same method.' : 'Compare temperatures at seed depth at the same time on several days.',
    references: [ph ? crop.phReference : references.temperature],
  }
}

function trendInsight(series) {
  const metrics = series?.metrics
  if (!metrics) return null
  const entry = ['ec', 'moisture', 'temperature', 'ph'].find((key) => {
    const change = metrics[key].changes.previous
    return change.status === 'available' && Math.abs(change.absoluteChange) >= minimumReportedChange
  })
  if (!entry) return null
  const { timeline, changes, regression } = metrics[entry]
  const { absoluteChange, elapsedDays, ratePerDay, comparable } = changes.previous
  const [before, latest] = timeline.slice(-2)
  const metric = { ec: 'Conductivity', moisture: 'Moisture', temperature: 'Temperature', ph: 'pH' }[entry]
  const unit = { ec: 'dS/m', moisture: 'pp', temperature: '°C', ph: 'pH units' }[entry]
  return {
    id: 'trend', metric: entry, tone: 'neutral', priority: priorities.trend, category: 'Test history',
    title: `${metric} ${absoluteChange > 0 ? 'rose' : 'fell'}`, summary: `${n(Math.abs(absoluteChange))} ${unit} ${absoluteChange > 0 ? 'higher' : 'lower'} since the previous test.`,
    explanation: comparable ? 'This compares the two latest valid readings from the same series.' : 'The reading changed, but differences in measurement conditions or protocol limit what this change can establish.',
    facts: [['Previous reading', n(before.value)], ['Latest reading', n(latest.value)], ['Elapsed time', `${n(elapsedDays)} days`],
      ...(regression.status === 'available' ? [['Matched trend slope', `${n(regression.slopePerDay)} ${unit}/day`]] : [])],
    equations: [['Rate of change', '(latest − previous) ÷ elapsed days', `(${n(latest.value)} − ${n(before.value)}) ÷ ${n(elapsedDays)} ≈ ${n(ratePerDay)} ${unit}/day`]],
    action: 'Repeat sampling under comparable conditions to see whether the change persists.',
  }
}

export function profileSoil(record, cropId, series) {
  if (!record) return null
  const crop = getCrop(cropId)
  const assay = ecAssay(record)
  const salinity = salinityModels(record, crop, assay)
  const profile = {
    record, crop, assay, salinity, series, simulated: record.source === 'demo',
    ph: compareWithRange(record.ph, crop.ph), temperature: compareWithRange(record.temperature, crop.germination),
    moisture: assessMoisture(record.moisture, record.moistureCalibration ?? (record.source === 'demo' ? demoSoil.moistureCalibration : null)),
  }
  const combined = combinedInsight(profile)
  profile.insights = [combined, salinityInsight(profile), combined ? null : moistureInsight(profile),
    rangeInsight('ph', profile.ph, crop), rangeInsight('temperature', profile.temperature, crop), trendInsight(series)]
    .filter(Boolean).sort((first, second) => second.priority - first.priority).slice(0, 6)
  profile.recommendations = [...new Set(profile.insights.map(({ action }) => action))]
  return profile
}
