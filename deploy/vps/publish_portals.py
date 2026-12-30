"""Stage all three Vercel projects for the accepted SHA before any promotion."""
import argparse
from html.parser import HTMLParser
import json
import os
import re
import time
from urllib.error import HTTPError
from urllib.parse import urlencode
from urllib.request import HTTPRedirectHandler, Request, build_opener, urlopen

TEAM = "team_uHJL0LU40I2EAoL3QBpby5jf"
REPOSITORY = "CosmicforgeHealthnet/cosmicforge-bot"
REPO_ID = 1128569565
PORTALS = {
    "user": ("prj_tkaJhVdX0PwLh96FsXFKhVQSv6Bs", "app.cftradex.com"),
    "admin": ("prj_cLNF62jxJAet0c02SmaSojKh284F", "admin.cftradex.com"),
}


def request(url, token, body=None, method=None):
    data = json.dumps(body).encode() if body is not None else None
    req = Request(url, data, {"Content-Type": "application/json"}, method=method)
    req.add_unredirected_header("Authorization", f"Bearer {token}")
    with urlopen(req, timeout=30) as response:
        return json.loads(response.read() or b"{}")


def vercel(path, body=None, method=None):
    delim = "&" if "?" in path else "?"
    try:
        return request(f"https://api.vercel.com{path}{delim}teamId={TEAM}", os.environ["VERCEL_TOKEN"], body, method)
    except HTTPError as exc:
        if exc.code in (401, 403):
            verb = method or ("GET" if body is None else "POST")
            raise RuntimeError(f"Vercel denied {verb} {path} (HTTP {exc.code}). Check team access for CFTRADEX_VERCEL_TOKEN") from None
        raise


def require_tip(sha):
    branch = request(f"https://api.github.com/repos/{REPOSITORY}/branches/main", os.environ["GH_TOKEN"])
    if branch["name"] != "main" or branch["commit"]["sha"] != sha:
        raise RuntimeError("Refusing to publish outside the current main revision")


def require_staging(portal, project):
    config = vercel(f"/v9/projects/{project}")
    if portal == "website" and (config.get("sourceFilesOutsideRootDirectory") is not True
            or config.get("commandForIgnoringBuildStep") != "exit 0"):
        raise RuntimeError("Website must use shared sources and ignore automatic builds")
    link = config["link"]
    if (config["id"] != project or config["accountId"] != TEAM or config["autoAssignCustomDomains"] is not False
            or config["rootDirectory"] != f"frontends/{portal}-frontend"
            or config["name"] != f"cosmicforge-bot-{portal}" or link["type"] != "github"
            or link["productionBranch"] != "main" or str(link["repoId"]) != str(REPO_ID)):
        raise RuntimeError(f"Unexpected project, publishing policy or Git link for {portal}")


def is_ready_release(result, project, deployment, sha):
    git = result.get("gitSource") or {}
    return (result.get("readyState") == "READY" and result.get("id") == deployment
            and result.get("projectId") == project and result.get("target") == "production"
            and git.get("type") == "github" and str(git.get("repoId")) == str(REPO_ID)
            and git.get("sha") == sha
            and ("autoAssignCustomDomains" not in result or result["autoAssignCustomDomains"] is False))


def wait_ready(portal, project, deployment, sha):
    for _ in range(120):
        result = vercel(f"/v13/deployments/{deployment}?withGitRepoInfo=true")
        state = result["readyState"]
        if state == "READY":
            if not is_ready_release(result, project, deployment, sha):
                raise RuntimeError("Unexpected deployment identity, source or target")
            # GET deployment does not always return the project-level automatic
            # domain assignment setting. Never interpret absence as False:
            # re-read the authoritative project setting and separately verify
            # that the public aliases did not move during staging.
            require_staging(portal, project)
            return
        if state not in {"INITIALIZING", "QUEUED", "BUILDING"}:
            raise RuntimeError(f"{deployment} ended in {state}")
        time.sleep(10)
    raise TimeoutError(deployment)


