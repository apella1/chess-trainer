#!/usr/bin/env bash
# Regenerate the worker's opening book from the pinned Lichess chess-openings commit (ADR 0019).
# Review the diff, then bump classify.CLASSIFIER_VERSION: a different book changes classifications.
set -euo pipefail
cd "$(dirname "$0")/.."
docker build -q --target test -t chess-trainer-worker-test worker >/dev/null
docker run --rm \
  -v "$PWD/scripts:/scripts:ro" -v "$PWD/worker/src/worker/data:/out" \
  chess-trainer-worker-test python /scripts/update_openings.py /out/openings.json
