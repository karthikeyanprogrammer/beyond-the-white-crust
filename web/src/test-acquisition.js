import { serialSettings, stabilitySettings } from './acquisition-config.js'
import { commandFor, createLineDecoder, newRequestId, parseFrame } from './sensor-protocol.js'
import { createStableWindow } from './stable-readings.js'

const deviceErrors = {
  unconfigured: 'The firmware has no confirmed probe configuration. Configure the probe or choose Simulation.',
  busy: 'The instrument is already sampling. Wait a moment and start another test.',
  'unsupported-version': 'The firmware and app use different protocol versions.',
}

function abortable(promise, signal) {
  return new Promise((resolve, reject) => {
    const abort = () => reject(signal.reason)
    if (signal.aborted) abort()
    else signal.addEventListener('abort', abort, { once: true })
    Promise.resolve(promise).then(resolve, reject).finally(() => signal.removeEventListener('abort', abort))
  })
}

function pause(ms, signal) {
  let timer
  return abortable(new Promise((resolve) => { timer = setTimeout(resolve, ms) }), signal).finally(() => clearTimeout(timer))
}

export function createSimulatedSource({ readings, provenance, intervalMs = 260 }) {
  return {
    async run({ signal, receive, progress }) {
      progress({ phase: 'waiting' })
      for (let seq = 1; ; seq++) {
        await pause(intervalMs, signal)
        const result = receive({ type: 'reading', seq, readings, provenance: { ...provenance, simulated: true } })
        if (result) return result
      }
    },
  }
}

export function validBaudRate(value) {
  return Number.isSafeInteger(value) && value > 0 && value <= 0xffffffff
}

