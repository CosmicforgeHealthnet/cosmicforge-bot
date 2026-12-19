#!/usr/bin/env python3
"""Route the accepted release through the existing Docker gateway and two private Unix sockets."""
import os,subprocess,ipaddress,tempfile,json,time,sys,fcntl
from pathlib import Path

SHA="81c6402198dcb82c67737fb20559abc8f35d836f"
BASE=Path("/etc/letsencrypt/cftradex-gateway")
STATE=Path("/var/lib/cosmicforge-trading/deploy-state")
SITE=BASE/"api.inc"
UNITS=Path("/etc/systemd/system")
PROXY="/usr/lib/systemd/systemd-socket-proxyd"
GW="cosmic_gateway_dev"
CERT="/etc/letsencrypt/live/cftradex-api"
BACKUP=Path("/root")
def require(value,why):
    if not value:
        raise RuntimeError(why)
def run(*args):
    return subprocess.run(args,capture_output=True,check=True,text=True,timeout=45).stdout.strip()
def ready():
    require(not os.path.lexists(STATE/"lock"),"Release still active")
    require((STATE/"current_tag").read_text().strip()==SHA and SHA in (STATE/"vps-accepted-tags").read_text().splitlines(),"Release not accepted")
    rec=json.loads((STATE/"last_result.json").read_text())
    require(rec['status']=='DEPLOYED' and rec['serving_tag']==rec['to_tag']==SHA and
            json.loads(rec['detail'].removeprefix('verdict '))['verdict']=='READY','Missing DEPLOYED/READY')
    data=json.loads(run('docker','exec','cosmicforge-trading-healthcheck-1','python','scripts/vps_health_check.py',
                        '--url','http://bot-trading:8000','--expect-revision',SHA,'--acceptance','--json'))
    require(data['verdict']=='HEALTHY','Backend still unhealthy')
    for port in (18000,18100):
        run('curl','-fsS','--noproxy','*','--max-time','5',f'http://127.0.0.1:{port}/health')
def config(port,uid):
    return {f'cftradex-{port}.socket':f"""[Unit]
Description=CF TradeX private gateway socket {port}
After=local-fs.target
[Socket]
ListenStream={BASE}/{port}.sock
SocketUser={uid}
SocketMode=0600
RemoveOnStop=yes
[Install]
WantedBy=sockets.target
""", f'cftradex-{port}.service':f"""[Unit]
Description=CF TradeX loopback relay {port}
Requires=cftradex-{port}.socket
After=cftradex-{port}.socket
[Service]
ExecStart={PROXY} 127.0.0.1:{port}
DynamicUser=yes
NoNewPrivileges=yes
PrivateTmp=yes
ProtectHome=yes
ProtectSystem=strict
RestrictAddressFamilies=AF_INET AF_UNIX
"""}
def routes(cidr):
    acl=f'allow {cidr};\ndeny all;' if cidr else 'deny all;'
    text='''server {
    listen 80;
    server_name api.cftradex.com admin-api.cftradex.com;
    location ^~ /.well-known/acme-challenge/ {
        root /etc/letsencrypt/cftradex-gateway/web;
        default_type text/plain;
        try_files $uri =404;
    }
    location / { return 308 https://$host$request_uri; }
}
'''
    for port in (18000,18100):
        text+=f'upstream cftradex_{port} {{ server unix:{BASE}/{port}.sock; }}\n'
    text+=ZONES
    for host,snippet in [('api',USER),('admin-api',ADMIN)]:
        text+=f"""server {{
    listen 443 ssl;
    server_name {host}.cftradex.com;
    ssl_certificate {CERT}/fullchain.pem;
    ssl_certificate_key {CERT}/privkey.pem;
    ssl_protocols TLSv1.2 TLSv1.3;
"""
        snippet=snippet.replace('include /etc/nginx/cosmicforge-trading/common.inc;',COMMON)
        snippet=snippet.replace('include /etc/nginx/cosmicforge-trading/admin-allowlist.inc;',acl)
        for port in (18000,18100):
            snippet=snippet.replace(f'http://127.0.0.1:{port}',f'http://cftradex_{port}')
        text+=snippet+'\n}\n'
    return text
def reload_gateway():
    run('docker','exec',GW,'nginx','-t')
    run('docker','exec',GW,'nginx','-s','reload')

def write_file(dest,data):
    with tempfile.NamedTemporaryFile(dir=dest.parent,delete=False) as f:
        f.write(data)
        os.fchmod(f.fileno(),0o644)
    os.replace(f.name,dest)

def status(host,path,origin):
    return run('curl','-sS','--noproxy','*','--max-time','5','--resolve',host+':443:127.0.0.1',
               '-o','/dev/null','-w','%{http_code}','-H','Origin: https://'+origin+'.cftradex.com',
               'https://'+host+path)
