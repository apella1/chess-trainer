# Distributing Chess Trainer images

Nothing is distributed today: every image is built on the machine that runs it
([ADR 0029](adr/0029_distribution_and_notice_upkeep.md)). Building and running the app privately
carries no licence obligations. This page is the checklist for the day an image is pushed to a
registry or handed to someone else (Phase 9b), because then GPL-3.0 applies to what you convey.

## What each image contains

| Image | Notable contents | Licences that carry obligations |
|---|---|---|
| `worker` | Python 3.12, Stockfish 17 (Debian package), python-chess, psycopg, the worker source | Stockfish and python-chess: GPL-3.0-or-later. psycopg: LGPL-3.0-only. The image as a whole is a GPL-3.0 work |
| `api` | Eclipse Temurin 25 JRE, the Spring Boot jar (Spring, Hibernate, Flyway, Jackson, Kotlin, pgjdbc, and their libraries), bundled content (Lichess puzzles CC0, public-domain master games) | Temurin: GPL-2.0 with Classpath Exception. Apache-2.0 jars: keep their `NOTICE` files (66 of the 95 jars carry one). Dual-licensed jars are used under their GPL-compatible option (see the notices). The project code: GPL-3.0-or-later |
| `web` (dev stage) | Node 22, the Vite dev server, `node_modules` | MIT/ISC/BSD/Apache-2.0: keep the notices (each package's `LICENSE` is in `node_modules`). The project code: GPL-3.0-or-later |
| `web` (`prod` stage, ADR 0031) | nginx 1.30 on Alpine, the built app (bundled React and the other web dependencies, minified) | nginx: BSD-2-Clause. The bundled dependencies' licences are MIT/ISC/BSD/Apache-2.0: keep their notices (this file's Web app section). Alpine packages: their own licences. The project code: GPL-3.0-or-later |

Every image carries `LICENSE` and `THIRD_PARTY_NOTICES.md` in `/usr/share/doc/chess-trainer/` and
the label `org.opencontainers.image.licenses=GPL-3.0-or-later`.

## Checklist before conveying an image

1. **Licence text (GPL §4).** Already in the image (`/usr/share/doc/chess-trainer/LICENSE`); also
   state the licence wherever the image is published.
2. **Corresponding source (GPL §6).** Ship it alongside the image, or include a written offer
   valid for at least three years. For the exact versions in the image:
   - This project: the commit the image was built from (tag it, and publish the repository or a
     source archive of that commit).
   - Stockfish: `docker run --rm <worker-image> dpkg -s stockfish | grep Version`, then the Debian
     source package of that version (`apt-get source stockfish=<version>` on Debian trixie, or
     snapshot.debian.org). Upstream: https://github.com/official-stockfish/Stockfish.
   - python-chess: the sdist of the version in `worker/uv.lock` from PyPI
     (https://pypi.org/project/chess/).
   - Temurin: unmodified; point to https://adoptium.net/ (source at github.com/adoptium).
3. **No further restrictions (GPL §10).** Do not add terms that limit what recipients may do with
   the image or its source.
4. **LGPL-3.0 (psycopg).** It is used unmodified as a Python package; recipients can replace it
   with `pip`, which is all LGPL §4 asks for here. Keep its licence (in its `dist-info`).
5. **Apache-2.0 NOTICE files.** The Spring Boot jar keeps each library's `META-INF/NOTICE*`; do
   not strip them when repackaging.
6. **Data.** The Lichess openings and puzzles are CC0 and the master games are public domain; no
   obligation, but keep the attribution in the notices.
7. **Not in the images.** Ollama, the LLM weights, PostgreSQL, and optional Maia/lc0 are pulled or
   installed by whoever runs the app; their licences are listed in the notices.
8. **No GPL-incompatible library.** AspectJ weaver (EPL-2.0 only) is excluded from the build
   (ADR 0029). Before adding a JVM dependency, check its licence and its transitive ones the same
   way; the notices list the non-Apache ones.
9. **Keep the notices true.** `make test` runs `scripts/check_notices.sh`, which fails when a
   declared dependency is missing from `THIRD_PARTY_NOTICES.md`. Update the version columns when
   upgrading.
