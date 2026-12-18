#pragma once

// Enable only after checking the instrument, board and wiring against their documentation.
#ifndef BWC_ENABLE_HC05
#define BWC_ENABLE_HC05 0
#endif
#ifndef BWC_ENABLE_MODBUS
#define BWC_ENABLE_MODBUS 0
#endif
#ifndef BWC_BENCH_FIXTURE
#define BWC_BENCH_FIXTURE 0
#endif
#ifndef BWC_MODBUS_HARDWARE_UART
#define BWC_MODBUS_HARDWARE_UART 0
#endif

#if BWC_ENABLE_MODBUS && BWC_BENCH_FIXTURE
#error "Select the real probe or the explicitly simulated bench fixture."
#endif

namespace Config {
constexpr unsigned long usbBaud = 115200; // Application protocol link, not the probe link.
constexpr unsigned long hc05DataBaud = 0; // Set the confirmed module data-mode UART baud.
constexpr int hc05RxPin = 2; // Existing planned wiring. Verify before enabling.
constexpr int hc05TxPin = 3;
constexpr unsigned long sampleIntervalMs = 400;
constexpr unsigned long maximumSessionMs = 35000;

constexpr unsigned long modbusBaud = 0;
constexpr unsigned long modbusResponseTimeoutMs = 0;
constexpr int modbusRxPin = -1;
constexpr int modbusTxPin = -1;
constexpr int modbusDirectionPin = -1;
constexpr bool modbusTransmitHigh = true; // Confirm DE/RE wiring against the transceiver.
#if BWC_MODBUS_HARDWARE_UART
constexpr uint8_t modbusHardwareFraming = SERIAL_8N1; // Set verified framing when using a hardware UART.
#endif

enum class Format : uint8_t { UInt16, Int16, UInt32, Int32, Float32 };
struct RegisterSpec {
  uint8_t slave;
  uint8_t function;
  uint16_t address; // Zero-based Modbus PDU address, not a 3xxxx/4xxxx display number.
  Format format;
  bool lowWordFirst;
  bool swapBytesInWord;
  float scale;
  float offset;
};

// Slave zero disables the entry. Units after applying engineering = raw * scale + offset.
// Configure all three entries from the probe documentation and calibration.
constexpr RegisterSpec ec {0, 0, 0, Format::UInt16, false, false, 1, 0};          // dS/m
constexpr RegisterSpec moisture {0, 0, 0, Format::UInt16, false, false, 1, 0};    // %
constexpr RegisterSpec temperature {0, 0, 0, Format::UInt16, false, false, 1, 0}; // °C
constexpr char ecMethod[] = ""; // Optional lower-case slug, e.g. bulk-soil-probe after verification.
constexpr char samplingProtocol[] = ""; // Optional verified method/depth/calibration group slug.
}
