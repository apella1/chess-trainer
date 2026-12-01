# ADR 0029: What distributing the images requires, and keeping the notices true

## Status
Accepted (2026-12-01, Phase 12f). Decided under the owner's delegation for the Phase 12
extensions and the standing request to "handle the issues on licenses". Builds on ADR 0019.

## Context
ADR 0019 licensed the project GPL-3.0-or-later and added `THIRD_PARTY_NOTICES.md` and `/licenses`.
The app runs locally and nothing is distributed today (owner: "everything self contained locally";
public deployment later). Phase 12f asks what **distributing the Docker images** would require for
Stockfish and python-chess, and that the attributions agree with each other.

The audit (2026-12-01) found:
- The built images carry neither `LICENSE` nor `THIRD_PARTY_NOTICES.md`. Package licence files are
  inside the images (`/usr/share/doc/stockfish/copyright`, Python `*.dist-info/licenses`, npm
  `node_modules/*/LICENSE`, jar `META-INF/LICENSE*`), but the project's own licence is not.
- The footer and `/licenses` call Stockfish and python-chess "GNU GPL v3.0"; the notices and the
  packages say GPL-3.0-**or-later**. Settings → About and the footer leave out the Lichess puzzle
  database (CC0) and the public-domain master games that `/licenses` lists.
- The privacy text says nothing but chess.com requests leave the computer; since Phase 12c the
  app also calls Lichess for a linked account.
- Nothing stops a new dependency from being added without a notice.

## Decision
1. **Every image carries the licence and notices.** `api`, `worker`, and `web` copy `LICENSE` and
   `THIRD_PARTY_NOTICES.md` into `/usr/share/doc/chess-trainer/` from a named build context `repo`
   (the repository root; `additional_contexts` in Compose, `--build-context repo=.` in the
   Makefile), and set `org.opencontainers.image.licenses="GPL-3.0-or-later"`.
2. **`docs/distribution.md`** is the checklist for anyone who would push or hand over an image: what
   each image contains, the GPL-3.0 obligations (§4 licence copy, §6 corresponding source, §10 no
   further restrictions), where the exact corresponding source of Stockfish (the Debian source
   package of the installed version), python-chess (the PyPI sdist of the locked version), and
   this project (the commit the image was built from) comes from, and the Apache-2.0 NOTICE,
   LGPL-3.0 (psycopg), and GPL-2.0 with Classpath Exception (Temurin) points.
3. **One attribution text.** `lib/brand.ts` holds `ATTRIBUTION` (engines: GPL-3.0-or-later; data:
   Lichess openings and puzzles CC0, master games public domain). The footer, Settings → About,
   and `/licenses` all render it; a web test checks they agree.
4. **The notices cannot fall behind silently.** `THIRD_PARTY_NOTICES.md` names each declared
   dependency by its package name; `scripts/check_notices.sh` (in `make test-scripts`, so in
   `make test`) fails when a dependency in `web/package.json`, `worker/pyproject.toml`, or
   `api/build.gradle.kts` is missing there.
5. Privacy text names Lichess for linked accounts.
6. **Transitive JVM libraries were audited jar by jar** (licence files and manifest in each jar,
   else the Maven POM; 95 jars). All are Apache-2.0, MIT, BSD, EDL (BSD-3-Clause), or dual-licensed
   with a GPL-compatible option (Logback LGPL-2.1; Jakarta Annotation/Transaction GPL-2.0 with
   Classpath Exception; Jakarta Persistence EDL), except **AspectJ weaver 1.9.25**: EPL-2.0 with no
   Secondary License in its `LICENSE-AspectJ.adoc`, plus Apache-1.1 BCEL code. The FSF lists both
   as GPL-incompatible. It came in only through `spring-boot-starter-data-jpa` → `spring-aspects`,
   and the app has no aspects (Spring's proxy-based AOP serves `@Transactional` and the
   repositories), so `api/build.gradle.kts` excludes `aspectjweaver` and `spring-aspects`. All 121
   API tests pass without them. The alternative, a GPL §7 additional permission for EPL libraries,
   would change the project licence and is left to the owner should a future dependency need it.

## Rationale
- Shipping the licence inside each image satisfies GPL §4 for whoever receives it, at no cost
  locally. Corresponding source cannot sensibly be baked into every image (the Stockfish source
  package alone is larger than the worker's Python layer), so the checklist says what to ship or
  offer alongside, which GPL §6(a)/(b) allow.
- A name check is crude but catches the real failure (a new package with no notice) and needs no
  new tool.

## Consequences
- Image builds need the `repo` context; `docker compose build` and the Makefile provide it. A bare
  `docker build ./api` fails with a clear "context not found" error.
- No distribution happens in this phase; the checklist is followed only if images are ever pushed
  (Phase 9b).
