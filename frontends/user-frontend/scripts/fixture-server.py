"""Loopback-only synthetic browser suite. No writes or forwarding. Requires the /review-api build."""
import json
import runpy
from pathlib import Path
from http.server import ThreadingHTTPServer
from urllib.parse import urlsplit

here = Path(__file__).parent
checks = runpy.run_path(str(here/"check-workspace.py"))
server = runpy.run_path(str(here/"offline-review.py"))
fixtures = checks["fixtures"]


class BrowserReview(server["Review"]):
    def do_GET(self):
        path = urlsplit(self.path).path
        if not path.startswith("/review-api/"):
            return super().do_GET()
        for suffix, data in fixtures.items():
            if path.endswith(suffix):
                content = json.dumps(data).encode()
                self.send_response(200)
                self.send_header("Content-Type","application/json")
                self.send_header("Cache-Control","no-store")
                self.send_header("Content-Length",str(len(content)))
                self.end_headers()
                self.wfile.write(content)
                return
        self.send_error(503, "Offline fixture")


if __name__=="__main__":
    if not any(b"/review-api" in f.read_bytes() for f in server["ROOT"].glob("assets/*.js")):
        raise SystemExit("Require the isolated /review-api build")
    ThreadingHTTPServer(("127.0.0.1",3001),BrowserReview).serve_forever()
