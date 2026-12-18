#pragma once

#include "ModbusProbe.h"

namespace Telemetry {
#if BWC_ENABLE_HC05
static_assert(Config::hc05DataBaud > 0, "Set the confirmed HC-05 data baud.");
static_assert(Config::hc05RxPin != Config::hc05TxPin, "HC-05 UART pins must differ.");
static SoftwareSerial bluetooth(Config::hc05RxPin, Config::hc05TxPin);
#endif

struct CommandBuffer {
  char line[30];
  uint8_t length = 0;
  bool discarded = false;
};

struct Session {
  Stream *channel = nullptr;
  char id[17] = {};
  unsigned long started = 0;
  unsigned long sampled = 0;
  unsigned int sequence = 0;
};

static CommandBuffer usbCommands;
#if BWC_ENABLE_HC05
static CommandBuffer bluetoothCommands;
#endif
static Session session;

inline bool validId(const char *id) {
  if (strlen(id) != 16) return false;
  for (uint8_t index = 0; index < 16; ++index) {
    const char c = id[index];
    if (!((c >= '0' && c <= '9') || (c >= 'a' && c <= 'f'))) return false;
  }
  return true;
}

inline bool validSlug(const char *slug) {
  const size_t length = strlen(slug);
  if (!length || length > 40) return false;
  for (size_t index = 0; index < length; ++index) {
    const char c = slug[index];
    if (!((c >= '0' && c <= '9') || (c >= 'a' && c <= 'z') || c == '-')) return false;
  }
  return true;
}

inline void frame(Print &out, const __FlashStringHelper *type, const char *id) {
  out.print(F("{\"v\":1,\"type\":\""));
  out.print(type);
  out.print(F("\",\"id\":\""));
  out.print(id);
  out.print('"');
}

inline void error(Print &out, const char *id, const __FlashStringHelper *code) {
  frame(out, F("error"), id);
  out.print(F(",\"code\":\""));
  out.print(code);
  out.println(F("\"}"));
}

inline void ready(Print &out, const char *id) {
  frame(out, F("ready"), id);
  out.println('}');
}

inline void accept(Stream &channel, const char *command) {
  if (strncmp(command, "BWC1 ", 5) != 0) return;
  const char *id = command + 5;
  const bool stop = strncmp(id, "STOP ", 5) == 0;
  if (stop) id += 5;
  if (!validId(id)) return;

  if (stop) {
    if (session.channel == &channel && strcmp(session.id, id) == 0) session.channel = nullptr;
    return;
  }
  if (!Probe::configured()) {
    error(channel, id, F("unconfigured"));
    return;
  }
  if (session.channel && session.channel != &channel) {
    error(channel, id, F("busy"));
    return;
  }
  if (!session.channel || strcmp(session.id, id) != 0) {
    session.channel = &channel;
    strcpy(session.id, id);
    session.started = session.sampled = millis();
    session.sequence = 0;
  }
  ready(channel, id);
}

inline void consume(Stream &channel, CommandBuffer &buffer) {
  for (uint8_t count = 0; count < 48 && channel.available(); ++count) {
    const char c = char(channel.read());
    if (c == '\n') {
      if (!buffer.discarded) {
        buffer.line[buffer.length] = '\0';
        accept(channel, buffer.line);
      }
      buffer.length = 0;
      buffer.discarded = false;
    } else if (c != '\r' && !buffer.discarded) {
      if (buffer.length == sizeof(buffer.line) - 1) buffer.discarded = true;
      else buffer.line[buffer.length++] = c;
    }
  }
}

inline void emitSample() {
  SoilReading reading;
  const bool available = Probe::read(reading);
#if BWC_ENABLE_HC05
  bluetooth.listen(); // An Uno can listen to only one SoftwareSerial receiver at a time.
#endif
  Print &out = *session.channel;
  ++session.sequence;
  if (!available) {
    frame(out, F("invalid"), session.id);
    out.println('}');
    return;
  }

  frame(out, F("reading"), session.id);
  out.print(F(",\"seq\":")); out.print(session.sequence);
#if BWC_BENCH_FIXTURE
  out.print(F(",\"simulated\":true"));
#else
  out.print(F(",\"simulated\":false"));
  if (validSlug(Config::ecMethod)) {
    out.print(F(",\"ecMethod\":\"")); out.print(Config::ecMethod); out.print('"');
  }
  if (validSlug(Config::samplingProtocol)) {
    out.print(F(",\"protocol\":\"")); out.print(Config::samplingProtocol); out.print('"');
  }
#endif
  out.print(F(",\"ec\":")); out.print(reading.ec, 4);
  out.print(F(",\"moisture\":")); out.print(reading.moisture, 3);
  out.print(F(",\"temperature\":")); out.print(reading.temperature, 3);
  out.println('}');
}

inline void begin() {
  Serial.begin(Config::usbBaud);
  Probe::begin();
#if BWC_ENABLE_HC05
  bluetooth.begin(Config::hc05DataBaud);
  bluetooth.listen();
#endif
}

inline void poll() {
  if (session.channel && millis() - session.started >= Config::maximumSessionMs) session.channel = nullptr;
  consume(Serial, usbCommands);
#if BWC_ENABLE_HC05
  consume(bluetooth, bluetoothCommands);
#endif
  if (!session.channel || millis() - session.sampled < Config::sampleIntervalMs) return;
  emitSample();
  session.sampled = millis();
}
}
