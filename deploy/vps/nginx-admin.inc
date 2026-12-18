include /etc/nginx/cosmicforge-trading/common.inc;
# Allow non-browser clients and same-origin requests. Reject other browser origins
# before the shared authentication server can reflect a sibling portal's origin.
if ($cosmicforge_admin_origin_denied) { return 403; }
include /etc/nginx/cosmicforge-trading/admin-allowlist.inc;

location /admin-api/api/admin/ {
    proxy_pass http://127.0.0.1:18100/api/admin/;
}
location ^~ /api/v1/admin-auth/ {
    limit_req zone=cosmicforge_vps_auth burst=10 nodelay;
    proxy_pass http://127.0.0.1:18000;
}
location ^~ /api/admin/emergency/ {
    proxy_read_timeout 150s;
    proxy_pass http://127.0.0.1:18000;
}
location ^~ /api/v1/auth/ { return 404; }
location ~ ^/(api|public|monitoring|kyc)/ {
    proxy_pass http://127.0.0.1:18000;
}
location / { return 404; }
