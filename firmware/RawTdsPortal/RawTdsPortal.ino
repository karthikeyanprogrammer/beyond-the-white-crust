#include <SoftwareSerial.h>

// Raw ADC stream for the current portal. All conversion happens in the browser.
constexpr uint8_t sensorPin = A0;
constexpr uint8_t bluetoothRx = 2;
constexpr uint8_t bluetoothTx = 3;
constexpr unsigned long baud = 9600;
constexpr unsigned long intervalMs = 250;
SoftwareSerial bluetooth(bluetoothRx, bluetoothTx);

void setup() {
  Serial.begin(baud);
  bluetooth.begin(baud);
}

void loop() {
  const int reading = analogRead(sensorPin);
  Serial.println(reading);
  bluetooth.println(reading);
  delay(intervalMs);
}