"""Stage both linked Vercel projects for the accepted Git SHA before promoting either."""
import argparse
from html.parser import HTMLParser
import json
import os
import re
import time
from urllib.error import HTTPError
from urllib.request import HTTPRedirectHandler, Request, build_opener, urlopen

TEAM = "team_uHJL0LU40I2EAoL3QBpby5jf"
REPOSITORY = "CosmicforgeHealthnet/cosmicforge-bot"
REPO_ID = 1128569565
PORTALS = {
    "user": ("prj_tkaJhVdX0PwLh96FsXFKhVQSv6Bs", "app.cftradex.com"),
    "admin": ("prj_cLNF62jxJAet0c02SmaSojKh284F", "admin.cftradex.com"),
}


def request(url, token, body=None):
    data = json.dumps(body).encode() if body is not None else None
    req = Request(url, data, {"Content-Type": "application/json"})
    req.add_unredirected_header("Authorization", f"Bearer {token}")
    with urlopen(req, timeout=30) as response:
        return json.loads(response.read() or b"{}")


def vercel(path, body=None):
    delim = "&" if "?" in path else "?"
    return request(f"https://api.vercel.com{path}{delim}teamId={TEAM}", os.environ["VERCEL_TOKEN"], body)


def require_tip(sha):
    branch = request(f"https://api.github.com/repos/{REPOSITORY}/branches/main", os.environ["GH_TOKEN"])
    if branch["name"] != "main" or branch["commit"]["sha"] != sha:
        raise RuntimeError("Refusing to publish outside the current main revision")


def require_staging(portal, project):
    config = vercel(f"/v9/projects/{project}")
    link = config["link"]
    if (config["id"] != project or config["accountId"] != TEAM or config["autoAssignCustomDomains"] is not False
            or config["rootDirectory"] != f"frontends/{portal}-frontend"
            or config["name"] != f"cosmicforge-bot-{portal}" or link["type"] != "github"
            or link["productionBranch"] != "main" or str(link["repoId"]) != str(REPO_ID)):
        raise RuntimeError(f"Unexpected project, publishing policy or Git link for {portal}")


def wait_ready(project, deployment, sha):
    for _ in range(120):
        result = vercel(f"/v13/deployments/{deployment}?withGitRepoInfo=true")
        state = result["readyState"]
        if state == "READY":
            git = result["gitSource"]
            if (result["projectId"] != project or result["target"] != "production"
                    or git["type"] != "github" or str(git["repoId"]) != str(REPO_ID)
                    or git["sha"] != sha or result["autoAssignCustomDomains"] is not False):
                raise RuntimeError("Unexpected deployment source, target or alias policy")
            return
        if state not in {"INITIALIZING", "QUEUED", "BUILDING"}:
            raise RuntimeError(f"{deployment} ended in {state}")
        time.sleep(10)
    raise TimeoutError(deployment)


class EntryPoint(HTMLParser):
    def __init__(self):
        super().__init__()
        self.modules = []

    def handle_starttag(self, tag, attrs):
        source = dict(attrs)
        if tag == "script" and source.get("type") == "module" and source.get("src"):
            self.modules.append(source["src"])


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def asset(url, types, limit):
    # No credentials. Never follow an arbitrary asset URL or redirect from the page.
    with build_opener(NoRedirect).open(Request(url, headers={"Cache-Control": "no-cache"}), timeout=20) as result:
        if result.status != 200 or result.headers.get_content_type() not in types:
            raise RuntimeError("Unexpected portal response")
        raw = result.read(limit + 1)
        if not raw or len(raw) > limit:
            raise RuntimeError("Unexpected portal asset size")
        return raw


def check_portal(portal):
    domain = PORTALS[portal][1]
    origin = f"https://{domain}"
    page = EntryPoint()
    page.feed(asset(origin + "/", {"text/html"}, 256 * 1024).decode("utf-8"))
    if len(page.modules) != 1 or not re.fullmatch(r"/assets/[\w.-]+\.js", page.modules[0], re.ASCII):
        raise RuntimeError(f"Unrecognized entry module on {domain}")
    js = asset(origin + page.modules[0], {"text/javascript", "application/javascript"}, 16 * 1024 * 1024)
    user = b"https://api.cftradex.com"
    admin = b"https://admin-api.cftradex.com"
    def referenced(endpoint):
        return any(mark + endpoint + mark in js for mark in (b'"', b"'", b"`"))

    if portal == "admin":
        valid = referenced(admin + b"/admin-api") and user not in js
    else:
        valid = referenced(user) and admin not in js
    if not valid:
        raise RuntimeError(f"Incorrect API address on {domain}")
    print(f"Verified the entry module and production API on {domain}", flush=True)


