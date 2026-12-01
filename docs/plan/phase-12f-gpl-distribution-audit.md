# Phase 12f: GPL-3.0 distribution audit

**Goal:** document what distributing the images would require for Stockfish and python-chess, and
make the app's licence information consistent and self-maintaining.
**Depends on:** Phase 9 (licence, notices, `/licenses`, ADR 0019).
**Status:** Done (2026-12-01). Decisions: [ADR 0029](../adr/0029_distribution_and_notice_upkeep.md).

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
- [x] Licensing documentation complies with GPL-3.0 (licence in each image, corresponding source
  documented per component, no further restrictions). *`docs/distribution.md` covers GPL §4, §6
  (Stockfish 17-1 Debian source, python-chess 1.11.2 sdist, the project commit, Temurin), §10,
  LGPL, and Apache NOTICE; the versions it names were read from the built worker image. Clean-clone
  build and live: `api`, `worker`, and `web` hold `LICENSE` and `THIRD_PARTY_NOTICES.md` in
  `/usr/share/doc/chess-trainer/` and carry `org.opencontainers.image.licenses=GPL-3.0-or-later`.
  The audit read all 95 jars of the API image: AspectJ weaver (EPL-2.0 only, plus Apache-1.1) was
  GPL-incompatible and unused, so it is excluded (`LicenseCompatibilityTest`); the image now holds
  94 jars, all Apache-2.0, permissive, or used under a GPL-compatible option, listed in the notices.
  `make test-scripts` runs `check_notices.sh` (31 declared packages) and its self-test.*
- [x] The attribution matches Phase 9's footer (one text, everywhere). *`ATTRIBUTION` in
  `lib/brand.ts` renders in the footer, Settings → About, and `/licenses`; `attribution.test.tsx`
  checks the footer and `/licenses` (GPL v3.0 or later, the Lichess and public-domain data) and that
  the privacy notes name Lichess.*
- Verification: `make test` (API 122, worker 269 + 50 DB, web 149, scripts: backups 5, notices
  check and self-test) and `make lint` pass; clean-clone stack ran register, Lichess link and sync,
  and export without AspectJ; live rebuilt with no migration.