class EntryPoint(HTMLParser):
    def __init__(self):
        super().__init__()
        self.modules = []
        self.preloads = []

    def handle_starttag(self, tag, attrs):
        source = dict(attrs)
        if tag == "script" and source.get("type") == "module" and source.get("src"):
            self.modules.append(source["src"])
        if tag == "link" and source.get("rel") == "modulepreload" and source.get("href"):
            self.preloads.append(source["href"])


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
    scripts = page.modules + page.preloads
    if (len(page.modules) != 1 or len(scripts) > 16 or len(set(scripts)) != len(scripts)
            or not all(re.fullmatch(r"/assets/[\w.-]+\.js", path, re.ASCII) for path in scripts)):
        raise RuntimeError(f"Unrecognized entry module on {domain}")
    bundles, total = [], 0
    for path in scripts:
        chunk = asset(origin + path, {"text/javascript", "application/javascript"}, 16 * 1024 * 1024)
        total += len(chunk)
        if total > 32 * 1024 * 1024:
            raise RuntimeError(f"Portal scripts exceed verification limit on {domain}")
        bundles.append(chunk)
    js = b"\n".join(bundles)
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
    # Production admin access is location-independent, but never anonymous.
    origin = "https://admin.cftradex.com" if admin else "https://app.cftradex.com"
    base = "https://admin-api.cftradex.com" if admin else "https://api.cftradex.com"
    realm = "/api/v1/admin-auth" if admin else "/api/v1/auth"
    paths = [realm + "/me"]
    if admin:
        check_csrf(base + realm + "/csrf", origin)
        check_admin_login(base + realm + "/login", origin)
        paths.extend(("/admin-api/api/admin/dashboard/stats", "/admin-api/api/admin/ops/production-snapshot"))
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


def check_admin_login(url, origin):
    """Test the actual browser login path without credentials or account state."""
    headers = {"Origin": origin, "Access-Control-Request-Method": "POST",
               "Access-Control-Request-Headers": "content-type,x-csrf-token"}
    with urlopen(Request(url, method="OPTIONS", headers=headers), timeout=15) as result:
        methods = {v.strip() for v in result.headers.get("Access-Control-Allow-Methods", "").split(",")}
        allowed = {v.strip().lower() for v in result.headers.get("Access-Control-Allow-Headers", "").split(",")}
        if (result.url != url or result.status not in (200, 204)
                or result.headers.get("Access-Control-Allow-Origin") != origin
                or result.headers.get("Access-Control-Allow-Credentials") != "true"
                or "POST" not in methods or not {"content-type", "x-csrf-token"} <= allowed
                or "*" in allowed or result.headers.get("Set-Cookie")):
            raise RuntimeError("Admin login preflight rejected")
    headers = {"Origin": origin, "Content-Type": "application/x-www-form-urlencoded"}
    try:
        with urlopen(Request(url, method="POST", data=b"", headers=headers), timeout=15):
            raise RuntimeError("Credentialless admin login unexpectedly succeeded")
    except HTTPError as exc:
        with exc:
            if (exc.url != url or exc.code != 422
                    or exc.headers.get("Access-Control-Allow-Origin") != origin
                    or exc.headers.get("Access-Control-Allow-Credentials") != "true"
                    or exc.headers.get("Set-Cookie")):
                raise RuntimeError("Expected CORS-enabled validation rejection for admin login") from exc


def check_gateway():
    # Public runners exercise both portals, not a bypassed/trusted IP path.
    url = "https://api.cftradex.com/api/v1/auth/csrf"
    check_csrf(url, "https://app.cftradex.com")
    check_session_boundary()
    check_session_boundary(admin=True)
    # Both origins are trusted by the shared authentication process. The gateway
    # must still enforce their separation before either portal gets published.
    for url, expected, headers in (
        (url, 403, {"Origin": "https://admin.cftradex.com"}),
        ("https://api.cftradex.com/api/v1/admin-auth/csrf", 404, {}),
        ("https://admin-api.cftradex.com/api/v1/admin-auth/csrf", 403, {"Origin": "https://app.cftradex.com"}),
        ("https://admin-api.cftradex.com/api/v1/admin-auth/csrf", 403, {"Origin": "https://untrusted.invalid"}),
        ("https://admin-api.cftradex.com/api/v1/auth/csrf", 404, {"Origin": "https://admin.cftradex.com"}),
    ):
        try:
            with urlopen(Request(url, headers=headers), timeout=15):
                raise RuntimeError("Unexpected cross-portal access")
        except HTTPError as exc:
            if exc.code != expected or exc.url != url or exc.headers.get("Access-Control-Allow-Origin"):
                raise RuntimeError("Unexpected gateway denial") from exc


WEBSITE = "cosmicforge-bot-website"
APEX = "cftradex.com"


