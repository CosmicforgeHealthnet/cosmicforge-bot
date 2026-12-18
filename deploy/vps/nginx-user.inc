include /etc/nginx/cosmicforge-trading/common.inc;
# Allow non-browser clients and same-origin requests. Reject other browser origins
# before the shared authentication server can reflect a sibling portal's origin.
if ($cosmicforge_user_origin_denied) { return 403; }

location ~ ^/kyc/review(/|$) { return 404; }
location ~ ^/api/(admin[^/]*|v1/admin[^/]*|v1/monitoring)(/|$) { return 404; }

location ^~ /api/v1/events/ {
    proxy_pass http://127.0.0.1:18000;
    proxy_buffering off;
    proxy_cache off;
    proxy_read_timeout 1h;
    access_log off;
}
location ~ ^/api/v1/auth/(login|register|verify-email|resend-verification|forgot-password|reset-password|2fa/verify)(/|$) {
    limit_req zone=cosmicforge_vps_auth burst=10 nodelay;
    proxy_pass http://127.0.0.1:18000;
}
location ^~ /kyc/documents/upload/ {
    client_max_body_size 11m;
    proxy_request_buffering off;
    proxy_pass http://127.0.0.1:18000;
}
location ~ ^/(api|kyc|public)/ {
    proxy_pass http://127.0.0.1:18000;
}
location / { return 404; }
