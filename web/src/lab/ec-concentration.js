// Assumed linear proxy for dissolved salts in a liquid sample. Revise when the
// sensor and sample protocol are known. Keep and model EC directly where possible.
export const approximateDissolvedSaltConversion = Object.freeze({
  gramsPerLitrePerDecisiemensPerMetre: 0.64,
})

export function estimateDissolvedSaltConcentration(
  ecDsM,
  { gramsPerLitrePerDecisiemensPerMetre: factor } = approximateDissolvedSaltConversion,
) {
  if (!Number.isFinite(ecDsM) || ecDsM < 0 || !Number.isFinite(factor) || factor <= 0) return null
  const estimatedDissolvedSaltGPerL = ecDsM * factor
  if (!Number.isFinite(estimatedDissolvedSaltGPerL)) return null
  return {
    inputEcDsM: ecDsM,
    estimatedDissolvedSaltGPerL,
    method: 'assumed-linear-conversion',
    gramsPerLitrePerDecisiemensPerMetre: factor,
  }
}
