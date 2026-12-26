#!/usr/bin/env python3
"""Install only the monitoring timer and its signed release-pinned producer."""
import os
from pathlib import Path
import re
import stat
import subprocess
import sys
import tempfile

ROOT = Path("/var/lib/cosmicforge-trading/deploy-state/production-monitor")
UNITS = Path("/etc/systemd/system")
NAME = "cftradex-production-diagnostics"
ENV = {"PATH": "/usr/sbin:/usr/bin:/sbin:/bin", "LC_ALL": "C"}
SERVICE = b"""[Unit]
Description=CF TradeX read-only production observation
After=docker.service

[Service]
Type=oneshot
User=root
Group=root
UMask=0027
Environment=LC_ALL=C
LoadCredential=producer.py:/var/lib/cosmicforge-trading/deploy-state/production-monitor/producer.py
ExecStart=/usr/bin/python3 -I %d/producer.py --publish-systemd
RuntimeDirectory=cftradex-production-diagnostics
RuntimeDirectoryMode=0700
TimeoutStartSec=150
NoNewPrivileges=true
CapabilityBoundingSet=
ProtectSystem=strict
ProtectHome=true
PrivateTmp=true
PrivateDevices=true
ProtectKernelTunables=true
ProtectControlGroups=true
RestrictAddressFamilies=AF_UNIX
BindReadOnlyPaths=/var/lib/cosmicforge-trading/deploy-state:/run/cftradex-production-diagnostics/state
BindPaths=/var/lib/cosmicforge-trading/deploy-state/production-monitor/publication:/run/cftradex-production-diagnostics/publication
BindPaths=/var/lib/cosmicforge-trading/deploy-state/production-monitor/history:/run/cftradex-production-diagnostics/history
ReadWritePaths=/run/cftradex-production-diagnostics/publication /run/cftradex-production-diagnostics/history
"""
TIMER = b"""[Unit]
Description=Sample CF TradeX production every five minutes

[Timer]
OnBootSec=90s
OnCalendar=*:0/5
AccuracySec=15s
Unit=cftradex-production-diagnostics.service

[Install]
WantedBy=timers.target
"""


def trusted(path, kind, gid=None):
    info = path.lstat()
    if not kind(info.st_mode) or info.st_uid != 0 or info.st_mode & 0o022 or (gid is not None and info.st_gid != gid):
        raise ValueError("Untrusted monitoring path")


def directory(path, mode, gid):
    if not os.path.lexists(path):
        path.mkdir(mode=0o700)
        os.chown(path, 0, gid)
    trusted(path, stat.S_ISDIR, gid)
    # The release runs with umask 077. Explicitly apply the validated
    # directory's intended mode so the API's fixed group can traverse it.
    if stat.S_IMODE(path.stat().st_mode) != mode:
        path.chmod(mode)


def systemctl(*args, check=True):
    command = ["/usr/bin/systemctl", *args]
    try:
        return subprocess.run(command, env=ENV, stdin=subprocess.DEVNULL, capture_output=True,
                              timeout=15, check=check)
    except (OSError, subprocess.SubprocessError):
        if check:
            raise
        return subprocess.CompletedProcess(command, 1)


def atomic_write(path, content, mode):
    fd, name = tempfile.mkstemp(prefix=".cftradex-monitor-", dir=path.parent)
    try:
        with os.fdopen(fd, "wb") as stream:
            os.fchmod(stream.fileno(), mode)
            stream.write(content)
            stream.flush()
            os.fsync(stream.fileno())
        os.replace(name, path)
    finally:
        Path(name).unlink(missing_ok=True)


def install(source, revision):
    if os.geteuid() != 0 or not re.fullmatch(r"[a-f0-9]{40}", revision):
        raise ValueError("Invalid production monitoring install")
    trusted(source, stat.S_ISREG)
    trusted(ROOT.parent, stat.S_ISDIR, 0)
    trusted(UNITS, stat.S_ISDIR, 0)
    directory(ROOT, 0o700, 0)
    # New snapshots inherit the API's mount group from the directory. The
    # timer's service can run with the existing system root group even when
    # the container's numeric group is absent from the host group database.
    directory(ROOT / "publication", 0o2750, 10001)
    directory(ROOT / "history", 0o700, 10001)
    producer = source.read_bytes()
    if not 0 < len(producer) <= 128 * 1024:
        raise ValueError("Invalid production monitor size")
    compile(producer, "production-diagnostics.py", "exec")

    desired = {
        ROOT / "producer.py": (producer, 0o700),
        UNITS / f"{NAME}.service": (SERVICE, 0o644),
        UNITS / f"{NAME}.timer": (TIMER, 0o644),
    }
    previous = {}
    for path in desired:
        if os.path.lexists(path):
            trusted(path, stat.S_ISREG, 0)
            previous[path] = path.read_bytes(), stat.S_IMODE(path.stat().st_mode)
    timer = f"{NAME}.timer"
    enabled = systemctl("is-enabled", timer, check=False).returncode == 0
    active = systemctl("is-active", timer, check=False).returncode == 0
    changed = [path for path, target in desired.items() if previous.get(path) != target]
    try:
        for path in changed:
            atomic_write(path, *desired[path])
        if changed:
            systemctl("daemon-reload")
        if not (enabled and active):
            systemctl("enable", "--now", timer)
        systemctl("is-active", timer)
    except (OSError, ValueError, subprocess.SubprocessError):
        if not active:
            systemctl("stop", timer, check=False)
        if not enabled:
            systemctl("disable", timer, check=False)
        for path in changed:
            if path in previous:
                atomic_write(path, *previous[path])
            else:
                path.unlink(missing_ok=True)
        systemctl("daemon-reload", check=False)
        if active:
            systemctl("start", timer, check=False)
        raise
    print(f"Production monitoring installed for signed revision {revision}")


if __name__ == "__main__":
    try:
        if len(sys.argv) != 3:
            raise ValueError("Expected verified producer path and release revision")
        install(Path(sys.argv[1]), sys.argv[2])
    except (OSError, ValueError, subprocess.SubprocessError):
        sys.exit("Production monitoring installation failed")
