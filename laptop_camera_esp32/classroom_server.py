import http.server
import json
import sys
import threading
import time
import webbrowser
from pathlib import Path

import serial

args = [a for a in sys.argv[1:] if not a.startswith("--")]
SERIAL_PORT = args[0] if args else "COM16"
OPEN_BROWSER = "--no-browser" not in sys.argv
HTTP_PORT = 8000
FRAME_BYTES = 96 * 96 * 3
PAGE = Path(__file__).with_name("classroom.html")

lock = threading.Lock()
latest_frame = None
frame_time = 0.0
received_at = 0.0
state = {"status": "waiting", "message": "", "port": SERIAL_PORT, "on": False, "score": None,
         "off_in_ms": 0, "id": 0, "history": [], "cycle_ms": None}


def wait_for(esp, prefix):
    while True:
        line = esp.readline().decode(errors="ignore").strip()
        if not line:
            raise RuntimeError("The ESP32 stopped replying. Check the USB cable, then restart the program.")
        if line.startswith(prefix):
            return line


# Sends the newest browser frame to the ESP32 and stores its decision, one frame at a time.
def talk_to_esp32():
    global received_at
    try:
        esp = serial.Serial()
        esp.port, esp.baudrate, esp.timeout = SERIAL_PORT, 921600, 10
        esp.dtr = esp.rts = False  # keep the ESP32 from resetting when the port opens
        try:
            esp.open()
        except serial.SerialException:
            raise RuntimeError(f"Can't open {SERIAL_PORT}. Close any serial monitor using it and check the USB cable.")
        esp.reset_input_buffer()
        last = None
        while True:
            wait_for(esp, "READY")
            with lock:
                frame = latest_frame if time.time() - frame_time < 2 else None
            if frame is None:  # no fresh frame from the browser: the ESP32 treats the room as empty
                continue
            esp.write(b"FRM" + frame)
            _, score, _, relay, _, off_in_ms = wait_for(esp, "SCORE").split()
            now = time.time()
            with lock:
                state.update(status="ok", on=relay == "ON", score=float(score), off_in_ms=int(off_in_ms),
                             id=state["id"] + 1,
                             cycle_ms=int((now - last) * 1000) if last and now - last < 10 else state["cycle_ms"],
                             history=(state["history"] + [float(score)])[-30:])
                received_at = now
            last = now
            print(time.strftime("%H:%M:%S"), f"score {score}  lights and fans {relay}", flush=True)
    except Exception as e:
        with lock:
            state.update(status="error", message=str(e))
        print(e, flush=True)


class Handler(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path == "/":
            self.reply(200, "text/html; charset=utf-8", PAGE.read_bytes())
        elif self.path == "/state":
            with lock:
                body = dict(state, age_ms=int((time.time() - received_at) * 1000))
            self.reply(200, "application/json", json.dumps(body).encode())
        else:
            self.reply(404, "text/plain", b"Not found")

    def do_POST(self):
        global latest_frame, frame_time
        if self.path != "/frame":
            return self.reply(404, "text/plain", b"Not found")
        data = self.rfile.read(int(self.headers.get("Content-Length", 0)))
        if len(data) != FRAME_BYTES:
            return self.reply(400, "text/plain", b"Expected a 96x96 RGB frame")
        with lock:
            latest_frame, frame_time = data, time.time()
        self.reply(204, "text/plain", b"")

    def reply(self, code, content_type, body):
        self.send_response(code)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *args):
        pass


threading.Thread(target=talk_to_esp32, daemon=True).start()
server = http.server.ThreadingHTTPServer(("127.0.0.1", HTTP_PORT), Handler)
url = f"http://127.0.0.1:{HTTP_PORT}/"
print(f"Classroom simulation running at {url}  (Ctrl+C to stop)", flush=True)
if OPEN_BROWSER:
    webbrowser.open(url)
try:
    server.serve_forever()
except KeyboardInterrupt:
    pass
