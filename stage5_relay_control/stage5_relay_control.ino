#include <TensorFlowLite_ESP32.h>
#include "esp_camera.h"
#include "tensorflow/lite/micro/micro_error_reporter.h"
#include "tensorflow/lite/micro/micro_interpreter.h"
#include "tensorflow/lite/micro/micro_mutable_op_resolver.h"
#include "tensorflow/lite/schema/schema_generated.h"
#include "model_data.h"

// AI Thinker ESP32-CAM
#define PWDN_GPIO_NUM  32
#define RESET_GPIO_NUM -1
#define XCLK_GPIO_NUM   0
#define SIOD_GPIO_NUM  26
#define SIOC_GPIO_NUM  27
#define Y9_GPIO_NUM    35
#define Y8_GPIO_NUM    34
#define Y7_GPIO_NUM    39
#define Y6_GPIO_NUM    36
#define Y5_GPIO_NUM    21
#define Y4_GPIO_NUM    19
#define Y3_GPIO_NUM    18
#define Y2_GPIO_NUM     5
#define VSYNC_GPIO_NUM 25
#define HREF_GPIO_NUM  23
#define PCLK_GPIO_NUM  22

const int RELAY_PIN = 13;  // active-low: LOW switches the relay on
const float PERSON_THRESHOLD = 0.6;
const unsigned long GRACE_MS = 2UL * 60 * 1000;

const int IMG = 96;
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

void initCamera() {
  camera_config_t config = {};
  config.ledc_channel = LEDC_CHANNEL_0;
  config.ledc_timer = LEDC_TIMER_0;
  config.pin_d0 = Y2_GPIO_NUM;
  config.pin_d1 = Y3_GPIO_NUM;
  config.pin_d2 = Y4_GPIO_NUM;
  config.pin_d3 = Y5_GPIO_NUM;
  config.pin_d4 = Y6_GPIO_NUM;
  config.pin_d5 = Y7_GPIO_NUM;
  config.pin_d6 = Y8_GPIO_NUM;
  config.pin_d7 = Y9_GPIO_NUM;
  config.pin_xclk = XCLK_GPIO_NUM;
  config.pin_pclk = PCLK_GPIO_NUM;
  config.pin_vsync = VSYNC_GPIO_NUM;
  config.pin_href = HREF_GPIO_NUM;
  config.pin_sccb_sda = SIOD_GPIO_NUM;
  config.pin_sccb_scl = SIOC_GPIO_NUM;
  config.pin_pwdn = PWDN_GPIO_NUM;
  config.pin_reset = RESET_GPIO_NUM;
  config.xclk_freq_hz = 20000000;
  config.pixel_format = PIXFORMAT_GRAYSCALE;
  config.frame_size = FRAMESIZE_QVGA;
  config.fb_count = 2;
  config.fb_location = CAMERA_FB_IN_PSRAM;
  config.grab_mode = CAMERA_GRAB_LATEST;
  if (esp_camera_init(&config) != ESP_OK) halt("Camera init failed");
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

// Resizes a grayscale frame to 96x96 and quantizes it into the model input.
void fillInput(const camera_fb_t *fb) {
  float scale = input->params.scale;
  int zero = input->params.zero_point;
  int8_t *dst = input->data.int8;
  for (int y = 0; y < IMG; y++) {
    for (int x = 0; x < IMG; x++) {
      // Bit 6 is masked because this board's camera line D6 is dead; the model is trained the same way
      uint8_t gray = fb->buf[(y * fb->height / IMG) * fb->width + x * fb->width / IMG] & 0xBF;
      int8_t q = constrain(lroundf((gray / 127.5f - 1) / scale) + zero, -128, 127);
      *dst++ = q;
      *dst++ = q;
      *dst++ = q;
    }
  }
}

// Returns the person score in 0..1, or -1 if capture or inference failed.
float personScore() {
  camera_fb_t *fb = esp_camera_fb_get();
  if (!fb) return -1;
  fillInput(fb);
  esp_camera_fb_return(fb);
  if (interpreter->Invoke() != kTfLiteOk) return -1;
  return (output->data.int8[1] - output->params.zero_point) * output->params.scale;
}

void setup() {
  digitalWrite(RELAY_PIN, HIGH);
  pinMode(RELAY_PIN, OUTPUT);
  Serial.begin(115200);
  delay(1000);
  initCamera();
  initModel();
}

void loop() {
  float score = personScore();
  bool on = relayShouldBeOn(score >= PERSON_THRESHOLD, millis());
  digitalWrite(RELAY_PIN, on ? LOW : HIGH);
  Serial.printf("Person score: %.2f  relay %s\n", score, on ? "ON" : "OFF");
}
