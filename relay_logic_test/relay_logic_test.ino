const unsigned long GRACE_MS = 2UL * 60 * 1000;
bool personSeen = false;
unsigned long lastSeenMs = 0;

// Relay is on from the first detection until GRACE_MS after the last one.
bool relayShouldBeOn(bool personNow, unsigned long nowMs) {
  if (personNow) {
    personSeen = true;
    lastSeenMs = nowMs;
  }
  return personSeen && nowMs - lastSeenMs < GRACE_MS;
}

void check(bool person, unsigned long t, bool expected) {
  bool got = relayShouldBeOn(person, t);
  Serial.printf("%s  t=%lu person=%d -> relay %s\n", got == expected ? "PASS" : "FAIL", t, person, got ? "ON" : "OFF");
}

void setup() {
  Serial.begin(115200);
  delay(3000);
  Serial.println("BEGIN");
  check(false, 0, false);
  check(true, 5000, true);
  check(false, 10000, true);
  check(false, 124999, true);
  check(false, 125000, false);
  check(true, 130000, true);
  check(false, 249999, true);
  check(false, 250000, false);
  check(true, 4294967040UL, true);
  check(false, 4294967040UL + 60000, true);
  check(false, 4294967040UL + 119999, true);
  check(false, 4294967040UL + 120000, false);
  Serial.println("END");
}

void loop() {}
