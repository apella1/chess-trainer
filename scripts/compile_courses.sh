#!/usr/bin/env bash
# Fill in the practice positions of every course (ADR 0024) with python-chess in the worker test
# image. Run after editing a course's lines or practice positions, then run make test-worker.
set -euo pipefail
cd "$(dirname "$0")/.."
docker build -q --target test -t chess-trainer-worker-test worker >/dev/null
docker run --rm -v "$PWD/scripts:/scripts:ro" -v "$PWD/api/src/main/resources/content/courses:/courses" \
  chess-trainer-worker-test python /scripts/compile_courses.py /courses
