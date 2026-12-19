import pytest
from starlette.responses import Response
from starlette.testclient import TestClient

from app.core.public_cors import APEX, PortalCORSMiddleware


async def endpoint(scope, receive, send):
    await Response(status_code=200)(scope, receive, send)


client = TestClient(PortalCORSMiddleware(endpoint, website_origin=APEX, allow_credentials=True,
                                        allow_origins=["https://app.cftradex.com"]))


@pytest.mark.parametrize("path", ["/public/pricing", "/public/home", "/public/features",
                                  "/public/how-it-works", "/api/legal/documents?locale=en",
                                  "/api/legal/documents/current-01", "/api/public/status", "/api/v1/public/track-record?series_id=x"])
def test_public_read(path):
    result = client.get(path, headers={"Origin": APEX})
    assert result.status_code == 200 and result.headers["access-control-allow-origin"] == APEX
    assert "access-control-allow-credentials" not in result.headers
    assert client.post(path, headers={"Origin": APEX}).status_code == 403
    for header in ("Authorization", "Cookie", "X-CSRF-Token"):
        assert client.get(path, headers={"Origin": APEX, header: "test"}).status_code == 403


@pytest.mark.parametrize("path", ["/public/track", "/public/session", "/public/pricing/intent"])
def test_website_preflight(path):
    headers = {"origin": APEX, "access-control-request-method": "POST",
               "access-control-request-headers": "content-type"}
    result = client.options(path, headers=headers)
    assert result.status_code == 200 and result.headers["access-control-allow-methods"] == "POST"
    assert "access-control-allow-credentials" not in result.headers
    assert client.post(path, headers={"origin": APEX}).status_code == 200
    headers["access-control-request-headers"] = "authorization"
    assert client.options(path, headers=headers).status_code == 400


def test_private_origins():
    for path in ("/api/v1/auth/csrf", "/api/v1/bots", "/public/pricing/private", "/api/legal/documents/current/private", "/api/legal/status"):
        assert client.get(path, headers={"origin": APEX}).status_code == 403
    for origin in ("https://www.cftradex.com", APEX + ".example.org", "null"):
        assert "access-control-allow-origin" not in client.get("/public/pricing", headers={"origin": origin}).headers
    app = client.get("/api/v1/auth/csrf", headers={"origin": "https://app.cftradex.com"})
    assert app.headers["access-control-allow-credentials"] == "true"
