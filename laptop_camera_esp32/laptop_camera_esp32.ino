#include <TensorFlowLite_ESP32.h>
#include "tensorflow/lite/micro/micro_error_reporter.h"
#include "tensorflow/lite/micro/micro_interpreter.h"
#include "tensorflow/lite/micro/micro_mutable_op_resolver.h"
#include "tensorflow/lite/schema/schema_generated.h"
#include "model_data.h"

const int RELAY_PIN = 13;  // active-low: LOW switches the relay on
const float PERSON_THRESHOLD = 0.6;
const unsigned long GRACE_MS = 5UL * 1000;

const int FRAME_BYTES = 96 * 96 * 3;  // RGB frame sent by the laptop
const int ARENA_SIZE = 104 * 1024;

tflite::MicroErrorReporter error_reporter;
tflite::MicroMutableOpResolver<5> resolver;
tflite::MicroInterpreter *interpreter;
TfLiteTensor *input;
TfLiteTensor *output;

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

void halt(const char *msg) {
  Serial.println(msg);
  while (true) delay(1000);
}

void initModel() {
  resolver.AddConv2D();
  resolver.AddDepthwiseConv2D();
  resolver.AddMean();
  resolver.AddFullyConnected();
  resolver.AddSoftmax();

  uint8_t *arena = (uint8_t *)heap_caps_malloc(ARENA_SIZE, MALLOC_CAP_INTERNAL);
  if (!arena) halt("Arena allocation failed");
  interpreter = new tflite::MicroInterpreter(
    tflite::GetModel(model_data), resolver, arena, ARENA_SIZE, &error_reporter);
  if (interpreter->AllocateTensors() != kTfLiteOk) halt("AllocateTensors failed");
  input = interpreter->input(0);
  output = interpreter->output(0);
}

// Asks the laptop for a frame, reads it into the model input and quantizes it in place.
bool receiveFrame() {
  Serial.println("READY");
  if (!Serial.find((char *)"FRM")) return false;
  if (Serial.readBytes(input->data.uint8, FRAME_BYTES) != FRAME_BYTES) return false;
  for (int i = 0; i < FRAME_BYTES; i++) {
    float real = input->data.uint8[i] / 127.5f - 1;
    input->data.int8[i] = constrain(lroundf(real / input->params.scale) + input->params.zero_point, -128, 127);
  }
  return true;
}

void setup() {
  digitalWrite(RELAY_PIN, HIGH);
  pinMode(RELAY_PIN, OUTPUT);
  Serial.setRxBufferSize(4096);
  Serial.begin(921600);
  Serial.setTimeout(1000);
  initModel();
}

void loop() {
  bool gotFrame = receiveFrame();
  float score = 0;
  if (gotFrame && interpreter->Invoke() == kTfLiteOk) {
    score = (output->data.int8[1] - output->params.zero_point) * output->params.scale;
  }
  unsigned long now = millis();
  bool on = relayShouldBeOn(score >= PERSON_THRESHOLD, now);
  digitalWrite(RELAY_PIN, on ? LOW : HIGH);
  unsigned long offInMs = on ? GRACE_MS - (now - lastSeenMs) : 0;
  if (gotFrame) Serial.printf("SCORE %.2f relay %s off_in_ms %lu\n", score, on ? "ON" : "OFF", offInMs);
}