def apply(cidr):
    net=ipaddress.ip_network(cidr) if cidr else None
    require(net is None or (net.version==4 and net.prefixlen>0 and net.is_global and not net.is_multicast),'Supply a specific trusted public office or VPN IP or network')
    require(os.geteuid()==0 and run('hostname','-s')=='vmi3813065','Unexpected host')
    require(Path(PROXY).is_file() and SITE.is_file() and not SITE.is_symlink(),'Check gateway installation')
    require(not BASE.is_symlink() and BASE.stat().st_uid==0 and not BASE.stat().st_mode & 0o022,'Unsafe socket directory')
    ready()
    top=run("docker","top",GW).splitlines()
    pid=top[0].split().index("PID")
    workers={run("ps","-o","uid=","-p",row.split()[pid]) for row in top[1:] if "nginx: worker process" in row}
    require(len(workers)==1, "Could not determine Nginx worker UID")
    uid=workers.pop()
    require(uid.isdigit() and int(uid)>0,"Expected an unprivileged Nginx worker")
    current=SITE.read_bytes()
    require(b'return 503;' in current and b'return 403;' in current and b'proxy_pass' not in current,'Expected maintenance site')
    before=status('dev-api.cosmicforge-healthnet.com','/api/v1/auth/csrf','app')
    files=config(18000,uid)|config(18100,uid)
    for name in files:
        require(not os.path.lexists(UNITS/name),'Existing unit '+name)
    backup=Path(tempfile.mkdtemp(prefix='cftradex-routes-',dir=BACKUP))
    (backup/'previous.inc').write_bytes(current)
    print('Previous gateway config:',backup/'previous.inc')
    made=[]
    sockets=[]
    installed=False
    try:
        for name,body in files.items():
            dest=UNITS/name
            with dest.open('x') as out:
                made.append(dest)
                out.write(body)
            dest.chmod(0o644)
        run('systemctl','daemon-reload')
        for port in (18000,18100):
            unit=f'cftradex-{port}.socket'
            sockets.append(unit)
            run('systemctl','enable','--now',unit)
            run('curl','--noproxy','*','-fsS','--unix-socket',str(BASE/f'{port}.sock'),'--max-time','5','http://localhost/health')
        ready()
        require(current==SITE.read_bytes(),'Concurrent update')
        write_file(SITE,routes(net).encode())
        installed=True
        reload_gateway()
        for attempt in range(10):
            if status('api.cftradex.com','/api/v1/auth/csrf','app')=='200': break
            time.sleep(1)
        for host,path,origin,expected in [
            ('api','/api/v1/auth/csrf','app','200'),
            ('api','/api/v1/auth/me','app','401'),
            ('api','/api/v1/admin-auth/csrf','app','404'),
            ('api','/api/v1/auth/csrf','admin','403'),
            ('admin-api','/api/v1/admin-auth/csrf','admin','403')]:
            result=status(host+'.cftradex.com',path,origin)
            require(result==expected,'Unexpected gateway status '+result+' for '+host+path)
        require(status('dev-api.cosmicforge-healthnet.com','/api/v1/auth/csrf','app')==before,'Shared site changed')
        print('User API, isolation, private sockets and existing site verified. Verify admin access from the approved client.')
    except BaseException:
        if installed:
            write_file(SITE,current)
            reload_gateway()
        for unit in sockets:
            subprocess.run(['systemctl','disable','--now',unit],check=False)
            subprocess.run(['systemctl','stop',unit.replace('.socket','.service')],check=False)
        for path in made: path.unlink(missing_ok=True)
        run('systemctl','daemon-reload')
        raise

