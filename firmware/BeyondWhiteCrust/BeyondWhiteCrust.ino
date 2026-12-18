#include "Telemetry.h"

void setup() {
  Telemetry::begin();
}

void loop() {
  Telemetry::poll();
}
