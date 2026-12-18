import { scenarios, serialSettings, transportLabels } from './acquisition-config.js'
import { isMetricValue } from './measurements.js'
import { readingKeys } from './sensor-protocol.js'
import { validBaudRate } from './test-acquisition.js'

const settingsKey = 'beyond-the-white-crust.sensor-settings.v1'
const defaultValues = Object.fromEntries(readingKeys.map((key) => [key, scenarios.suitable[key]]))
const defaults = {
  transport: 'simulated', mode: 'cycle', values: defaultValues,
  rates: { usb: serialSettings.usbBaud, bluetooth: serialSettings.bluetoothBaud },
}

function readSettings() {
  try {
    const saved = JSON.parse(localStorage.getItem(settingsKey))
    if (!saved || typeof saved.transport !== 'string' || !Object.hasOwn(transportLabels, saved.transport)) return defaults
    return {
      transport: saved.transport,
      mode: saved.mode === 'custom' && readingKeys.every((key) => isMetricValue(key, saved.values?.[key])) ? 'custom' : 'cycle',
      values: Object.fromEntries(readingKeys.map((key) => [key, isMetricValue(key, saved.values?.[key]) ? saved.values[key] : defaultValues[key]])),
      rates: {
        usb: validBaudRate(saved.rates?.usb) ? saved.rates.usb : defaults.rates.usb,
        bluetooth: validBaudRate(saved.rates?.bluetooth) ? saved.rates.bluetooth : defaults.rates.bluetooth,
      },
    }
  } catch { return defaults }
}

export function createSensorPanel({ forget }) {
  const panel = document.querySelector('#sensor-panel')
  const form = document.querySelector('#sensor-form')
  const source = document.querySelector('#sensor-source')
  const badge = document.querySelector('#sensor-source-label')
  const baud = document.querySelector('#sensor-baud')
  const serial = document.querySelector('#serial-controls')
  const serialHelp = document.querySelector('#serial-help')
  const simulation = document.querySelector('#simulation-controls')
  const mode = document.querySelector('#simulation-mode')
  const scenario = document.querySelector('#simulation-scenario')
  const status = document.querySelector('#sensor-form-status')
  const fields = Object.fromEntries(readingKeys.map((key) => [key, form.elements.namedItem(key)]))
  let current = readSettings()
  let draftRates
  let selected

  for (const [value, name] of Object.entries(transportLabels)) source.add(new Option(name, value))
  scenario.add(new Option('Select a scenario', ''))
  for (const [value, { name }] of Object.entries(scenarios)) scenario.add(new Option(name, value))

  function updateBadge() { badge.textContent = transportLabels[current.transport] }

  function render() {
    const hardware = selected !== 'simulated'
    serial.hidden = !hardware
    baud.disabled = !hardware
    baud.required = hardware
    baud.value = draftRates[selected] ?? ''
    simulation.hidden = hardware
    for (const field of Object.values(fields)) {
      field.disabled = hardware
      field.required = !hardware && mode.value === 'custom'
    }
    serialHelp.textContent = !navigator.serial
      ? 'Hardware needs desktop Chrome or another compatible browser on localhost or HTTPS.'
      : selected === 'bluetooth'
        ? 'Pair the HC-05 in Windows first. Choose its Serial Port Profile or outgoing COM port when prompted.'
        : 'Plug in the Arduino and close Serial Monitor before selecting the port.'
  }

  function loadValues(values) {
    for (const key of readingKeys) fields[key].value = values[key]
  }

  function open() {
    source.value = selected = current.transport
    draftRates = { ...current.rates }
    mode.value = current.mode
    scenario.value = ''
    status.textContent = ''
    loadValues(current.values)
    simulation.open = false
    render()
    panel.showModal()
  }

  source.addEventListener('change', () => {
    if (selected !== 'simulated') draftRates[selected] = validBaudRate(baud.valueAsNumber) ? baud.valueAsNumber : null
    selected = source.value
    render()
  })
  mode.addEventListener('change', render)
  scenario.addEventListener('change', () => {
    if (!scenario.value) return
    mode.value = 'custom'
    loadValues(scenarios[scenario.value])
    render()
  })
  for (const field of Object.values(fields)) field.addEventListener('input', () => {
    mode.value = 'custom'
    scenario.value = ''
    render()
  })
  simulation.addEventListener('invalid', () => { simulation.open = true }, true)
  document.querySelector('#sensor-setup').addEventListener('click', open)
  document.querySelector('#sensor-cancel').addEventListener('click', () => panel.close())
  document.querySelector('#serial-forget').addEventListener('click', () => {
    forget(selected)
    status.textContent = 'The next test will ask you to choose a port.'
  })
  form.addEventListener('submit', (event) => {
    event.preventDefault()
    if (selected !== 'simulated' && !validBaudRate(baud.valueAsNumber)) return
    if (selected !== 'simulated') draftRates[selected] = baud.valueAsNumber
    const values = Object.fromEntries(readingKeys.map((key) => {
      const value = fields[key].valueAsNumber
      return [key, isMetricValue(key, value) ? value : current.values[key]]
    }))
    current = { transport: selected, mode: mode.value, values, rates: draftRates }
    try {
      localStorage.setItem(settingsKey, JSON.stringify(current))
    } catch {
      updateBadge()
      status.textContent = 'Settings apply until this page reloads. Browser storage is unavailable.'
      return
    }
    updateBadge()
    panel.close()
  })

  updateBadge()
  return () => current
}
