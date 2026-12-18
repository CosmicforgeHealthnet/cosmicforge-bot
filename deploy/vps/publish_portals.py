"""Stage both linked Vercel projects for the accepted Git SHA before promoting either."""
import json
import os
import re
import time
from urllib.error import HTTPError
from urllib.request import Request, urlopen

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


def check_gateway():
    # The GitHub runner must be outside the office/VPN allowlist.
    origin = "https://app.cftradex.com"
    url = "https://api.cftradex.com/api/v1/auth/csrf"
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
                raise RuntimeError("User gateway or credentialed CORS rejected")
            if method == "OPTIONS":
                methods = {v.strip() for v in result.headers.get("Access-Control-Allow-Methods", "").split(",")}
                allowed = {v.strip().lower() for v in result.headers.get("Access-Control-Allow-Headers", "").split(",")}
                if "GET" not in methods or not {"content-type", "x-csrf-token"} <= allowed:
                    raise RuntimeError("Preflight does not allow the portal request")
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


if __name__ == "__main__":
    publish(os.environ["GITHUB_SHA"])
