#!/usr/bin/env python3
"""Verify the Actions run independently of the SSH credentials."""

import json
import re
import sys
from pathlib import Path
from urllib.request import Request, urlopen

REPO = "CosmicforgeHealthnet/cosmicforge-bot"
TOKEN_FILE = Path("/etc/cosmicforge-trading/secrets/github_actions_reader")
REQUIRED_JOBS = {
    "Python lint (syntax and undefined names)",
    "Bot backend tests",
    "Legacy runtime on PostgreSQL",
    "User backend tests",
    "Admin backend, shared library and root unit tests",
    "User frontend (lint, test, build)",
    "Admin frontend (lint, test, build)",
    "Containers (build, migrate job, API smoke)",
}


def check_run(run, jobs, revision, attempt, run_id):
    if (run["id"] != run_id or run["status"] != "in_progress"
            or run["repository"]["full_name"] != REPO
            or any(job["run_id"] != run_id or job["head_sha"] != revision for job in jobs)
            or run["path"] != ".github/workflows/ci.yml" or run["event"] not in {"push", "workflow_dispatch"}
            or run["head_branch"] != "main" or run["head_sha"] != revision
            or run["run_attempt"] != attempt or (run.get("head_repository") or {}).get("full_name") != REPO):
        raise ValueError("the Actions run does not match the main CI request")
    if not any(job["name"] == "Deploy tested main revision to VPS" and job["status"] == "in_progress"
               and job.get("run_attempt") == attempt for job in jobs):
        raise ValueError("the deployment job is not active in this attempt")
    names = {job["name"] for job in jobs if job["status"] == "completed" and job["conclusion"] == "success"}
    if missing := REQUIRED_JOBS - names:
        raise ValueError("successful CI jobs missing: " + ", ".join(sorted(missing)))


def main():
    args = sys.argv[1:]
    evidence_json = bool(args and args[0] == "--evidence-json")
    revision, run_id, attempt = args[1:] if evidence_json else args
    if not (re.fullmatch(r"[a-f0-9]{40}", revision) and re.fullmatch(r"[1-9][0-9]{0,18}", run_id)
            and re.fullmatch(r"[1-9][0-9]{0,8}", attempt)):
        raise ValueError("invalid release identifiers")
    token = TOKEN_FILE.read_text().strip()
    if not token:
        raise ValueError("GitHub Actions reader token is missing")
    headers = {"Authorization": f"Bearer {token}", "Accept": "application/vnd.github+json",
               "X-GitHub-Api-Version": "2022-11-28"}
    url = f"https://api.github.com/repos/{REPO}/actions/runs/{run_id}"
    with urlopen(Request(url, headers=headers), timeout=15) as result:
        run = json.load(result)
    # The latest job per name includes successful jobs carried over from
    # earlier attempts when GitHub is asked to rerun failed jobs only.
    with urlopen(Request(url + "/jobs?filter=latest&per_page=100", headers=headers), timeout=15) as result:
        jobs = json.load(result)["jobs"]
    check_run(run, jobs, revision, int(attempt), int(run_id))
    if evidence_json:
        print(json.dumps({"repository": REPO, "git_commit": revision, "run_id": int(run_id),
                          "run_attempt": int(attempt), "verified_jobs": sorted(REQUIRED_JOBS)}, sort_keys=True))
    else:
        print(f"Verified the required CI jobs for {revision} in run {run_id}, attempt {attempt}")


if __name__ == "__main__":
    try:
        main()
    except (OSError, KeyError, ValueError) as exc:
        sys.exit(f"CI verification refused: {exc}")
