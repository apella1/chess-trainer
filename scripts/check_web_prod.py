"""Checks the production web server (ADR 0031) at the URL given as the only argument.

Run by test_web_prod.sh against the prod web image and web_prod_stub.py.
"""

import json
import re
import sys
import time
import urllib.error
import urllib.request

BASE = sys.argv[1].rstrip("/")
SECURITY = {
    "Content-Security-Policy": "default-src 'self'",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "Permissions-Policy": "camera=()",
}
failures = []


def request(path, method="GET", gzip=False, body=None):
    headers = {"Accept-Encoding": "gzip"} if gzip else {}
    req = urllib.request.Request(BASE + path, method=method, headers=headers, data=body)
    try:
        with urllib.request.urlopen(req, timeout=10) as res:
            return res.status, res.headers, res.read()
    except urllib.error.HTTPError as e:
        return e.code, e.headers, e.read()


def check(name, ok, detail=""):
    print(("ok   " if ok else "FAIL ") + name + ("" if ok else f": {detail}"))
    if not ok:
        failures.append(name)


for _ in range(60):
    try:
        if request("/healthz")[0] == 200:
            break
    except OSError:
        pass
    time.sleep(0.5)
else:
    sys.exit("the web server never became healthy")

status, headers, page = request("/")
check("index is served as html", status == 200 and b'<div id="root">' in page, status)
check("index is revalidated", headers.get("Cache-Control") == "no-cache", headers.get("Cache-Control"))
for name, expected in SECURITY.items():
    check(f"index has {name}", expected in (headers.get(name) or ""), headers.get(name))
check("no server version", headers.get("Server") == "nginx", headers.get("Server"))

status, _, route = request("/games/some-id?ply=7")
check("app routes fall back to index", status == 200 and route == page, status)

script = re.search(rb'src="(/assets/[^"]+\.js)"', page)
check("index references a hashed script", script is not None)
if script:
    path = script.group(1).decode()
    status, headers, body = request(path, gzip=True)
    check("assets are gzip-compressed", headers.get("Content-Encoding") == "gzip", headers.get("Content-Encoding"))
    check("assets are cached as immutable", "immutable" in (headers.get("Cache-Control") or ""), headers.get("Cache-Control"))
    check("assets carry the security headers", all(e in (headers.get(n) or "") for n, e in SECURITY.items()))
    status, headers, _ = request(path)
    check("assets are plain without Accept-Encoding", status == 200 and headers.get("Content-Encoding") is None)

status, _, _ = request("/assets/missing-0000.js")
check("a missing asset is a 404, not the page", status == 404, status)

status, _, body = request("/api/status")
echo = json.loads(body) if status == 200 else {}
check("/api is proxied to the API", echo.get("stub") is True and echo.get("path") == "/api/status", body[:200])
check("the API sees the page's host and port", ":" in echo.get("headers", {}).get("Host", ""), echo.get("headers"))
check("the API sees the client address", "X-Forwarded-For" in echo.get("headers", {}), echo.get("headers"))

status, _, body = request("/actuator/health")
check("/actuator is not proxied", b'"stub"' not in body, body[:100])

codes = [request("/api/auth/login", "POST", body=b"{}")[0] for _ in range(6)]
check("6 sign-ins in a row pass (rate 10/min, burst 5)", codes == [200] * 6, codes)
status, headers, body = request("/api/auth/login", "POST", body=b"{}")
check("the 7th sign-in is rate limited", status == 429, status)
error = json.loads(body) if headers.get("Content-Type", "").startswith("application/json") else {}
check("the 429 has the API's error body", error.get("status") == 429 and "Wait a minute" in error.get("message", ""), body[:200])
status, _, _ = request("/api/auth/register", "POST", body=b"{}")
check("registration shares the limit", status == 429, status)
status, _, _ = request("/api/games", "GET")
check("other API calls are not limited", status == 200, status)

print(f"{'FAILED' if failures else 'passed'}: {len(failures)} failure(s)")
sys.exit(1 if failures else 0)
