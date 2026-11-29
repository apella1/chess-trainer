#!/usr/bin/env bash
# Regenerate fixtures/expected/*.json with the worker test image's Stockfish at fixture depth
# (worker/tests/fixture_analysis.py). Run after a deliberate engine or classifier change, then
# review the diff before committing: unexpected changes mean a regression.
set -euo pipefail
cd "$(dirname "$0")/.."
docker build -q --target test -t chess-trainer-worker-test worker >/dev/null
docker run --rm \
  -v "$PWD/fixtures:/fixtures" -e FIXTURES_DIR=/fixtures \
  chess-trainer-worker-test python -m tests.fixture_analysis --write