def check_session_boundary(admin=False):
    # Positive admin-network checks must run on the trusted network, never from a public runner.
    origin = "https://admin.cftradex.com" if admin else "https://app.cftradex.com"
    base = "https://admin-api.cftradex.com" if admin else "https://api.cftradex.com"
    realm = "/api/v1/admin-auth" if admin else "/api/v1/auth"
    paths = [realm + "/me"]
    if admin:
        check_csrf(base + realm + "/csrf", origin)
        paths.append("/admin-api/api/admin/dashboard/stats")
    for path in paths:
        url = base + path
        try:
            with urlopen(Request(url, headers={"Origin": origin}), timeout=15):
                raise RuntimeError("Anonymous request unexpectedly succeeded")
        except HTTPError as exc:
            with exc:
                if (exc.url != url or exc.code != 401
                        or exc.headers.get("Access-Control-Allow-Origin") != origin
                        or exc.headers.get("Access-Control-Allow-Credentials") != "true"):
                    raise RuntimeError("Expected a credentialed CORS 401 for " + path) from exc


def check_csrf(url, origin):
    for method in ("GET", "OPTIONS"):
        headers = {"Origin": origin}
        if method == "OPTIONS":
            headers.update({"Access-Control-Request-Method": "GET",
                            "Access-Control-Request-Headers": "content-type,x-csrf-token"})
        with urlopen(Request(url, method=method, headers=headers), timeout=15) as result:
            if (result.url != url or result.status not in ((200, 204) if method == "OPTIONS" else (200,))
                    or result.headers.get("Access-Control-Allow-Origin") != origin
                    or result.headers.get("Access-Control-Allow-Credentials") != "true"
                    or (method == "GET" and json.load(result) != {"csrf_token": None})):
                raise RuntimeError("Gateway or credentialed CORS rejected")
            if method == "OPTIONS":
                methods = {v.strip() for v in result.headers.get("Access-Control-Allow-Methods", "").split(",")}
                allowed = {v.strip().lower() for v in result.headers.get("Access-Control-Allow-Headers", "").split(",")}
                if "GET" not in methods or not {"content-type", "x-csrf-token"} <= allowed:
                    raise RuntimeError("Preflight does not allow the portal request")


def check_gateway():
    # The GitHub runner must be outside the office/VPN allowlist.
    url = "https://api.cftradex.com/api/v1/auth/csrf"
    check_csrf(url, "https://app.cftradex.com")
    check_session_boundary()
    # Both origins are trusted by the shared authentication process. The gateway
    # must still enforce their separation before either portal gets published.
    for url, expected, headers in (
        (url, 403, {"Origin": "https://admin.cftradex.com"}),
        ("https://api.cftradex.com/api/v1/admin-auth/csrf", 404, {}),
        ("https://admin-api.cftradex.com/api/v1/admin-auth/csrf", 403, {}),
    ):
        try:
            with urlopen(Request(url, headers=headers), timeout=15):
                raise RuntimeError("Unexpected cross-portal access")
        except HTTPError as exc:
            if exc.code != expected or exc.url != url:
                raise RuntimeError("Unexpected gateway denial") from exc


def publish(sha):
    if not re.fullmatch("[0-9a-f]{40}", sha):
        raise ValueError("Invalid commit")
    require_tip(sha)
    check_gateway()
    for portal, (project, _) in PORTALS.items():
        require_staging(portal, project)
    staged = {}
    for portal, (project, domain) in PORTALS.items():
        result = vercel("/v13/deployments?forceNew=1", {
            "name": f"cosmicforge-bot-{portal}", "project": project, "target": "production",
            "gitSource": {"type": "github", "repoId": REPO_ID, "ref": "main", "sha": sha},
            # Only this explicit build may proceed while automatic Git builds are ignored.
            "projectSettings": {"commandForIgnoringBuildStep": "exit 1"},
        })
        staged[project] = (result["id"], domain)
    for project, (deployment, _) in staged.items():
        wait_ready(project, deployment, sha)
    require_tip(sha)
    check_gateway()
    for project, (deployment, domain) in staged.items():
        require_tip(sha)
        vercel(f"/v10/projects/{project}/promote/{deployment}", {})
        for _ in range(60):
            try:
                result = vercel(f"/v13/deployments/{domain}")
            except HTTPError as exc:
                if exc.code != 404:
                    raise
                result = {"id": None}
            if result["id"] == deployment and result["readyState"] == "READY":
                print(f"https://{domain} now serves {deployment} at {sha}", flush=True)
                break
            time.sleep(5)
        else:
            raise TimeoutError(f"Promotion unconfirmed for {domain}")

    check_gateway()
    for portal in PORTALS:
        check_portal(portal)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--check-public", action="store_true", help="Read-only checks from outside the admin ACL")
    mode.add_argument("--check-admin", action="store_true", help="Read-only checks from the approved admin network")
    mode.add_argument("--publish", action="store_true", help="Only for the gated deployment job")
    args = parser.parse_args()
    if args.publish:
        publish(os.environ["GITHUB_SHA"])
    else:
        try:
            if args.check_public:
                for name in PORTALS:
                    check_portal(name)
                check_gateway()
            else:
                check_session_boundary(admin=True)
        except HTTPError as exc:
            raise SystemExit(f"Acceptance blocked by HTTP {exc.code} on a required API or portal route") from None
        except (OSError, ValueError, RuntimeError) as exc:
            raise SystemExit(f"Acceptance blocked: {type(exc).__name__}") from None
        print("Anonymous checks passed. Authenticated acceptance is separate.")
