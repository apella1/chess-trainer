#!/usr/bin/env bash
# Regenerate the supplementary puzzle subset (ADR 0024) from the Lichess puzzle database (CC0).
# Usage: scripts/import_lichess_puzzles.sh [path/to/lichess_db_puzzle.csv.zst] [file-date]
# Without a path, the file (about 1.2 GB) is downloaded to a temporary directory. Needs zstd on
# the host; python-chess runs in the worker test image.
set -euo pipefail
cd "$(dirname "$0")/.."
command -v zstd >/dev/null || { echo "zstd is required (brew install zstd / apt install zstd)" >&2; exit 1; }
FILE="${1:-}"
FILE_DATE="${2:-unknown}"
if [ -z "$FILE" ]; then
  TMP="$(mktemp -d)"
  trap 'rm -rf "$TMP"' EXIT
  FILE="$TMP/lichess_db_puzzle.csv.zst"
  curl -fL --retry 5 -C - -o "$FILE" https://database.lichess.org/lichess_db_puzzle.csv.zst
fi
SHA="$(shasum -a 256 "$FILE" | cut -d' ' -f1)"
docker build -q --target test -t chess-trainer-worker-test worker >/dev/null
zstd -dc "$FILE" | docker run --rm -i \
  -v "$PWD/scripts:/scripts:ro" -v "$PWD/api/src/main/resources/content:/content" \
  chess-trainer-worker-test python /scripts/import_lichess_puzzles.py \
  /content/themes.json /content/lichess_puzzles.json "$FILE_DATE" "$SHA"
