# Third-party notices

Chess Trainer is free software, licensed under the GNU General Public License, version 3 or (at
your option) any later version (`LICENSE`, ADR 0019). It is built on the components below. Licenses
were checked on 2026-11-30 from each package's own metadata and license files; the method is in
ADR 0019. Full license texts ship with each package and are available at the linked sources.

The app runs locally: no component below is distributed as a hosted service by this project.
Docker images are built on your machine from the sources in this repository; each one carries this
file and `LICENSE` in `/usr/share/doc/chess-trainer/`. Before pushing or handing over an image,
follow [docs/distribution.md](docs/distribution.md) (ADR 0029).

## Chess engine and chess logic (worker image)

| Component | Version | License | Source |
|---|---|---|---|
| Stockfish (Debian package `stockfish`) | 17 (17-1) | GPL-3.0-or-later | https://github.com/official-stockfish/Stockfish, Debian source package `stockfish` |
| Stockfish NNUE networks (inside the package) | 17 | CC0-1.0 | https://tests.stockfishchess.org/nns |
| python-chess (`chess`) | 1.11.2 | GPL-3.0-or-later | https://github.com/niklasf/python-chess |
| Lichess chess-openings (`worker/src/worker/data/openings.json`) | commit `48a8c0e7` | CC0-1.0 | https://github.com/lichess-org/chess-openings |
| Lichess puzzle database, 680-puzzle subset (`api/src/main/resources/content/lichess_puzzles.json`) | file of 2026-11-11 | CC0-1.0 | https://database.lichess.org/#puzzles |
| Master game scores, 1851–1907 (`api/src/main/resources/content/master_games.pgn`) | 5 games | Public domain | The Wikipedia article named in each game's `Source` header (moves only) |

Stockfish is GPL-3.0: its source is available from the official repository above and from the
Debian archive (`apt-get source stockfish`). If you redistribute a built worker image, you must
offer that corresponding source too.

## Worker (Python)

| Component | Version | License | Source |
|---|---|---|---|
| psycopg, psycopg-binary, psycopg-pool | 3.3 | LGPL-3.0-only | https://psycopg.org/ |
| pydantic, pydantic-core, pydantic-settings | 2.14 / 2.16 | MIT | https://github.com/pydantic/pydantic |
| httpx, httpcore | 0.29 / 1.0 | BSD-3-Clause | https://github.com/encode/httpx |
| certifi | 2026.11.20 | MPL-2.0 | https://github.com/certifi/python-certifi |
| anyio, h11, annotated-types, typing-inspection | — | MIT | PyPI |
| idna, python-dotenv | — | BSD-3-Clause | PyPI |
| typing_extensions | — | PSF-2.0 | PyPI |
| Python | 3.12 | PSF-2.0 | https://www.python.org/ |

Exact versions are pinned in `worker/uv.lock`.

## API (Kotlin / JVM)

| Component | Version | License | Source |
|---|---|---|---|
| Spring Boot | 4.1.2 | Apache-2.0 | https://github.com/spring-projects/spring-boot |
| Spring Framework | 7.0.10 | Apache-2.0 | https://github.com/spring-projects/spring-framework |
| Spring Security | 7.1.2 | Apache-2.0 | https://github.com/spring-projects/spring-security |
| Spring Session JDBC | 4.1.1 | Apache-2.0 (the POM's "Broadcom Foundation License" label is a metadata error; see ADR 0019) | https://github.com/spring-projects/spring-session |
| Hibernate ORM | 7.4.13 | Apache-2.0 | https://github.com/hibernate/hibernate-orm |
| Flyway (community) | 12.4.0 | Apache-2.0 | https://github.com/flyway/flyway |
| Jackson | 3.1.7 | Apache-2.0 | https://github.com/FasterXML/jackson |
| Kotlin standard library and reflect | 2.3.21 | Apache-2.0 | https://github.com/JetBrains/kotlin |
| PostgreSQL JDBC driver | 42.7.14 | BSD-2-Clause | https://github.com/pgjdbc/pgjdbc |
| Eclipse Temurin JDK | 25 | GPL-2.0-only with Classpath Exception | https://adoptium.net/ |

The jar's other libraries were checked one by one on 2026-12-01 (each jar's own licence files and
manifest, else its Maven POM; ADR 0029). Besides the Apache-2.0 majority:

| Library (in the API jar) | License used here | Note |
|---|---|---|
| Logback 1.5 | LGPL-2.1 (of EPL-2.0 OR LGPL-2.1) | The LGPL option is GPL-3.0 compatible |
| Jakarta Annotation, Transaction APIs | GPL-2.0 with Classpath Exception (of EPL-2.0 OR GPL-2.0+CE) | |
| Jakarta Persistence API | EDL-1.0 (BSD-3-Clause) (of EPL-2.0 OR EDL-1.0) | |
| JAXB, Jakarta XML Binding and Activation, Angus Activation, istack, txw2 | EDL-1.0 (BSD-3-Clause) | |
| ANTLR 4 runtime | BSD-3-Clause | |
| SLF4J, jul-to-slf4j, Checker Qual | MIT | |
| HdrHistogram | BSD-2-Clause or CC0-1.0 | |
| ~~AspectJ weaver~~ | — | **Excluded from the build.** EPL-2.0 without a Secondary License, with Apache-1.1 parts: not GPL-3.0 compatible, and the app does not use it |

