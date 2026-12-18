import { isMetricValue } from './measurements.js'

export const protocolVersion = 1
const requestPattern = /^[a-f0-9]{16}$/
const methodPattern = /^[a-z0-9-]{1,40}$/
const maxLine = 768
export const readingKeys = Object.freeze(['ec', 'moisture', 'temperature'])

export function newRequestId() {
  return Array.from(crypto.getRandomValues(new Uint8Array(8)), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

export function commandFor(id, stop = false) {
  if (!requestPattern.test(id)) throw new TypeError('Invalid request ID')
  return `BWC1 ${stop ? 'STOP ' : ''}${id}\n`
}

export function parseFrame(line, requestId) {
  let data
  try {
    data = JSON.parse(line)
  } catch {
    return { type: 'invalid' }
  }
  if (!data || typeof data !== 'object' || data.id !== requestId) return null
  if (data.v !== protocolVersion) return { type: 'error', code: 'unsupported-version' }
  if (data.type === 'ready') return { type: 'ready' }
  if (data.type === 'error') return { type: 'error', code: data.code }
  if (data.type !== 'reading' || !Number.isSafeInteger(data.seq) || data.seq < 1 || typeof data.simulated !== 'boolean'
    || !readingKeys.every((key) => isMetricValue(key, data[key]))) return { type: 'invalid' }

  const provenance = { simulated: data.simulated }
  if (typeof data.ecMethod === 'string' && methodPattern.test(data.ecMethod)) provenance.ecMethod = data.ecMethod
  // v1 does not certify ECe or correction temperature. Hardware measurements use a probe/unknown method.
  if (provenance.ecMethod === 'saturated-paste-extract') delete provenance.ecMethod
  if (typeof data.protocol === 'string' && methodPattern.test(data.protocol)) provenance.comparisonGroup = data.protocol
  return { type: 'reading', seq: data.seq, readings: Object.fromEntries(readingKeys.map((key) => [key, data[key]])), provenance }
}

export function createLineDecoder() {
  const decoder = new TextDecoder()
  let partial = ''
  let discarded = false
  return (chunk) => {
    const lines = []
    for (const char of decoder.decode(chunk, { stream: true })) {
      if (char === '\n') {
        const line = partial.trim()
        if (discarded || line) lines.push(discarded ? '' : line)
        partial = ''
        discarded = false
      } else if (!discarded) {
        partial += char
        if (partial.length > maxLine) {
          partial = ''
          discarded = true
        }
      }
    }
    return lines
  }
}
