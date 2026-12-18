export const defaults = Object.freeze({ initial: 100, input: 100, removal: 0.2, cycles: 20 })

function validate({ initial, input, removal }) {
  if (![initial, input, removal].every(Number.isFinite) ||
    initial < 0 || input < 0 || removal < 0 || removal > 1) {
    throw new RangeError('Invalid salt mass or drainage fraction')
  }
}

export function equilibrium(params) {
  validate(params)
  if (!params.removal) return null
  const mass = (params.input * (1 - params.removal)) / params.removal
  return Number.isFinite(mass) ? mass : null
}

export function saltMass(params, cycles) {
  validate(params)
  if (!Number.isSafeInteger(cycles) || cycles < 0) throw new RangeError('Invalid cycle count')
  const { initial, input, removal } = params
  if (!cycles) return initial
  if (!removal) return initial + input * cycles
  if (removal === 1) return 0
  const exponent = cycles * Math.log1p(-removal)
  return initial * Math.exp(exponent) + input * (1 - removal) * (-Math.expm1(exponent) / removal)
}

export function trajectory(params) {
  validate(params)
  const { initial, input, removal, cycles } = params
  if (!Number.isSafeInteger(cycles) || cycles < 0 || cycles > 10000) throw new RangeError('Invalid horizon')
  const rows = [{ cycle: 0, mass: initial, previous: initial, input: 0, removed: 0, change: 0 }]
  for (let cycle = 1; cycle <= cycles; cycle++) {
    const previous = rows.at(-1).mass
    const available = previous + input
    if (!Number.isFinite(available)) throw new RangeError('Salt mass exceeds numeric range')
    const removed = removal * available
    const mass = (1 - removal) * available
    rows.push({ cycle, previous, input, removed, mass, change: (1 - removal) * input - removal * previous })
  }
  return rows
}
