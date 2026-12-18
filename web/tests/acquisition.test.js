import assert from 'node:assert/strict'
import test from 'node:test'
import { setTimeout as wait } from 'node:timers/promises'
import { scenarios, stabilitySettings } from '../src/acquisition-config.js'
import { commandFor, createLineDecoder, parseFrame } from '../src/sensor-protocol.js'
import { createStableWindow } from '../src/stable-readings.js'
import { acquireStableReadings, createSerialAcquisition, createSimulatedSource } from '../src/test-acquisition.js'

const id = 'a1b2c3d4e5f60708'
const values = { ec: 1.2, ph: 6.6, moisture: 27, temperature: 25 }
const sample = (seq, readings = values, provenance = { simulated: false }) => ({ type: 'reading', seq, readings, provenance })
const wire = (requestId, seq, extra = {}) => JSON.stringify({ v: 1, id: requestId, type: 'reading', seq, simulated: false, ...values, ...extra })
const settings = { ...stabilitySettings, samples: 3, minimumSpanMs: 10, maximumGapMs: 4000, sampleTimeoutMs: 500 }
const signal = () => new AbortController().signal
const clock = () => { let t = 0; return () => t += 10 }

test('wire commands and split, CRLF, and overlong frames recover cleanly', () => {
  const decoder = createLineDecoder()
  const encoder = new TextEncoder()
  assert.equal(commandFor(id), `BWC1 ${id}\n`)
  assert.equal(commandFor(id, true), `BWC1 STOP ${id}\n`)
  assert.throws(() => commandFor('injected\n'))
  assert.deepEqual(decoder(encoder.encode('{"v":')), [])
  assert.deepEqual(decoder(encoder.encode('1}\r\n\nhello\nX')), ['{"v":1}', 'hello'])
  assert.deepEqual(decoder(encoder.encode('Y\n' + 'x'.repeat(1200) + '\ngood\n')), ['XY', '', 'good'])
})

test('wire validation rejects stale IDs, incorrect units data, and unverified extract claims', () => {
  assert.equal(parseFrame(wire('0000000000000000', 1), id), null)
  assert.deepEqual(parseFrame(wire(id, 1, { v: 2 }), id), { type: 'error', code: 'unsupported-version' })
  assert.deepEqual(parseFrame(wire(id, 1, { ec: '1.2' }), id), { type: 'invalid' })
  assert.deepEqual(parseFrame(wire(id, 1, { moisture: 101 }), id), { type: 'invalid' })
  assert.deepEqual(parseFrame(wire(id, 1, { simulated: undefined }), id), { type: 'invalid' })
  const real = parseFrame(wire(id, 1, { ecMethod: 'bulk-soil-probe', protocol: 'plot-depth-20' }), id)
  assert.deepEqual(real.provenance, { simulated: false, ecMethod: 'bulk-soil-probe', comparisonGroup: 'plot-depth-20' })
  const fixture = parseFrame(wire(id, 1, { simulated: true, ecMethod: 'saturated-paste-extract' }), id)
  assert.deepEqual(fixture.provenance, { simulated: true })
})

test('averaging waits for a timed set and rejects unstable, gapped, duplicated, or reclassified frames', () => {
  const window = createStableWindow(settings)
  assert.equal(window.add(sample(1), 0).stable, false)
  assert.equal(window.add(sample(1), 5), null)
  assert.equal(window.add(sample(2, { ...values, ec: 2.2 }), 10).stable, false)
  assert.equal(window.add(sample(3), 20).stable, false)
  assert.equal(window.add(sample(5), 30).count, 1)
  assert.equal(window.add(sample(6, values, { simulated: true }), 40).count, 1)
  window.reset()
  assert.equal(window.add(sample(7, { ...values, ec: 1.18 }), 50).count, 1)
  assert.equal(window.add(sample(8, values), 55).stable, false)
  const result = window.add(sample(9, { ...values, ec: 1.22 }), 60)
  assert.equal(result.stable, true)
  assert.ok(Math.abs(result.readings.ec - 1.2) < 1e-12)
  assert.equal(result.count, 3)
  assert.equal(result.spanMs, 10)
  assert.equal(window.add(sample(10), 10000).count, 1)
  const burst = createStableWindow(settings)
  for (let i = 1; i <= 3; i++) assert.equal(burst.add(sample(i), 10).stable, false)
})

