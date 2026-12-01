# Phase 12f: GPL-3.0 distribution audit

**Goal:** document what distributing the images would require for Stockfish and python-chess, and
make the app's licence information consistent and self-maintaining.
**Depends on:** Phase 9 (licence, notices, `/licenses`, ADR 0019).
**Status:** In progress. Decisions: [ADR 0029](../adr/0029_distribution_and_notice_upkeep.md).

## Deliverables
- `docs/distribution.md`: per-image contents and the GPL-3.0 checklist (licence, corresponding
  source, no further restrictions, LGPL, Apache NOTICE, Temurin).
- `LICENSE` and `THIRD_PARTY_NOTICES.md` inside every image, with an OCI licence label.
- One attribution text (`ATTRIBUTION` in `lib/brand.ts`) used by the footer, Settings → About, and
  `/licenses`; privacy text names Lichess.
- `scripts/check_notices.sh` in `make test-scripts`.

## Out of scope
Publishing images or source archives (Phase 9b); a licence scanner dependency.

## Contract changes
- Build: named context `repo` for the `api`, `worker`, and `web` images (Compose
  `additional_contexts`, Makefile `--build-context`). No endpoint, table, or env var.

## Tests
- `scripts/check_notices.sh` passes on the current manifests and fails when a dependency is
  missing (its own self-test).
- Web: the footer, Settings → About, and `/licenses` render the same attribution.

## Demo
1. `docker compose run --rm --no-deps worker ls /usr/share/doc/chess-trainer` lists `LICENSE` and
   `THIRD_PARTY_NOTICES.md`; the same for `api` and `web`.
2. Read `docs/distribution.md`.
3. Add a fake dependency to `web/package.json` and run `make test-scripts`: it names the missing
   notice.

## Acceptance checks
- [ ] Licensing documentation complies with GPL-3.0 (licence in each image, corresponding source
  documented per component, no further restrictions).
- [ ] The attribution matches Phase 9's footer (one text, everywhere).