def website_project():
    """Only bootstrap in the existing team, from its existing GitHub installation."""
    try:
        config = vercel(f"/v9/projects/{WEBSITE}")
    except HTTPError as exc:
        if exc.code != 404:
            raise
        config = vercel("/v11/projects", {
            "name": WEBSITE, "framework": None, "rootDirectory": "frontends/website-frontend",
            "gitRepository": {"type": "github", "repo": REPOSITORY},
            "commandForIgnoringBuildStep": "exit 0",
        })
        if (config["accountId"] != TEAM or config["name"] != WEBSITE
                or str(config["link"]["repoId"]) != str(REPO_ID)
                or config["rootDirectory"] != "frontends/website-frontend"):
            raise RuntimeError("Unexpected website project identity")
        vercel(f"/v9/projects/{config['id']}", {
            "autoAssignCustomDomains": False, "sourceFilesOutsideRootDirectory": True,
            "commandForIgnoringBuildStep": "exit 0", "nodeVersion": "22.x",
        }, method="PATCH")
    project = config["id"]
    require_staging("website", project)
    return project


def website_domains(project):
    for name in (APEX, "www." + APEX):
        redirect = {} if name == APEX else {"redirect": APEX, "redirectStatusCode": 308}
        try:
            domain = vercel(f"/v9/projects/{project}/domains/{name}")
        except HTTPError as exc:
            if exc.code != 404:
                raise
            domain = vercel(f"/v10/projects/{project}/domains", {"name": name, **redirect})
        if (domain["name"] != name or domain["projectId"] != project or domain.get("gitBranch")
                or domain.get("customEnvironmentId") or domain["verified"] is not True
                or domain.get("redirect") != redirect.get("redirect")
                or (redirect and domain.get("redirectStatusCode") != 308)):
            raise RuntimeError(f"Check Vercel domain ownership, DNS verification and routing for {name}")


def check_website_gateway():
    origin = "https://" + APEX
    base = "https://api.cftradex.com"
    for path, method in (("/public/pricing", "GET"), ("/public/session", "OPTIONS")):
        headers = {"Origin": origin}
        if method == "OPTIONS":
            headers.update({"Access-Control-Request-Method": "POST",
                            "Access-Control-Request-Headers": "content-type"})
        with urlopen(Request(base + path, method=method, headers=headers), timeout=15) as result:
            h = result.headers
            if (result.url != base + path or result.status not in (200, 204)
                    or h.get("Access-Control-Allow-Origin") != origin
                    or h.get("Access-Control-Allow-Credentials") or h.get("Set-Cookie")
                    or (method == "GET" and not isinstance(json.load(result).get("plans"), list))
                    or (method == "OPTIONS" and (h.get("Access-Control-Allow-Methods") != "POST"
                        or "content-type" not in h.get("Access-Control-Allow-Headers", "").lower()
                        or "*" in h.get("Access-Control-Allow-Headers", "")))):
                raise RuntimeError("Public website gateway contract failed")
    for path, source in (("/api/v1/auth/csrf", origin), ("/public/pricing", "https://www." + APEX)):
        try:
            with urlopen(Request(base + path, headers={"Origin": source}), timeout=15):
                raise RuntimeError("Website origin isolation failed")
        except HTTPError as exc:
            if exc.code != 403 or exc.url != base + path:
                raise


def check_website_alias():
    path = "/pricing?check=release"
    try:
        with build_opener(NoRedirect).open("https://www." + APEX + path, timeout=15):
            raise RuntimeError("Missing www redirect")
    except HTTPError as exc:
        if exc.code != 308 or exc.headers.get("Location") != "https://" + APEX + path:
            raise RuntimeError("Unexpected www redirect") from exc
    url = "https://" + APEX + "/"
    with urlopen(url, timeout=15) as response:
        if (response.status != 200 or response.url != url
                or b'rel="canonical" href="https://cftradex.com/"' not in response.read(500000)):
            raise RuntimeError("Website HTML or canonical URL failed verification")


def production_alias_targets(projects):
    """Snapshot public alias targets without exposing tokens or deployment URLs."""
    targets = {}
    for portal, (project, domain) in projects.items():
        domains = (domain, "www." + domain) if portal == "website" else (domain,)
        for name in domains:
            try:
                result = vercel(f"/v13/deployments/{name}")
            except HTTPError as exc:
                if exc.code != 404:
                    raise
                targets[name] = None
                continue
            if result["projectId"] != project or not result["id"]:
                raise RuntimeError(f"Unexpected production alias ownership for {name}")
            targets[name] = result["id"]
    return targets


def require_unchanged_aliases(projects, baseline):
    if production_alias_targets(projects) != baseline:
        raise RuntimeError("Production aliases changed before explicit promotion")


def check_serving_portals():
    check_website_alias()
    check_website_gateway()
    check_gateway()
    for portal in PORTALS:
        check_portal(portal)


