#!/usr/bin/env bash
# Regenerate the landing page's static sample data (web/src/lib/landingSamples.ts) from a public
# fixture game with the worker's analysis pipeline and the image's Stockfish (Phase 9).
set -euo pipefail
cd "$(dirname "$0")/.."
docker build -q --target test -t chess-trainer-worker-test worker >/dev/null
docker run --rm \
  -v "$PWD/scripts:/scripts:ro" -v "$PWD/fixtures:/fixtures:ro" -v "$PWD/web/src/lib:/out" \
  chess-trainer-worker-test python /scripts/generate_landing_samples.py \
  /fixtures/pgn/middlegame_errors.pgn /out/landingSamples.ts