USER="include /etc/nginx/cosmicforge-trading/common.inc;\n# Allow non-browser clients and same-origin requests. Reject other browser origins\n# before the shared authentication server can reflect a sibling portal's origin.\nif ($cosmicforge_user_origin_denied) { return 403; }\n\nlocation ~ ^/kyc/review(/|$) { return 404; }\nlocation ~ ^/api/(admin[^/]*|v1/admin[^/]*|v1/monitoring)(/|$) { return 404; }\n\nlocation ^~ /api/v1/events/ {\n    proxy_pass http://127.0.0.1:18000;\n    proxy_buffering off;\n    proxy_cache off;\n    proxy_read_timeout 1h;\n    access_log off;\n}\nlocation ~ ^/api/v1/auth/(login|register|verify-email|resend-verification|forgot-password|reset-password|2fa/verify)(/|$) {\n    limit_req zone=cosmicforge_vps_auth burst=10 nodelay;\n    proxy_pass http://127.0.0.1:18000;\n}\nlocation ^~ /kyc/documents/upload/ {\n    client_max_body_size 11m;\n    proxy_request_buffering off;\n    proxy_pass http://127.0.0.1:18000;\n}\nlocation ~ ^/(api|kyc|public)/ {\n    proxy_pass http://127.0.0.1:18000;\n}\nlocation / { return 404; }\n"
ADMIN="include /etc/nginx/cosmicforge-trading/common.inc;\n# Allow non-browser clients and same-origin requests. Reject other browser origins\n# before the shared authentication server can reflect a sibling portal's origin.\nif ($cosmicforge_admin_origin_denied) { return 403; }\ninclude /etc/nginx/cosmicforge-trading/admin-allowlist.inc;\n\nlocation /admin-api/api/admin/ {\n    proxy_pass http://127.0.0.1:18100/api/admin/;\n}\nlocation ^~ /api/v1/admin-auth/ {\n    limit_req zone=cosmicforge_vps_auth burst=10 nodelay;\n    proxy_pass http://127.0.0.1:18000;\n}\nlocation ^~ /api/admin/emergency/ {\n    proxy_read_timeout 150s;\n    proxy_pass http://127.0.0.1:18000;\n}\nlocation ^~ /api/v1/auth/ { return 404; }\nlocation ~ ^/(api|public|monitoring|kyc)/ {\n    proxy_pass http://127.0.0.1:18000;\n}\nlocation / { return 404; }\n"
COMMON="# Include inside each dedicated API TLS server block.\nserver_tokens off;\nclient_max_body_size 2m;\nlimit_req_status 429;\nlimit_req zone=cosmicforge_vps_api burst=40 nodelay;\nproxy_http_version 1.1;\nproxy_set_header Connection \"\";\nproxy_set_header Host $host;\nproxy_set_header Forwarded \"\";\nproxy_set_header X-Forwarded-Host $host;\nproxy_set_header X-Forwarded-Port 443;\nproxy_set_header X-Forwarded-Proto https;\nproxy_set_header X-Forwarded-For $remote_addr;\nproxy_set_header X-Real-IP $remote_addr;\nproxy_connect_timeout 5s;\nproxy_read_timeout 60s;\nadd_header Strict-Transport-Security \"max-age=31536000\" always;\nadd_header X-Content-Type-Options nosniff always;\n"
ZONES="# Include once in nginx's http context.\nlimit_req_zone $binary_remote_addr zone=cosmicforge_vps_api:10m rate=20r/s;\nlimit_req_zone $binary_remote_addr zone=cosmicforge_vps_auth:10m rate=30r/m;\nmap $http_origin $cosmicforge_user_origin_denied {\n    default 1;\n    \"\" 0;\n    \"https://app.cftradex.com\" 0;\n    \"https://api.cftradex.com\" 0;\n}\nmap $http_origin $cosmicforge_admin_origin_denied {\n    default 1;\n    \"\" 0;\n    \"https://admin.cftradex.com\" 0;\n    \"https://admin-api.cftradex.com\" 0;\n}\n"
if __name__=='__main__':
    os.umask(0o077)
    os.environ['PATH']='/usr/sbin:/usr/bin:/sbin:/bin'
    # Do not publish a staging runtime while the first release is under way.
    require(os.geteuid()==0 and run("hostname","-s")=="vmi3813065", "Wrong host")
    with open("/run/cftradex-gateway.lock","a") as guard:
        fcntl.flock(guard,fcntl.LOCK_EX|fcntl.LOCK_NB)
        addr=input("Trusted admin public IPv4 or VPN CIDR (Enter keeps admin closed): ").strip()
        if addr:
            approved=ipaddress.ip_network(addr)
            require(approved.version==4 and approved.prefixlen>0 and approved.is_global and not approved.is_multicast,"Supply a public IPv4 address or network")
        if "--wait" in sys.argv:
            end=time.monotonic()+3600
            print("Waiting up to 60 minutes for the reviewed backend. Ctrl+C cancels the wait.",flush=True)
            while time.monotonic()<end:
                if not os.path.lexists(STATE/"lock"):
                    if (STATE/"current_tag").read_text().strip()==SHA and (STATE/"vps-accepted-tags").exists() and SHA in (STATE/"vps-accepted-tags").read_text().splitlines():
                        break
                    if (STATE/"last_result.json").exists():
                        last=json.loads((STATE/"last_result.json").read_text())
                        if last.get("to_tag")==SHA and last.get("status")!="DEPLOYED":
                            sys.exit("Release not accepted. Maintenance retained.")
                time.sleep(2)
            else: sys.exit("Timed out. Maintenance retained.")
        apply(addr)
        if not addr: print("No admin IP was supplied. Admin remains closed.")
