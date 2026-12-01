#!/bin/sh
# Self-test for check_notices.sh: passes on the repository, fails on a dependency with no notice.
set -eu
repo=${1:-.}
sh "$repo/scripts/check_notices.sh" "$repo"

tmp=$(mktemp -d)
mkdir -p "$tmp/web" "$tmp/worker" "$tmp/api"
cp "$repo/THIRD_PARTY_NOTICES.md" "$tmp/"
cp "$repo/worker/pyproject.toml" "$tmp/worker/"
cp "$repo/api/build.gradle.kts" "$tmp/api/"
sed 's/"dependencies": *{/"dependencies": {\n    "left-pad-unnoticed": "1.0.0",/' "$repo/web/package.json" > "$tmp/web/package.json"
if out=$(sh "$repo/scripts/check_notices.sh" "$tmp" 2>&1); then
  echo "FAIL: a dependency without a notice passed" >&2; exit 1
fi
echo "$out" | grep -q 'left-pad-unnoticed' || { echo "FAIL: the missing package was not named: $out" >&2; exit 1; }
rm -rf "$tmp"
echo "check_notices.sh: self-test passed"
