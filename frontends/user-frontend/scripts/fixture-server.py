"""Loopback-only synthetic browser suite. No writes or forwarding. Requires the /review-api build."""
import argparse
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
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--workspace", action="store_true", help="Preview a synthetic workspace on loopback with all writes denied")
    args = parser.parse_args()
    port = 3001
    if args.workspace:
        port = 3002
        # The hint triggers a profile read against this fixture handler only.
        # No session cookie or access token is created.
        BrowserReview.banner = b"""<script>localStorage.setItem('cf_session','1')</script>
        <div style="background:#17284b;color:white;padding:8px;text-align:center">
          Synthetic workspace &middot; Read only &middot; No real account, trading or provider connections.
          Do not enter personal data. <a style="color:white;text-decoration:underline" href="/dashboard">Workspace</a>
        </div>"""
    print(f"Fixture review at http://127.0.0.1:{port}/dashboard", flush=True)
    ThreadingHTTPServer(("127.0.0.1",port),BrowserReview).serve_forever()
