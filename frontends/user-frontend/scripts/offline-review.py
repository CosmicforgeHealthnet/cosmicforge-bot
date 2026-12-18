"""Loopback-only static review for VITE_API_BASE=/review-api builds. No proxy or write operations."""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit
import mimetypes

ROOT = (Path(__file__).resolve().parents[1] / "dist").resolve()
PRIVATE = {"dashboard", "login", "register", "verify-email", "forgot-password", "reset-password",
           "onboarding", "setup-2fa", "welcome", "payment"}


class Review(BaseHTTPRequestHandler):
    banner = b'<div style="background:#17284b;color:white;padding:6px;text-align:center">Offline review &middot; No account access or trading. Do not enter personal data.</div>'

    def log_message(self, *_):
        pass

    def do_GET(self):
        path = urlsplit(self.path).path.lstrip("/")
        if path.startswith("review-api"):
            return self.send_error(503, "Offline review")
        if path.endswith("/"):
            self.send_response(308)
            self.send_header("Location", "/" + path.rstrip("/"))
            self.end_headers()
            return
        target = (ROOT / (path or "index")).resolve()
        if ROOT not in target.parents:
            return self.send_error(404)
        if path.split("/")[0] in PRIVATE:
            target = ROOT / "account.html"
        elif not target.suffix:
            target = target.with_suffix(".html")
        status = 200
        if not target.is_file():
            target, status = ROOT / "404.html", 404
        content = target.read_bytes()
        if target.suffix == ".html":
            content = content.replace(b"<body>", b"<body>" + self.banner)
        self.send_response(status)
        self.send_header("Content-Type", mimetypes.guess_type(target.name)[0] or "application/octet-stream")
        self.send_header("Content-Security-Policy", "connect-src 'self'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'; img-src 'self' data:; script-src 'self' 'unsafe-inline'")
        self.send_header("Content-Length", str(len(content)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Robots-Tag", "noindex")
        self.end_headers()
        self.wfile.write(content)


if __name__ == "__main__":
    if not (ROOT / "account.html").is_file() or not any(b"/review-api" in f.read_bytes() for f in ROOT.glob("assets/*.js")):
        raise SystemExit("Build with VITE_API_BASE=/review-api first")
    print("Offline review at http://127.0.0.1:3000", flush=True)
    ThreadingHTTPServer(("127.0.0.1", 3000), Review).serve_forever()
