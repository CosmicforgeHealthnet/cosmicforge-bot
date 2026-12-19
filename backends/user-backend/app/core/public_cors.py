"""Keep the marketing site outside the credentialed portal CORS policy."""
import re

from starlette.datastructures import Headers
from starlette.middleware.cors import CORSMiddleware
from starlette.responses import Response

APEX = "https://cftradex.com"
READ = {"/public/home", "/public/features", "/public/how-it-works", "/public/pricing",
        "/api/public/status", "/api/legal/documents", "/api/v1/public/track-record"}
DOCUMENT_VERSION = re.compile(r"/api/legal/documents/[A-Za-z0-9_-]{1,128}")
WRITE = {"/public/session", "/public/track", "/public/pricing/intent"}


class PortalCORSMiddleware(CORSMiddleware):
    def __init__(self, app, *, website_origin, **kwargs):
        super().__init__(app, **kwargs)
        if website_origin and website_origin != APEX:
            raise ValueError("Invalid public website origin")
        self.enabled = bool(website_origin)
        self.public = {
            method: CORSMiddleware(app, allow_origins=[APEX], allow_methods=[method],
                                   allow_headers=["Content-Type"], allow_credentials=False)
            for method in ("GET", "POST")
        }

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            return await super().__call__(scope, receive, send)
        headers = Headers(scope=scope)
        origins = headers.getlist("origin")
        if not origins or (len(origins) == 1 and origins[0] != APEX):
            return await super().__call__(scope, receive, send)
        path = scope["path"]
        method = "GET" if (path in READ or DOCUMENT_VERSION.fullmatch(path)) else "POST" if path in WRITE else None
        if (not self.enabled or origins != [APEX] or not method
                or scope["method"] not in (method, "OPTIONS")
                or (scope["method"] == "OPTIONS" and headers.get("access-control-request-method") != method)
                or any(name in headers for name in ("authorization", "cookie", "x-csrf-token"))):
            return await Response(status_code=403)(scope, receive, send)
        return await self.public[method](scope, receive, send)