export function createSerialAcquisition({
  getSerial = () => globalThis.navigator?.serial,
  retryMs = serialSettings.requestRetryMs,
  connectionTimeoutMs = serialSettings.connectionTimeoutMs,
} = {}) {
  const ports = new Map()
  let busy = false
  const encoder = new TextEncoder()

  function source(transport, baudRate) {
    return {
      async run({ signal, receive, progress }) {
        const serial = getSerial()
        if (!serial) throw new Error('Web Serial needs a supported desktop browser on localhost or HTTPS. Simulation is available here.')
        if (!validBaudRate(baudRate)) throw new Error('Enter the confirmed serial baud rate in Sensor setup.')
        if (busy) throw new Error('The serial connection is in use or still closing.')
        signal.throwIfAborted()
        busy = true

        const id = newRequestId()
        let port
        let opening
        let selection
        let opened = false
        let reader
        let writer
        let retry
        let connectTimer
        let matched = false
        let sending = false
        let stage = 'choosing'
        const scoped = new AbortController()
        const operation = AbortSignal.any([signal, scoped.signal])
        const unplugged = (event) => {
          if (event.target !== port && event.port !== port) return
          ports.delete(transport)
          scoped.abort(new Error('Sensor disconnected. Reconnect the device and start a new test.'))
        }

        try {
          progress({ phase: 'connecting' })
          // Start the chooser in the original click handler, before any asynchronous permission check.
          selection = ports.has(transport) ? Promise.resolve(ports.get(transport)) : serial.requestPort()
          port = await abortable(selection, operation)
          stage = 'opening'
          serial.addEventListener('disconnect', unplugged)
          connectTimer = setTimeout(() => scoped.abort(new Error('Opening the serial port timed out. Check pairing and close other serial tools.')), connectionTimeoutMs)
          opening = port.open({ baudRate, dataBits: 8, stopBits: 1, parity: 'none', flowControl: 'none' }).then(() => { opened = true })
          await abortable(opening, operation)
          clearTimeout(connectTimer)
          if (!port.readable || !port.writable) throw new Error('Serial streams are unavailable.')
          ports.set(transport, port)
          reader = port.readable.getReader()
          writer = port.writable.getWriter()
          stage = 'reading'
          progress({ phase: 'waiting' })

          const request = encoder.encode(commandFor(id))
          function sendRequest() {
            if (matched || sending || operation.aborted) return
            sending = true
            writer.write(request).catch(() => {
              scoped.abort(new Error('The serial request could not be sent. Check the sensor connection.'))
            }).finally(() => { sending = false })
          }
          sendRequest()
          retry = setInterval(sendRequest, retryMs)
          const decode = createLineDecoder()
          while (true) {
            let packet
            try {
              packet = await abortable(reader.read(), operation)
            } catch (error) {
              if (operation.aborted || port.connected === false || error?.name === 'NetworkError') throw error
              throw new Error('Serial read failed. Check the baud rate and connection, then retry.')
            }
            const { value, done } = packet
            if (done) throw new Error('The sensor stopped sending data. Check the cable or Bluetooth link.')
            for (const line of decode(value)) {
              const frame = parseFrame(line, id)
              if (!frame) continue
              if (frame.type === 'ready' || frame.type === 'reading') matched = true
              const stable = receive(frame)
              if (stable) return stable
            }
          }
        } catch (error) {
          if (operation.aborted) throw operation.reason
          if (stage === 'choosing' && error?.name === 'NotFoundError') throw new Error('No serial port was selected.')
          if (stage === 'choosing') throw new Error('The browser could not choose a serial port. Check permission and device pairing.')
          if (stage === 'opening') {
            ports.delete(transport)
            throw new Error('Could not open the port. Close Serial Monitor or other serial tools and check the device connection.')
          }
          if (port?.connected === false || error?.name === 'NetworkError') {
            ports.delete(transport)
            throw new Error('Sensor disconnected. Reconnect the device and start a new test.')
          }
          throw error
        } finally {
          clearTimeout(connectTimer)
          clearInterval(retry)
          serial.removeEventListener('disconnect', unplugged)
          if (reader) {
            reader.cancel().catch(() => {})
            reader.releaseLock()
          }
          const cleanup = async () => {
            await (opening ?? selection)?.catch(() => {})
            if (writer) {
              // STOP is best effort. The firmware also bounds its sampling session.
              const stop = new AbortController()
              const timer = setTimeout(() => stop.abort(), 250)
              try { await abortable(writer.write(encoder.encode(commandFor(id, true))), stop.signal) } catch { /* closing */ }
              finally { clearTimeout(timer); writer.releaseLock() }
            }
            if (opened) await port.close().catch(() => ports.delete(transport))
          }
          void cleanup().catch(() => ports.delete(transport)).finally(() => { busy = false })
        }
      },
    }
  }

  return { source, forget(transport) { ports.delete(transport) } }
}

export async function acquireStableReadings({ source, signal, onProgress, settings = stabilitySettings, now = () => performance.now() }) {
  const stableWindow = createStableWindow(settings)
  const sampling = new AbortController()
  const operation = AbortSignal.any([signal, sampling.signal])
  let deadline
  let valid = 0
  let invalid = 0

  function progress(status) {
    if (status.phase === 'waiting' && !deadline) {
      deadline = setTimeout(() => {
        const message = valid ? 'Readings did not stabilise before the timeout. Keep the probe in place and try again.'
          : invalid ? 'No valid sensor readings arrived. Check the firmware protocol and sensor configuration.'
            : 'No firmware readings arrived. Check the port, baud rate and firmware, then retry.'
        sampling.abort(new Error(message))
      }, settings.sampleTimeoutMs)
    }
    onProgress(status)
  }

  try {
    return await source.run({
      signal: operation, progress,
      receive(frame) {
        operation.throwIfAborted()
        if (frame.type === 'error') throw new Error(Object.hasOwn(deviceErrors, frame.code)
          ? deviceErrors[frame.code] : 'The firmware reported a sensor error.')
        if (frame.type === 'ready') return null
        if (frame.type === 'invalid') {
          invalid++
          stableWindow.reset()
          progress({ phase: 'invalid', invalid, required: settings.samples })
          return null
        }
        const result = stableWindow.add(frame, now())
        if (!result) return null
        valid++
        if (result.stable) return result
        progress({ phase: 'stabilising', count: result.count, required: settings.samples, invalid })
        return null
      },
    })
  } finally {
    clearTimeout(deadline)
  }
}
