#!/bin/sh
# Production web server test (ADR 0031): builds the prod web image and checks it against a stub
# API in a throwaway network. Needs only Docker. Run from the repository root (make test-web-prod).
set -eu

IMAGE=chess-trainer-web-prod
NET=chess-trainer-web-prod-test-$$
PY=python:3.12-slim

cleanup() {
    docker rm -f "$NET-api" "$NET-web" >/dev/null 2>&1 || true
    docker network rm "$NET" >/dev/null 2>&1 || true
}
trap cleanup EXIT INT TERM

docker build -q --build-context repo=. --target prod -t "$IMAGE" web >/dev/null
docker network create "$NET" >/dev/null
docker run -d --name "$NET-api" --network "$NET" --network-alias api \
    -v "$(pwd)/scripts/web_prod_stub.py:/stub.py:ro" "$PY" python -I /stub.py >/dev/null
docker run -d --name "$NET-web" --network "$NET" "$IMAGE" >/dev/null
docker run --rm --network "$NET" -v "$(pwd)/scripts/check_web_prod.py:/check.py:ro" \
    "$PY" python -I /check.py "http://$NET-web:5176"
