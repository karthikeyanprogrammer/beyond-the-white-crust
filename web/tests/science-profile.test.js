import assert from 'node:assert/strict'
import test from 'node:test'
import { assessMoisture, compareWithRange, estimateExcessConcentration, estimateOsmoticPotential, estimateRelativeYield, profileSoil } from '../src/science-profile.js'
import { analyzePlotHistory } from '../src/soil-analysis.js'
import { crops, demoSoil, extractMethod } from '../src/soil-science-config.js'

const closeTo = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} != ${expected}`)
const base = { id: 'sample', testedAt: '2026-12-08T08:30:00.000Z', source: 'demo', ec: 3, ph: 7.4, moisture: 20, temperature: 28 }

test('Maas–Hoffman uses a crop-specific plateau, slope and yield bounds', () => {
  assert.equal(estimateRelativeYield(1, crops.maize), 100)
  assert.equal(estimateRelativeYield(1.7, crops.maize), 100)
  closeTo(estimateRelativeYield(3, crops.maize), 84.4)
  closeTo(estimateRelativeYield(3, crops.tomato), 95.05)
  assert.equal(estimateRelativeYield(14, crops.maize), 0)
  assert.equal(estimateRelativeYield(-1, crops.maize), null)
})

test('extract osmotic potential converts atmospheric magnitude to negative MPa', () => {
  assert.equal(estimateOsmoticPotential(0), 0)
  closeTo(estimateOsmoticPotential(3), -0.109431)
  assert.equal(estimateOsmoticPotential(NaN), null)
})

test('excess dissolved solids require appropriate calibration for both EC values', () => {
  closeTo(estimateExcessConcentration(3, 1.7, demoSoil.dissolvedSolids), 832)
  assert.equal(estimateExcessConcentration(1.5, 1.7, demoSoil.dissolvedSolids), 0)
  assert.equal(estimateExcessConcentration(5.1, 1.7, demoSoil.dissolvedSolids), null)
  assert.equal(estimateExcessConcentration(3, 1.7), null)
})

test('unknown, bulk and unverified extract methods cannot produce crop salinity estimates', () => {
  for (const ecMethod of [undefined, 'bulk-soil-probe', 'extract-25', extractMethod]) {
    const profile = profileSoil({ ...base, source: 'sensor', ecMethod }, 'maize')
    assert.ok(Object.values(profile.salinity).every(({ status }) => status === 'unavailable'))
    assert.ok(profile.insights.some(({ title }) => title === 'Extract test needed'))
    assert.ok(profile.insights.every(({ id }) => id !== 'water-stress'))
  }
  const valid = profileSoil({ ...base, source: 'manual', ecMethod: extractMethod, ecReferenceTemperatureC: 25 }, 'maize')
  closeTo(valid.salinity.yield.value, 84.4)
  assert.equal(valid.salinity.excess.status, 'unavailable')
  assert.equal(valid.moisture.status, 'unavailable')
  assert.equal(valid.simulated, false)
})

test('moisture uses field calibration and the declared volumetric water basis', () => {
  const moisture = assessMoisture(20, demoSoil.moistureCalibration)
  assert.equal(moisture.min, 24)
  assert.equal(moisture.max, 32)
  assert.equal(moisture.availableFraction, 0.25)
  assert.equal(moisture.position, 'below')
  assert.equal(assessMoisture(28, demoSoil.moistureCalibration).position, 'within')
  assert.equal(assessMoisture(36, demoSoil.moistureCalibration).position, 'above')
  assert.equal(assessMoisture(28, { ...demoSoil.moistureCalibration, fieldCapacity: 16 }).status, 'unavailable')
  assert.equal(assessMoisture(28, { ...demoSoil.moistureCalibration, basis: 'unverified' }).status, 'unavailable')
})

test('range deviations use nearest bounds and preserve crop and stage context', () => {
  closeTo(compareWithRange(7.4, crops.maize.ph).difference, 0.4)
  assert.equal(compareWithRange(7, crops.maize.ph).position, 'within')
  assert.equal(compareWithRange(5, crops.maize.ph).difference, -1)
  assert.equal(profileSoil({ ...base, temperature: 31 }, 'tomato').temperature.position, 'above')
  assert.equal(profileSoil({ ...base, temperature: 31 }, 'maize').temperature.position, 'within')
})

test('insights prioritise joint uptake conditions and keep favourable findings', () => {
  const dry = profileSoil(base, 'maize')
  assert.equal(dry.insights[0].id, 'water-stress')
  assert.equal(dry.simulated, true)
  assert.ok(dry.insights.some(({ tone }) => tone === 'positive'))
  closeTo(dry.salinity.excess.value, 832)
  assert.equal(dry.recommendations[0], dry.insights[0].action)
  const moist = profileSoil({ ...base, moisture: 27 }, 'maize')
  assert.equal(moist.insights[0].title, 'Water present, uptake may be limited')
  const belowThreshold = profileSoil({ ...base, ec: 1.1 }, 'maize')
  closeTo(belowThreshold.salinity.deviation.targetDifference, -0.6)
  assert.ok(belowThreshold.insights.every(({ id }) => id !== 'water-stress'))
  assert.equal(profileSoil(null, 'maize'), null)
})

test('historical analysis does not join different EC assays within a source and protocol', () => {
  const manual = { ...base, comparisonGroup: 'depth-20', source: 'manual', id: 'first' }
  const extract = { ...manual, id: 'second', testedAt: '2026-12-09T08:30:00.000Z',
    ecMethod: extractMethod, ecReferenceTemperatureC: 25 }
  const history = analyzePlotHistory([manual, extract])
  assert.equal(history.series.length, 2)
  const last = history.series.find(({ key }) => key === history.activeSeriesKey)
  assert.equal(last.metrics.ec.timeline.length, 1)
  assert.equal(last.metrics.ec.changes.previous.status, 'insufficient-data')
})