def serving_release_deployments(projects, targets, sha):
    """Retain only aliases independently verified on the exact approved release."""
    serving = {}
    for project, domain in projects.values():
        deployment = targets[domain]
        if not deployment:
            continue
        details = vercel(f"/v13/deployments/{deployment}?withGitRepoInfo=true")
        if is_ready_release(details, project, deployment, sha):
            serving[project] = deployment
    return serving


def aliases_already_serve_release(projects, targets, sha):
    return len(serving_release_deployments(projects, targets, sha)) == len(projects)


def ready_staged_deployment(project, targets, sha):
    query = urlencode({"projectId": project, "target": "production", "state": "READY", "sha": sha, "limit": 10})
    for candidate in vercel(f"/v7/deployments?{query}")["deployments"]:
        deployment = candidate.get("uid") or candidate.get("id")
        if not isinstance(deployment, str) or not re.fullmatch(r"dpl_[A-Za-z0-9]+", deployment) or deployment in targets:
            continue
        details = vercel(f"/v13/deployments/{deployment}?withGitRepoInfo=true")
        if is_ready_release(details, project, deployment, sha):
            return deployment
    return None


def publish(sha):
    if not re.fullmatch("[0-9a-f]{40}", sha):
        raise ValueError("Invalid commit")
    require_tip(sha)
    check_gateway()
    check_website_gateway()
    for portal, (project, _) in PORTALS.items():
        require_staging(portal, project)
    website = website_project()
    projects = {**PORTALS, "website": (website, APEX)}
    baseline = production_alias_targets(projects)
    already_serving = serving_release_deployments(projects, baseline, sha)
    if len(already_serving) == len(projects):
        # A same-revision VPS diagnostic retry should not request new Vercel builds.
        check_serving_portals()
        require_tip(sha)
        require_unchanged_aliases(projects, baseline)
        print(f"Verified all serving production portals already publish {sha}", flush=True)
        return
    # A previous promotion may have stopped after moving only some aliases.
    # Do not consume build quota to replace an already-correct production
    # target. All remaining candidates must still be ready before any move.
    staged = {project: already_serving.get(project) or ready_staged_deployment(
        project, baseline.values(), sha) for project, _ in projects.values()}
    # Check the website first. A quota refusal there should not generate fresh
    # user and admin builds that cannot be promoted in this run.
    for portal in ("website", *PORTALS):
        project, _ = projects[portal]
        if staged[project]:
            continue
        try:
            result = vercel("/v13/deployments?forceNew=1", {
                "name": f"cosmicforge-bot-{portal}", "project": project, "target": "production",
                "gitSource": {"type": "github", "repoId": REPO_ID, "ref": "main", "sha": sha},
                # Only this explicit build may proceed while automatic Git builds are ignored.
                "projectSettings": {"commandForIgnoringBuildStep": "exit 1"},
            })
        except HTTPError as exc:
            if exc.code in (402, 429):
                raise RuntimeError(f"Vercel refused the {portal} build (HTTP {exc.code}). Portal promotion is pending.") from None
            raise
        staged[project] = result["id"]
    for portal, (project, domain) in projects.items():
        deployment = staged[project]
        wait_ready(portal, project, deployment, sha)
        if deployment in baseline.values() and not (
                already_serving.get(project) == deployment == baseline[domain]):
            raise RuntimeError("Staged deployment is already a production alias target")
    require_tip(sha)
    check_gateway()
    check_website_gateway()
    website_domains(website)
    require_unchanged_aliases(projects, baseline)
    for project, domain in projects.values():
        deployment = staged[project]
        require_tip(sha)
        if already_serving.get(project) == deployment:
            continue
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
    check_serving_portals()
    final_targets = production_alias_targets(projects)
    if any(final_targets[domain] != staged[project] for project, domain in projects.values()):
        raise RuntimeError("Production aliases do not match the verified release")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--check-public", action="store_true", help="Anonymous gateway checks for all public portals")
    mode.add_argument("--check-admin", action="store_true", help="Anonymous admin login and session boundary checks")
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
                check_website_gateway()
                check_website_alias()
            else:
                check_session_boundary(admin=True)
        except HTTPError as exc:
            raise SystemExit(f"Acceptance blocked by HTTP {exc.code} on a required API or portal route") from None
        except (OSError, ValueError, RuntimeError) as exc:
            raise SystemExit(f"Acceptance blocked: {type(exc).__name__}") from None
        print("Anonymous checks passed. Authenticated acceptance is separate.")
