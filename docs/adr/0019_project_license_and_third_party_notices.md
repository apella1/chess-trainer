# ADR 0019: Project license (GPL-3.0-or-later) and third-party notices
## Status
Accepted (2026-11-30, owner asked for the license issues to be handled in Phase 9)
## Context
The repository is public on GitHub but has no `LICENSE` file, so the code is "all rights
reserved" by default. The worker imports python-chess (GPL-3.0-or-later) and runs Stockfish
(GPL-3.0, Debian package in the worker image). Phase 9 asks for GPL-3.0 notices in the footer.
ADR 0012 also left a provenance gap: `worker/src/worker/data/openings.json` holds 114 openings of
unrecorded origin, so its license cannot be shown.

Licenses were checked on 2026-11-30 (AGENTS rule 8):
- Web (production dependencies, `pnpm licenses list --prod`): MIT, ISC, BSD-2/3-Clause,
  Apache-2.0, 0BSD; `victory-vendor` is MIT AND ISC AND BSD-3-Clause. MPL-2.0 appears only in
  `lightningcss`, a build tool that is not shipped in the bundle. No GPL code.
- Worker (installed package metadata in the worker image): python-chess 1.11.2 GPL-3.0+;
  psycopg, psycopg-binary, and psycopg-pool 3.3 LGPL-3.0-only; certifi MPL-2.0; the rest MIT,
  BSD, Apache-2.0, or PSF-2.0. Stockfish 17 (Debian `stockfish` 17-1): GPL-3.0-or-later; its NNUE
  networks are CC0 (`/usr/share/doc/stockfish/copyright`).
- API (Maven POMs in the Gradle cache): Spring Framework, Spring Boot, Hibernate ORM 7, Kotlin,
  Flyway Apache-2.0; PostgreSQL JDBC BSD-2-Clause. The Spring Session 4.1.1 POM names a "Broadcom
  Foundation License", but the jar ships the Apache-2.0 text in `META-INF/LICENSE.txt` and the
  official repository (`spring-projects/spring-session`) is Apache-2.0; the POM label is a
  metadata error. Temurin JDK: GPL-2.0 with Classpath Exception.
- Opening data: `lichess-org/chess-openings` is CC0-1.0 (GitHub license API, commit
  `48a8c0e733facfdc9a3723fe882e51ec28014074`).
## Decision
- The project is licensed **GPL-3.0-or-later** (`LICENSE` holds the GPL-3.0 text).
- `THIRD_PARTY_NOTICES.md` lists every bundled component with its license and source. The web app
  shows the same facts on a public `/licenses` page, linked from the landing-page footer and from
  Settings.
- `openings.json` is regenerated from `lichess-org/chess-openings` at the commit above by
  `scripts/update_openings.py`, which records the source and commit in the file. The worker now
  bundles the whole dataset instead of 114 lines.
- The full dataset also names trap lines that contain real errors (for example the
  Blackburne–Kostić Gambit's 4.Nxe5??). An ECO book move is therefore `book` only while it loses
  less than the band's mistake threshold, the same limit as the opening window; this amends
  ADR 0013, which forgave book moves whatever the loss. Measured on the live data (2026-11-30):
  with the old rule the new book would have hidden 9 of the user's mistakes, all of them losing at
  least the band's mistake threshold; with the new rule none are hidden, and 2 of 45,841 existing
  `book` moves become errors.
- Because the book and the rule change, `classify.CLASSIFIER_VERSION` becomes `7`, and existing
  games are re-derived from their stored evals (ADR 0018).
## Rationale
- python-chess is GPL-3.0-or-later and is imported by the worker, so the worker is a combined
  work; GPL-3.0-or-later for the whole project is the simplest license that clearly permits
  publishing the source and, later, the images. All other licenses above are compatible with it
  (Apache-2.0 and LGPL-3.0 are GPLv3-compatible; MPL-2.0 allows combination; CC0 and the
  permissive licenses impose no conflict).
- A public licenses page satisfies the footer requirement without copying license texts into the
  UI; the full texts stay in `LICENSE`, the packages, and the linked sources.
- Regenerating the opening data from a CC0 source closes the provenance gap instead of documenting
  an unknown.
## Consequences
- Contributions are GPL-3.0-or-later.
- Distributing images later (Phase 9b, ADR 0012's Maia note) must ship or offer the corresponding
  source for GPL components; the notices file links each source.
- Classifier version `7`; all analyzed games get a new re-derived run on the next worker start.
