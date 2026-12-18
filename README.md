# Beyond the White Crust

The application has five workspaces: Overview, Measurement Laboratory, Spatial Modelling, Field Analysis and Field Management. The Vite portal is in web/.

## Deployment and data transfer

Import the private repository into Vercel. Use web as the Root Directory, Vite as the framework, npm run build as the build command and dist as the output directory. Use the production domain for the exhibition. Its deployment protection settings must allow unauthenticated visitors.

Use Settings → Export measurements to move browser-local samples and field surveys. On the target origin and browser, use Settings → Import measurements. Existing IDs are kept. Reload after import if an existing workspace is open.

## Current portal firmware

The current Measurement Laboratory accepts integer ADC counts (0–1023), one per line, at 9600 baud by default. Existing sketches that already emit that format can continue to be used. firmware/RawTdsPortal/RawTdsPortal.ino is a matching Uno sketch for an analog signal on A0. It writes the same stream to USB and to a SoftwareSerial link using Arduino D2 (RX) and D3 (TX). Verify the module's data-mode baud, wiring and logic-level requirements before flashing. The browser calculates its provisional TDS estimate from the received counts.

On the presentation laptop, use desktop Chrome or Edge over HTTPS or localhost. Pair the HC-05 in the OS, or plug in USB. Close any serial monitor and choose the matching device in the portal's serial chooser. The older command/JSON firmware described below serves the previous portal.

## Run the web app locally

Use Node.js 20.19+ on the 20.x line or Node.js 22.12+ with npm. Open PowerShell in the project root and change into the web folder.

```powershell
Set-Location .\web
```

If Node.js and npm are missing from your PATH on this PC, use the portable copy included in `web/.tools/` for the current PowerShell session.

```powershell
$env:Path = "$(Join-Path $PWD '.tools\node-v24.23.0-win-x64');$env:Path"
```

```powershell
npm install
npm run dev
```

If PowerShell blocks the npm script, use `npm.cmd` in place of `npm`.

Open the localhost URL printed by Vite in Chrome (normally `http://localhost:5173`). Run `npm run build` from `web/` to build the app into `web/dist/`.

## Production preview and recovery

Run `npm run preview` after building. The production app uses the existing service worker to cache the portal after its first load from localhost or HTTPS.

`previous-portal.zip` contains the previous portal entry point, sources, configuration and tests. To run that version separately, extract the archive to a separate directory, install its locked dependencies with `npm ci`, and run `npm run dev`.

## Collect a test in the previous portal

1. Open **Sensor setup** in the sidebar and save the data source. **Simulation** works offline and is selected on a fresh install. Expand **Developer simulation** to enter four values or choose one of the six scenarios.
2. For **USB serial**, connect the Arduino. Close Serial Monitor or any other application using its port. The sketch's USB telemetry uses **115200, 8N1**.
3. For **Bluetooth serial (HC-05)**, pair the module in Windows in data mode. Enter its confirmed data-mode baud rate. At the browser prompt choose the paired **Serial Port Profile (SPP)** device or its Windows **outgoing** COM port, if Windows exposes it. Use **Choose a different port next test** to reset the app's port choice.
4. Select the plot and click **New Test**. The first serial test prompts for a port. The app verifies the firmware response, collects stable readings, averages them, and saves a single record. Cancelled, timed out and invalid tests leave history unchanged. If you cancel while the browser's native port picker is showing, dismiss that picker to free the serial connection.

Use desktop Chrome 117 or later for Chrome's paired Bluetooth Classic RFCOMM support. Chromium browsers and Windows drivers vary in which ports they expose. The chooser uses standard Web Serial and can show USB, Windows-mapped COM ports and supported paired SPP devices. HC-05 uses Bluetooth Classic SPP. Ordinary Web Bluetooth exposes BLE/GATT services and is unsuitable for this link. Web Serial requires localhost or HTTPS and a user action to choose a port. An HTTP address on the local Wi-Fi network can still run Simulation. [Chrome Bluetooth serial guide](https://developer.chrome.com/blog/serial-over-bluetooth) · [MDN port chooser](https://developer.mozilla.org/en-US/docs/Web/API/Serial/requestPort)

The production build can cache its local app assets through the existing service worker on localhost or HTTPS. Hardware acquisition itself uses local serial I/O and needs no internet service.

## Open the firmware

