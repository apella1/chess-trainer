#!/bin/sh
# Every dependency declared in the manifests must be named in THIRD_PARTY_NOTICES.md (ADR 0029).
# Usage: check_notices.sh <repo-root>. Exits 1 and names each missing package.
set -eu
root=${1:-.}
notices="$root/THIRD_PARTY_NOTICES.md"

web_deps() {
  sed -n '/"dependencies": *{/,/}/p' "$root/web/package.json" | sed '1d' | grep -o '"[^"]*" *:' | sed 's/"//g; s/ *://'
}
worker_deps() {
  sed -n '/^dependencies = \[/,/^\]/p' "$root/worker/pyproject.toml" | sed '1d' | grep -o '^ *"[A-Za-z0-9_.-]*' | sed 's/[ "]//g'
}
api_deps() {
  grep -o '\(implementation\|runtimeOnly\|api\)("[^"]*")' "$root/api/build.gradle.kts" | sed 's/.*("\([^:"]*:[^:"]*\).*/\1/'
}

missing=0
checked=0
for dep in $(web_deps) $(worker_deps) $(api_deps); do
  checked=$((checked + 1))
  if ! grep -qF "\`$dep\`" "$notices"; then
    echo "THIRD_PARTY_NOTICES.md does not name \`$dep\`" >&2
    missing=$((missing + 1))
  fi
done
if [ "$checked" -lt 10 ]; then
  echo "check_notices.sh: found only $checked dependencies; the manifest parsing is broken" >&2
  exit 1
fi
[ "$missing" -eq 0 ] || exit 1
echo "check_notices.sh: all $checked declared dependencies are named in the notices"