## Web app

| Component | Version | License | Source |
|---|---|---|---|
| React, React DOM | 19.2 | MIT | https://github.com/facebook/react |
| React Router | 7.18 | MIT | https://github.com/remix-run/react-router |
| TanStack Query | 5.105 | MIT | https://github.com/TanStack/query |
| Redux Toolkit, React Redux | 2.9 / 9.2 | MIT | https://github.com/reduxjs/redux-toolkit |
| chess.js | 1.4 | BSD-2-Clause | https://github.com/jhlywa/chess.js |
| react-chessboard | 5.12 | MIT | https://github.com/Clariity/react-chessboard |
| Recharts (with d3 modules, ISC) | 3.10 | MIT | https://github.com/recharts/recharts |
| Tailwind CSS | 4.1 | MIT | https://github.com/tailwindlabs/tailwindcss |
| Lucide icons | 0.548 | ISC | https://github.com/lucide-icons/lucide |
| clsx, tailwind-merge | — | MIT | npm |
| class-variance-authority | 0.7 | Apache-2.0 | https://github.com/joe-bell/cva |

All production web dependencies are MIT, ISC, BSD, Apache-2.0, or 0BSD (`pnpm licenses list
--prod`). Exact versions are pinned in `web/pnpm-lock.yaml`.

In production mode (ADR 0031) the web image is nginx serving the minified build:

| Component | Version | License | Source |
|---|---|---|---|
| nginx (`nginx:1.30-alpine` image) | 1.30 | BSD-2-Clause | https://nginx.org/LICENSE |

## Services you run yourself

These are not bundled in this repository's images; Docker or your system provides them.

| Component | License | Source |
|---|---|---|
| PostgreSQL 16 (`postgres:16` image) | PostgreSQL License | https://www.postgresql.org/ |
| Ollama (on the host) | MIT | https://github.com/ollama/ollama |
| LLM weights you pull into Ollama (default `qwen3:8b`) | the model's own license (Qwen3: Apache-2.0) | https://ollama.com/library |
| Optional: another OpenAI-compatible model server or hosted AI service (ADR 0043, off by default) | that server's or service's own license and terms; a hosted service receives game facts and coach questions | your choice, set in `.env` |
| Optional Maia weights and lc0 (ADR 0012, off by default) | GPL-3.0 | https://github.com/CSSLab/maia-chess, https://github.com/LeelaChessZero/lc0 |

## Declared dependencies

Each package declared in a manifest, by its package name, and the row above that covers it.
`make test` (`scripts/check_notices.sh`, ADR 0029) fails when a declared package is missing here.

| Manifest | Package | Covered by |
|---|---|---|
| `web/package.json` | `react`, `react-dom` | React, React DOM |
| `web/package.json` | `react-router-dom` | React Router |
| `web/package.json` | `@tanstack/react-query` | TanStack Query |
| `web/package.json` | `@reduxjs/toolkit`, `react-redux` | Redux Toolkit, React Redux |
| `web/package.json` | `chess.js` | chess.js |
| `web/package.json` | `react-chessboard` | react-chessboard |
| `web/package.json` | `recharts` | Recharts |
| `web/package.json` | `tailwindcss`, `@tailwindcss/vite` | Tailwind CSS |
| `web/package.json` | `lucide-react` | Lucide icons |
| `web/package.json` | `clsx`, `tailwind-merge` | clsx, tailwind-merge |
| `web/package.json` | `class-variance-authority` | class-variance-authority |
| `worker/pyproject.toml` | `chess` | python-chess |
| `worker/pyproject.toml` | `psycopg` | psycopg |
| `worker/pyproject.toml` | `pydantic`, `pydantic-settings` | pydantic |
| `worker/pyproject.toml` | `httpx` | httpx |
| `api/build.gradle.kts` | `org.springframework.boot:spring-boot-starter-actuator`, `org.springframework.boot:spring-boot-starter-data-jpa`, `org.springframework.boot:spring-boot-starter-flyway`, `org.springframework.boot:spring-boot-starter-security`, `org.springframework.boot:spring-boot-starter-session-jdbc`, `org.springframework.boot:spring-boot-starter-validation`, `org.springframework.boot:spring-boot-starter-webmvc` | Spring Boot, Spring Framework, Spring Security, Spring Session JDBC, Hibernate ORM, Flyway |
| `api/build.gradle.kts` | `org.flywaydb:flyway-database-postgresql` | Flyway |
| `api/build.gradle.kts` | `org.jetbrains.kotlin:kotlin-reflect` | Kotlin standard library and reflect |
| `api/build.gradle.kts` | `tools.jackson.module:jackson-module-kotlin` | Jackson |
| `api/build.gradle.kts` | `org.postgresql:postgresql` | PostgreSQL JDBC driver |
