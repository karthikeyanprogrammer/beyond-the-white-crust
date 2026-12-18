#pragma once

#include <Arduino.h>
#include <SoftwareSerial.h>
#include <math.h>
#include <string.h>
#include "ProbeConfig.h"

struct SoilReading {
  float ec;
  float moisture;
  float temperature;
};

namespace Probe {
#if BWC_ENABLE_MODBUS
static_assert(Config::modbusBaud > 0 && Config::modbusResponseTimeoutMs > 0, "Set the verified Modbus baud and timeout.");
static_assert(Config::modbusDirectionPin >= 0, "Set the verified RS-485 direction pin.");
#if BWC_MODBUS_HARDWARE_UART
#if !defined(HAVE_HWSERIAL1)
#error "Hardware Modbus needs a board with Serial1. The Uno only has the USB hardware UART."
#endif
static HardwareSerial &bus = Serial1;
#else
static_assert(Config::modbusRxPin >= 0 && Config::modbusTxPin >= 0
  && Config::modbusRxPin != Config::modbusTxPin, "Set distinct software UART pins for Modbus.");
static SoftwareSerial bus(Config::modbusRxPin, Config::modbusTxPin); // SoftwareSerial uses 8N1.
#endif

inline uint16_t crc16(const uint8_t *bytes, uint8_t length) {
  uint16_t crc = 0xffff;
  while (length--) {
    crc ^= *bytes++;
    for (uint8_t bit = 0; bit < 8; ++bit) crc = (crc & 1) ? (crc >> 1) ^ 0xa001 : crc >> 1;
  }
  return crc;
}

inline uint8_t wordCount(Config::Format format) {
  return format == Config::Format::UInt16 || format == Config::Format::Int16 ? 1 : 2;
}

inline bool validSpec(const Config::RegisterSpec &spec) {
  return spec.slave >= 1 && spec.slave <= 247 && (spec.function == 3 || spec.function == 4)
    && uint32_t(spec.address) + wordCount(spec.format) <= 65536UL && isfinite(spec.scale)
    && spec.scale != 0 && isfinite(spec.offset);
}

inline void direction(bool writing) {
  digitalWrite(Config::modbusDirectionPin, writing == Config::modbusTransmitHigh ? HIGH : LOW);
}

inline void quietInterval() {
  const unsigned long baud = Config::modbusBaud;
  const unsigned long micros = baud > 19200UL ? 1750UL : (38500000UL + baud - 1) / baud;
  delay(micros / 1000);
  delayMicroseconds(micros % 1000);
}

inline uint16_t word(const uint8_t *bytes, bool swap) {
  return (uint16_t(bytes[swap ? 1 : 0]) << 8) | bytes[swap ? 0 : 1];
}

inline bool readValue(const Config::RegisterSpec &spec, float &value) {
  const uint8_t count = wordCount(spec.format);
  uint8_t request[] = {spec.slave, spec.function, uint8_t(spec.address >> 8), uint8_t(spec.address),
    0, count, 0, 0};
  const uint16_t outgoingCrc = crc16(request, 6);
  request[6] = uint8_t(outgoingCrc);
  request[7] = uint8_t(outgoingCrc >> 8);
#if !BWC_MODBUS_HARDWARE_UART
  bus.listen();
#endif
  while (bus.available()) bus.read();
  quietInterval();
  direction(true);
  for (uint8_t byte : request) bus.write(byte);
#if BWC_MODBUS_HARDWARE_UART
  bus.flush();
#endif
  direction(false);

  uint8_t response[9];
  uint8_t expected = 5 + count * 2;
  uint8_t received = 0;
  const unsigned long started = millis();
  while (received < expected && millis() - started < Config::modbusResponseTimeoutMs) {
    const int byte = bus.read();
    if (byte < 0) continue;
    response[received++] = uint8_t(byte);
    if (received == 2 && (response[1] & 0x80)) expected = 5;
  }
  if (received != expected || response[0] != spec.slave || response[1] != spec.function
    || response[2] != count * 2 || crc16(response, expected - 2)
      != (uint16_t(response[expected - 2]) | (uint16_t(response[expected - 1]) << 8))) return false;

  const uint16_t first = word(response + 3, spec.swapBytesInWord);
  const uint16_t second = count == 2 ? word(response + 5, spec.swapBytesInWord) : 0;
  const uint32_t combined = spec.lowWordFirst ? (uint32_t(second) << 16) | first : (uint32_t(first) << 16) | second;
  float raw;
  switch (spec.format) {
    case Config::Format::UInt16: raw = first; break;
    case Config::Format::Int16: raw = int16_t(first); break;
    case Config::Format::UInt32: raw = combined; break;
    case Config::Format::Int32: raw = int32_t(combined); break;
    case Config::Format::Float32:
      static_assert(sizeof(float) == sizeof(uint32_t), "The probe float format requires 32-bit float.");
      memcpy(&raw, &combined, sizeof(raw));
      break;
    default: return false;
  }
  value = raw * spec.scale + spec.offset;
  return isfinite(value);
}
#endif

inline void begin() {
#if BWC_ENABLE_MODBUS
  pinMode(Config::modbusDirectionPin, OUTPUT);
  direction(false);
#if BWC_MODBUS_HARDWARE_UART
  bus.begin(Config::modbusBaud, Config::modbusHardwareFraming);
#else
  bus.begin(Config::modbusBaud);
#endif
#endif
}

inline bool configured() {
#if BWC_BENCH_FIXTURE
  return true;
#elif BWC_ENABLE_MODBUS
  return validSpec(Config::ec) && validSpec(Config::moisture)
    && validSpec(Config::temperature);
#else
  return false;
#endif
}

inline bool read(SoilReading &reading) {
#if BWC_BENCH_FIXTURE
  reading = {1.2f, 27.0f, 25.0f};
  return true;
#elif BWC_ENABLE_MODBUS
  return readValue(Config::ec, reading.ec)
    && readValue(Config::moisture, reading.moisture) && readValue(Config::temperature, reading.temperature)
    && reading.ec >= 0
    && reading.moisture >= 0 && reading.moisture <= 100 && reading.temperature >= -273.15f;
#else
  (void)reading;
  return false;
#endif
}
}
