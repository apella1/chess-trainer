# ADR 0006: Tests and Lint Run in Containers by Default

## Status
Accepted (2026-11-29). Implementation: stabilization workstream S2.

## Context
Commit `e0a148c` switched `make test` and `make lint` to host toolchains. That needs JDK 25,
Python 3.12 with dev dependencies, pnpm, and Stockfish on the host. In practice:

- The development host had JDK 17 and no Gradle toolchain resolver, so API tests could not run.
- The host Python was 3.13, which differs from the 3.12 image.
- Stockfish was not installed, so every `@pytest.mark.engine` test was silently skipped.
- `web/` was not covered at all.

AGENTS rule 7 requires that tests pass from a clean checkout. Rule 6 requires deterministic,
fixture-based tests.

## Decision
- **`make test` and `make lint` are the canonical targets and run inside containers.** They need
  only Docker and Make on the host.
  - **Worker:** a `test` stage in `worker/Dockerfile` adds the dev dependencies to the same Python
    3.12 + Stockfish base as the runtime image. Engine tests always run.
  - **API:** Gradle runs in an `eclipse-temurin:25-jdk` container. The host Docker socket is
    mounted so Testcontainers can start Postgres. The Gradle cache lives in a dedicated named
    volume (never `pgdata`).
  - **Web:** `pnpm lint`, `tsc -b`, and Vitest run in the `node:22-slim` base used by
    `web/Dockerfile`.
- **`make test-local` and `make lint-local`** keep the faster host-toolchain path for developers
  who have the right versions installed. They are a convenience and do not count as phase
  verification.
- There is no hosted CI (owner decision, 2026-11-29). Verification runs these targets locally.

## Rationale
- Reproducible: the same versions run in tests and in production images.
- Closes the gap where engine tests never ran.
- Removes "works on my machine" differences between agents and hosts.

## Consequences
- The first run is slower (images build and the Gradle cache warms). Later runs are cached.
- Testcontainers inside a container needs the Docker socket and a host override
  (`TESTCONTAINERS_HOST_OVERRIDE=host.docker.internal` on Docker Desktop). Verify against current
  Testcontainers documentation when implementing (AGENTS rule 8).
- Test containers must use their own Compose project or `docker run`, never the live stack's
  volumes (AGENTS rule 11).
