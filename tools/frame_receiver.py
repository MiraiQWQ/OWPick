"""Local receiver for video frames captured in the browser.

POST http://127.0.0.1:8765/save?name=<file>.png  (body: raw PNG bytes)
Writes into E:\\OWPick\\train_shots\\_raw\\ . Only [A-Za-z0-9_.-] names ending in .png accepted.
"""
import os
import re
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse, parse_qs

OUT = r"E:\OWPick\train_shots\_raw"
os.makedirs(OUT, exist_ok=True)
NAME_RE = re.compile(r"^[A-Za-z0-9_.-]{1,80}\.png$")


class H(BaseHTTPRequestHandler):
    def _cors(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "*")
        self.send_header("Access-Control-Allow-Private-Network", "true")

    def do_OPTIONS(self):
        self.send_response(204)
        self._cors()
        self.end_headers()

    def do_POST(self):
        q = parse_qs(urlparse(self.path).query)
        name = (q.get("name") or [""])[0]
        n = int(self.headers.get("Content-Length", "0"))
        data = self.rfile.read(n)
        if not NAME_RE.match(name) or not data.startswith(b"\x89PNG"):
            self.send_response(400)
            self._cors()
            self.end_headers()
            self.wfile.write(b"bad name or not png")
            return
        path = os.path.join(OUT, name)
        with open(path, "wb") as f:
            f.write(data)
        self.send_response(200)
        self._cors()
        self.end_headers()
        self.wfile.write(f"saved {path} {len(data)} bytes".encode())


if __name__ == "__main__":
    ThreadingHTTPServer(("127.0.0.1", 8765), H).serve_forever()
