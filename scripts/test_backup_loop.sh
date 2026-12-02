#!/bin/sh
# Tests for backup_loop.sh (ADR 0027), run by `make test-scripts` in the postgres:16 image.
# A stub pg_dump on PATH stands in for the database.
set -eu
script="$(dirname "$0")/backup_loop.sh"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
fail() { echo "FAIL: $1" >&2; exit 1; }

mkdir -p "$tmp/bin" "$tmp/backups/scheduled"
printf '#!/bin/sh\necho dump-data\n' > "$tmp/bin/pg_dump"
printf '#!/bin/sh\nexit 1\n' > "$tmp/bin/pg_dump_fails"
chmod +x "$tmp/bin/pg_dump" "$tmp/bin/pg_dump_fails"
export PGDATABASE=chess_trainer BACKUP_DIR="$tmp/backups/scheduled" BACKUP_KEEP=3 BACKUP_INTERVAL_HOURS=24

# A manual backup next to the scheduled ones, and 5 old scheduled dumps.
echo manual > "$tmp/backups/chess_trainer_20260101_000000.dump"
for d in 01 02 03 04 05; do
    f="$BACKUP_DIR/chess_trainer_202611${d}_000000.dump"
    echo old > "$f"
    touch -d "2026-11-$d" "$f"
done

# 1. Retention keeps the newest 3 and never touches the manual dump.
PATH="$tmp/bin:$PATH" sh "$script" prune >/dev/null
[ "$(ls "$BACKUP_DIR" | wc -l)" -eq 3 ] || fail "prune kept $(ls "$BACKUP_DIR" | wc -l), want 3"
[ -f "$BACKUP_DIR/chess_trainer_20261105_000000.dump" ] || fail "newest dump was pruned"
[ ! -f "$BACKUP_DIR/chess_trainer_20261101_000000.dump" ] || fail "oldest dump survived"
[ -f "$tmp/backups/chess_trainer_20260101_000000.dump" ] || fail "manual backup was touched"

# 2. The newest dump is old, so a check dumps and then prunes back to 3.
PATH="$tmp/bin:$PATH" sh "$script" once >/dev/null
[ "$(ls "$BACKUP_DIR" | wc -l)" -eq 3 ] || fail "after a dump there are $(ls "$BACKUP_DIR" | wc -l), want 3"
new=$(ls "$BACKUP_DIR" | sort -r | head -n 1)
[ "$(cat "$BACKUP_DIR/$new")" = dump-data ] || fail "the new dump holds the wrong data"
[ -z "$(find "$BACKUP_DIR" -name '*.partial')" ] || fail "a partial file was left"

# 3. A fresh dump exists, so the next check does nothing.
before=$(ls "$BACKUP_DIR")
PATH="$tmp/bin:$PATH" sh "$script" once >/dev/null
[ "$(ls "$BACKUP_DIR")" = "$before" ] || fail "dumped although the newest dump is fresh"

# 4. A failed dump leaves no partial file and keeps the existing dumps.
touch -d "2026-11-06" "$BACKUP_DIR"/*.dump
ln -sf "$tmp/bin/pg_dump_fails" "$tmp/bin/pg_dump"
PATH="$tmp/bin:$PATH" sh "$script" once >/dev/null 2>&1
[ -z "$(find "$BACKUP_DIR" -name '*.partial')" ] || fail "a failed dump left a partial file"
[ "$(ls "$BACKUP_DIR")" = "$before" ] || fail "a failed dump changed the dumps"

# 5. Invalid settings are refused.
if BACKUP_KEEP=0 sh "$script" prune >/dev/null 2>&1; then fail "BACKUP_KEEP=0 was accepted"; fi

# 6. Health: a fresh dump is healthy; one older than the interval plus two checks is not.
touch "$BACKUP_DIR"/*.dump
sh "$script" health >/dev/null || fail "a fresh dump is reported unhealthy"
touch -d "@$(( $(date +%s) - 24 * 3600 - 2 * 600 - 60 ))" "$BACKUP_DIR"/*.dump
if sh "$script" health >/dev/null 2>&1; then fail "a stale dump is reported healthy"; fi

# 7. Health with no dumps at all is unhealthy; with backups off it is healthy.
empty="$tmp/empty"
mkdir -p "$empty"
if BACKUP_DIR="$empty" sh "$script" health >/dev/null 2>&1; then fail "no dumps is reported healthy"; fi
BACKUP_DIR="$empty" BACKUP_INTERVAL_HOURS=0 sh "$script" health >/dev/null || fail "backups off is reported unhealthy"

echo "backup_loop.sh: 7 checks passed"