test('simulations use the same stability path and keep the simulated provenance', async () => {
  assert.equal(Object.keys(scenarios).length, 4)
  const result = await acquireStableReadings({
    source: createSimulatedSource({ readings: scenarios.drought, intervalMs: 1 }),
    signal: signal(), settings, now: clock(), onProgress() {},
  })
  assert.equal(result.provenance.simulated, true)
  assert.equal(result.readings.ec, 3.2)
  assert.equal(result.readings.moisture, 19)
})

function fakeLink(onCommand) {
  const serial = new EventTarget()
  const encoder = new TextEncoder()
  const commands = []
  let chosen = 0
  let closed = 0
  const port = {
    async open(options) {
      assert.equal(options.dataBits, 8)
      assert.equal(options.parity, 'none')
      let feed
      this.readable = new ReadableStream({ start(controller) { feed = controller } })
      this.writable = new WritableStream({
        write(bytes) {
          const command = new TextDecoder().decode(bytes)
          commands.push(command)
          if (command.includes('STOP')) return
          onCommand({
            id: command.trim().split(' ')[1],
            push(text) { feed.enqueue(encoder.encode(text)) },
            unplug() {
              const event = new Event('disconnect')
              event.port = port
              serial.dispatchEvent(event)
            },
          })
        },
      })
    },
    async close() {
      assert.equal(this.readable.locked, false)
      assert.equal(this.writable.locked, false)
      closed++
    },
  }
  serial.requestPort = async () => { chosen++; return port }
  return { serial, commands, get chosen() { return chosen }, get closed() { return closed } }
}

const runSerial = (adapter, transport, options = {}) => acquireStableReadings({
  source: adapter.source(transport, 115200), signal: signal(), settings, now: clock(), onProgress() {}, ...options,
})

test('serial retries after reset, decodes fragments, stops firmware, and reuses the port', async () => {
  const seen = new Set()
  const link = fakeLink(({ id, push }) => {
    if (!seen.has(id)) { seen.add(id); return } // Simulate Uno reset swallowing the first command.
    push(wire('0000000000000000', 1) + '\n')
    const first = wire(id, 1)
    push(first.slice(0, 30))
    push(first.slice(30) + '\r\n' + wire(id, 2) + '\n' + wire(id, 3) + '\n')
  })
  const adapter = createSerialAcquisition({ getSerial: () => link.serial, retryMs: 4 })
  const sampleA = await runSerial(adapter, 'usb')
  assert.equal(sampleA.readings.ec, 1.2)
  assert.equal(sampleA.provenance.simulated, false)
  await wait(5)
  assert.equal(link.closed, 1)
  assert.match(link.commands.at(-1), /^BWC1 STOP /)
  await runSerial(adapter, 'usb')
  await wait(5)
  assert.equal(link.closed, 2)
  assert.equal(link.chosen, 1)
  await runSerial(adapter, 'bluetooth')
  await wait(5)
  assert.equal(link.chosen, 2)
})

test('serial reports disconnection, invalid data, an unconfigured instrument, and timeout', async () => {
  for (const [handler, message] of [
    [({ unplug }) => unplug(), /Sensor disconnected/],
    [({ id, push }) => push(wire(id, 1, { temperature: 'invalid' }) + '\n'), /No valid sensor readings/],
    [({ id, push }) => push(JSON.stringify({ id, v: 1, type: 'error', code: 'unconfigured' }) + '\n'), /no confirmed probe configuration/],
    [() => {}, /No firmware readings/],
  ]) {
    const link = fakeLink(handler)
    const adapter = createSerialAcquisition({ getSerial: () => link.serial, retryMs: 7 })
    await assert.rejects(runSerial(adapter, 'usb', { settings: { ...settings, sampleTimeoutMs: 32 } }), message)
    await wait(5)
    assert.equal(link.closed, 1)
  }
})

test('cancellation interrupts serial sampling and closing releases the output stream', async () => {
  const link = fakeLink(() => {})
  const adapter = createSerialAcquisition({ getSerial: () => link.serial })
  const abort = new AbortController()
  const promise = runSerial(adapter, 'usb', {
    signal: abort.signal, onProgress({ phase }) { if (phase === 'waiting') setTimeout(() => abort.abort(), 1) },
  })
  await assert.rejects(promise, { name: 'AbortError' })
  await wait(5)
  assert.equal(link.closed, 1)
  assert.match(link.commands.at(-1), /^BWC1 STOP /)
})
