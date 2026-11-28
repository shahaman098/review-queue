"""Serve Review Queue and the optional local note intake on loopback."""

import argparse
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
from urllib.error import URLError

from intake import draft

HERE = Path(__file__).resolve().parent
ASSETS = {"/", "/index.html", "/app.mjs", "/planner.mjs", "/style.css"}
MAX_REQUEST = 12000


class ReviewQueueHandler(SimpleHTTPRequestHandler):
    def end_headers(self):
        if self.path in {"/", "/index.html"}:
            self.send_header("X-Review-Queue-Intake", "local")
        super().end_headers()

    def reply(self, status, body):
        payload = json.dumps(body).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(payload)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(payload)

    def do_GET(self):
        if self.path == "/api/draft":
            self.reply(200, {"localDraft": True})
        elif self.path in ASSETS:
            super().do_GET()
        else:
            self.send_error(404)

    def do_HEAD(self):
        if self.path in ASSETS:
            super().do_HEAD()
        else:
            self.send_error(404)

    def do_POST(self):
        if self.path != "/api/draft":
            self.reply(404, {"error": "Unknown action."})
            return
        origin = self.headers.get("Origin")
        if origin and origin != f"http://127.0.0.1:{self.server.server_port}":
            self.reply(403, {"error": "Open Review Queue on its local address."})
            return
        if self.headers.get_content_type() != "application/json":
            self.reply(415, {"error": "Send the note as JSON."})
            return
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if not 1 <= length <= MAX_REQUEST:
                raise ValueError("The note request is too large or empty.")
            request = json.loads(self.rfile.read(length))
            if not isinstance(request, dict):
                raise ValueError("Send a JSON object containing the note.")
            result = draft(request.get("note"))
        except json.JSONDecodeError:
            self.reply(400, {"error": "The request or local draft was invalid."})
        except ValueError as error:
            self.reply(422, {"error": str(error)})
        except (URLError, TimeoutError):
            self.reply(503, {"error": "The local model is unavailable. You can still add the task manually."})
        else:
            self.reply(200, result)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=8792)
    args = parser.parse_args()
    serve = partial(ReviewQueueHandler, directory=str(HERE))
    with ThreadingHTTPServer(("127.0.0.1", args.port), serve) as server:
        print(f"Review Queue on http://127.0.0.1:{server.server_port}", flush=True)
        server.serve_forever()