Open `firmware/BeyondWhiteCrust/BeyondWhiteCrust.ino` in Arduino IDE and select your verified board. The workspace's planned board is an Arduino Uno. Use **Verify** before uploading. The default sketch answers USB requests with `unconfigured` until a provider is enabled. The application can be exercised independently with its own simulation.

### First hardware bring-up

- **Bench link check.** Set `BWC_BENCH_FIXTURE` to `1` in `ProbeConfig.h` and verify the sketch. The fixture sends a fixed, explicitly simulated four-value set. Tests from this firmware stay in the demo history even when received over a real cable or Bluetooth connection.
- **HC-05.** Set `BWC_ENABLE_HC05` to `1` only after confirming wiring, logic levels and data-mode baud. D2 (Arduino RX) and D3 (Arduino TX) are the original planned pins. Verify the module breakout's power and UART level requirements, use the appropriate level shifting for its RX, and share ground. The Bluetooth UART baud has to match the module.
- **Modbus configuration.** Enable `BWC_ENABLE_MODBUS` only with a verified RS-485 transceiver and datasheet. Configure its UART baud, frame format, pins, driver-direction polarity and response timeout. Supply all four register entries with the slave ID, read function (03 or 04), zero-based PDU address, width/type, word/byte order, scale and offset. Confirm raw and engineering values against references for EC, pH, moisture and temperature before reporting real tests. The driver checks the Modbus response address, function, length and CRC. The sketch performs read operations only.
- **Uno UART limits.** Uno SoftwareSerial uses 8N1 and can listen on one software UART at a time. The sampler switches back to HC-05 after probe polling. A probe that needs different framing should use a verified board with `Serial1` for Modbus. Set `BWC_MODBUS_HARDWARE_UART` and `modbusHardwareFraming` for that board and keep USB telemetry independent. Without a hardware UART, a stop command can be missed while listening to the probe. The firmware also bounds each sampling session.
- **Unconfirmed dependencies.** The checked-in stub had planned analog TDS/moisture wiring but no confirmed four-channel hardware, register map, serial settings or calibration. The configurable reader handles documented Modbus probes. A different physical probe interface needs its own calibrated provider. Protocol v1 carries probe EC and provenance. It does not certify saturated-paste ECe or a calibrated soil moisture band.

## Serial wire protocol v1

USB and Bluetooth use the same UTF‑8 newline-delimited protocol. Commands use ASCII, and the app accepts LF and CRLF responses.

```text
Host → BWC1 a1b2c3d4e5f60708
Arduino → {"v":1,"type":"ready","id":"a1b2c3d4e5f60708"}
Arduino → {"v":1,"type":"reading","id":"a1b2c3d4e5f60708","seq":1,"simulated":true,"ec":1.2,"ph":6.6,"moisture":27,"temperature":25}
Host → BWC1 STOP a1b2c3d4e5f60708
```

- Each command and reply takes one line. The ID is a fresh 16-digit lowercase hexadecimal string. `seq` is an increasing positive integer within that request. A duplicate start with the same ID acknowledges the existing stream without resetting it. An unrelated request ID cannot enter the current test.
- Reading values are JSON numbers. EC is in dS/m, moisture is in percent and temperature is in °C. A reading must carry the explicit Boolean `simulated`. Optional lowercase `ecMethod` and `protocol` slugs describe a verified measurement method and comparison group. The source and transport are assigned by the app rather than accepted from a device field.
- The firmware sends `type:"invalid"` for a failed sample, or a terminal `type:"error"` with code `unconfigured` or `busy`. A start is retried before a valid acknowledgement to accommodate Arduino USB auto-reset. The app sends STOP on completion and cancellation on a best-effort basis.
- The app currently requires five consecutive valid samples spanning at least 850 ms. Duplicates, gaps, invalid data, method changes and excessive variation cannot complete the stability gate. A rolling window gives the probe time to settle. The four provisional spread limits and timeouts live in `web/src/acquisition-config.js`. Adjust them from observed repeatability after calibration. No arithmetic averaging is performed across unrelated sessions.

Run `npm test` in `web/` for the protocol, repeatability, mock serial transport and scientific regression checks. A bench or mock result verifies the implementation path. Confirm physical USB and paired HC-05 operation on the intended Windows machine and compare real probe results with known references before relying on the hardware readings.
