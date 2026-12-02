#!/bin/sh
# Make must not hand .env values to Compose. Compose reads .env itself and strips quotes; Make keeps
# them, and an exported variable overrides .env in Compose, so a quoted DB_PASSWORD made `make up`
# start the services with the wrong password. Make reads only DB_USER and DB_NAME (for backups).
# Runs on the host's make, which the Makefile needs anyway. Usage: test_makefile_env.sh [Makefile]
set -eu

makefile=$(cd "$(dirname "${1:-Makefile}")" && pwd)/$(basename "${1:-Makefile}")
dir=$(mktemp -d)
cleanup() {
    rm -f "$dir/probe.mk" "$dir/.env"
    rmdir "$dir"
}
trap cleanup EXIT

printf '%s\n' 'probe:' \
    '	@echo "user=$(DB_USER) name=$(DB_NAME) password_in_env=$${DB_PASSWORD-unset} user_in_env=$${DB_USER-unset}"' \
    > "$dir/probe.mk"

run() { (cd "$dir" && env -u DB_PASSWORD -u DB_USER -u DB_NAME make -s -f "$makefile" -f probe.mk probe); }
failures=0
check() {
    if [ "$2" = "$3" ]; then
        echo "ok   $1"
    else
        echo "FAIL $1: got '$2', expected '$3'"
        failures=$((failures + 1))
    fi
}

check "defaults without .env" "$(run)" \
    "user=chess_trainer name=chess_trainer password_in_env=unset user_in_env=unset"

printf '%s\n' '# comment' 'DB_USER="quoted_user"' "DB_NAME='single_quoted_db'" 'DB_PASSWORD="pa$$ word#1"' \
    > "$dir/.env"
check "quoted .env values, nothing exported" "$(run)" \
    "user=quoted_user name=single_quoted_db password_in_env=unset user_in_env=unset"

printf '%s\n' 'DB_USER=plain_user' 'DB_NAME=plain_db' > "$dir/.env"
check "plain .env values" "$(run)" \
    "user=plain_user name=plain_db password_in_env=unset user_in_env=unset"

if [ "$failures" -ne 0 ]; then
    exit 1
fi
echo "makefile env: 3 checks passed"
