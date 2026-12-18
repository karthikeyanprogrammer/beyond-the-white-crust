export const references = Object.freeze({
  yield: ['FAO crop salt tolerance data', 'https://www.fao.org/4/y4263e/y4263e0e.htm'],
  osmotic: ['USDA soil laboratory manual', 'https://www.nrcs.usda.gov/sites/default/files/2022-10/SSIR45.pdf#page=219'],
  dissolved: ['FAO EC and dissolved solids', 'https://www.fao.org/4/t0667e/t0667e02.htm'],
  water: ['FAO plant-available water', 'https://www.fao.org/4/R4082E/r4082e03.htm'],
  temperature: ['OSU seed germination ranges', 'https://extension.oregonstate.edu/catalog/soil-temperature-conditions-vegetable-seed-germination'],
  maizePh: ['MSU maize pH range', 'https://extension.msstate.edu/publications/corn-fertilization'],
  tomatoPh: ['UMN tomato pH range', 'https://extension.umn.edu/garden-and-home/yard-and-garden/gardening-in-minnesota/growing-tomatoes'],
})

const temperatureRange = (lowF, highF) => [lowF, highF].map((reading) => (reading - 32) * 5 / 9)

export const crops = Object.freeze({
  maize: { name: 'Maize', threshold: 1.7, slope: 12, yieldBasis: 'grain yield', ph: [6, 7], phReference: references.maizePh,
    germination: temperatureRange(60, 95) },
  tomato: { name: 'Tomato', threshold: 2.5, slope: 9.9, yieldBasis: 'fruit yield', ph: [5.5, 7], phReference: references.tomatoPh,
    germination: temperatureRange(60, 85) },
})

export const defaultCropId = 'maize'
export const extractMethod = 'saturated-paste-extract'
export const referenceTemperatureC = 25
export const osmoticCoefficient = 0.36 * 0.101325 // Magnitude in atmospheres converted to MPa.
export const demoSoil = Object.freeze({
  moistureCalibration: { basis: 'volumetric', wiltingPoint: 16, fieldCapacity: 32, lowWaterFraction: 0.5 },
  dissolvedSolids: { factor: 640, minEc: 0.1, maxEc: 5 },
})

export const labConfig = Object.freeze({ minEc: 0, maxEc: 14, stepEc: 0.1, initialEc: 3 })
export const minimumReportedChange = 0.001
export const priorities = Object.freeze({ combined: 120, osmoticRisk: 105, salinity: 100, method: 96, moisture: 90, ph: 85, temperature: 75,
  trend: 65, salinityPositive: 60, phPositive: 54, moisturePositive: 52, temperaturePositive: 50 })

export function getCrop(id) {
  return Object.hasOwn(crops, id) ? crops[id] : crops[defaultCropId]
}

export function ecAssay(record) {
  if (record?.source === 'demo' && !record.ecMethod) return 'simulated-extract'
  if (record?.ecMethod === extractMethod) return record.ecReferenceTemperatureC === referenceTemperatureC ? 'extract-25' : 'extract-unverified-temperature'
  return typeof record?.ecMethod === 'string' && record.ecMethod ? `other:${record.ecMethod}` : 'unspecified'
}
