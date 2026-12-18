export const transportLabels = Object.freeze({ simulated: 'Simulation', usb: 'USB serial', bluetooth: 'Bluetooth serial (HC-05)' })
export const serialSettings = Object.freeze({ usbBaud: 115200, bluetoothBaud: null, requestRetryMs: 900, connectionTimeoutMs: 12000 })

// Provisional application repeatability criteria. Tune with the calibrated probe.
export const stabilitySettings = Object.freeze({
  samples: 5, minimumSpanMs: 850, maximumGapMs: 3500, sampleTimeoutMs: 25000,
  maximumSpread: Object.freeze({ ec: 0.08, moisture: 1.5, temperature: 0.5 }),
})

export const scenarios = Object.freeze({
  suitable: { name: 'Baseline example', ec: 1.2, moisture: 27, temperature: 25 },
  salinity: { name: 'Higher conductivity', ec: 4.6, moisture: 27, temperature: 25 },
  dry: { name: 'Low moisture', ec: 1.2, moisture: 19, temperature: 25 },
  drought: { name: 'Higher EC with low moisture', ec: 3.2, moisture: 19, temperature: 25 },
})
