#!/bin/sh
# Scheduled database backups (ADR 0027), run by the `backup` Compose service on postgres:16.
#
#   backup_loop.sh          check every BACKUP_CHECK_SECONDS; dump when the newest scheduled dump
#                           is older than BACKUP_INTERVAL_HOURS, then keep the newest BACKUP_KEEP
#   backup_loop.sh once     one check (dump if due, then prune)
#   backup_loop.sh prune    only prune
#   backup_loop.sh health   container healthcheck: healthy when backups are off, or the newest
#                           scheduled dump is younger than BACKUP_INTERVAL_HOURS plus two checks
#
# Connection: PGHOST, PGUSER, PGPASSWORD, PGDATABASE. Dumps go to BACKUP_DIR
# (default /backups/scheduled) as <db>_<UTC yyyymmdd_HHMMSS>.dump, the format and naming of
# `make backup`. Only BACKUP_DIR/*.dump is ever pruned; nothing else is touched.
set -eu

dir="${BACKUP_DIR:-/backups/scheduled}"
interval_h="${BACKUP_INTERVAL_HOURS:-24}"
keep="${BACKUP_KEEP:-7}"
check_s="${BACKUP_CHECK_SECONDS:-600}"

case "$keep" in ''|*[!0-9]*|0) echo "BACKUP_KEEP must be a whole number of at least 1" >&2; exit 2 ;; esac
case "$interval_h" in ''|*[!0-9]*) echo "BACKUP_INTERVAL_HOURS must be a whole number" >&2; exit 2 ;; esac

mkdir -p "$dir"

# Newest first; timestamps in the names sort the same way as time.
dumps() { find "$dir" -maxdepth 1 -type f -name '*.dump' | sort -r; }

prune() {
    dumps | tail -n +"$((keep + 1))" | while IFS= read -r f; do
        rm -f -- "$f" && echo "Pruned $f"
    done
}

due() {
    newest=$(dumps | head -n 1)
    [ -z "$newest" ] && return 0
    age=$(( $(date +%s) - $(stat -c %Y "$newest") ))
    [ "$age" -ge $((interval_h * 3600)) ]
}

dump() {
    f="$dir/${PGDATABASE}_$(date -u +%Y%m%d_%H%M%S).dump"
    if pg_dump -Fc > "$f.partial"; then
        mv "$f.partial" "$f"
        echo "Backup written: $f ($(du -h "$f" | cut -f1))"
        prune
    else
        rm -f "$f.partial"
        echo "Backup FAILED; retrying at the next check" >&2
    fi
}

check() { if due; then dump; fi; }

health() {
    if [ "$interval_h" = 0 ]; then echo "healthy: scheduled backups are off"; return 0; fi
    newest=$(dumps | head -n 1)
    if [ -z "$newest" ]; then echo "unhealthy: no scheduled dump yet" >&2; return 1; fi
    age=$(( $(date +%s) - $(stat -c %Y "$newest") ))
    limit=$((interval_h * 3600 + 2 * check_s))
    if [ "$age" -gt "$limit" ]; then
        echo "unhealthy: the newest dump is ${age} s old (limit ${limit} s): backups are failing" >&2
        return 1
    fi
    echo "healthy: the newest dump is ${age} s old"
}

case "${1:-loop}" in
    prune) prune ;;
    once) check ;;
    health) health ;;
    loop)
        if [ "$interval_h" = 0 ]; then
            echo "Scheduled backups are off (BACKUP_INTERVAL_HOURS=0)"
            exec sleep infinity
        fi
        echo "Scheduled backups: every ${interval_h} h into $dir, keeping $keep"
        while true; do
            check || true
            sleep "$check_s"
        done
        ;;
    *) echo "usage: backup_loop.sh [loop|once|prune|health]" >&2; exit 2 ;;
esac
