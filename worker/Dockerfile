# Worker image: Python 3.12 + Stockfish.
#
# Stages:
#   base    - OS packages (Stockfish), uv, and locked runtime dependencies
#   test    - base + dev dependencies + tests; used by `make test-worker` / `make lint-worker`
#   runtime - base + source, runs as a non-root user (the Compose service targets this stage)
#
# Dependencies come from uv.lock (`uv sync --frozen`), so the image always matches the lockfile.
# The distro is pinned (trixie) so a base-image update cannot silently change the Stockfish
# version. The engine name and version are still recorded on every analysis_runs row.

FROM python:3.12-slim-trixie AS base

# Stockfish ends up at /usr/games/stockfish (world-executable).
# curl is used for Ollama reachability checks in the worker.
RUN apt-get update && \
    apt-get install -y --no-install-recommends \
        stockfish \
        curl \
    && rm -rf /var/lib/apt/lists/*

COPY --from=ghcr.io/astral-sh/uv:0.12.17 /uv /usr/local/bin/uv

WORKDIR /app

# Use the image's Python; never let uv download a different interpreter.
ENV UV_PYTHON_DOWNLOADS=never \
    UV_PROJECT_ENVIRONMENT=/opt/venv \
    UV_COMPILE_BYTECODE=1 \
    PATH=/opt/venv/bin:$PATH \
    PYTHONPATH=/app/src

# Lockfile first for layer caching. --no-install-project: install dependencies only;
# the worker package itself is imported from /app/src via PYTHONPATH.
COPY pyproject.toml uv.lock ./
RUN uv sync --frozen --no-dev --no-install-project


FROM base AS test
RUN uv sync --frozen --extra dev --no-install-project
COPY src/ src/
COPY tests/ tests/
CMD ["pytest", "-q"]


FROM base AS runtime

# The project's licence and third-party notices travel with the image (ADR 0029). `repo` is the
# repository root, a named build context (Compose additional_contexts, Makefile --build-context).
COPY --from=repo LICENSE THIRD_PARTY_NOTICES.md /usr/share/doc/chess-trainer/
LABEL org.opencontainers.image.title="chess-trainer-worker" \
      org.opencontainers.image.licenses="GPL-3.0-or-later"

# Dedicated non-root user; fixed UID/GID 1001 for consistency across rebuilds.
RUN groupadd --gid 1001 workergroup && \
    useradd --uid 1001 --gid workergroup --shell /bin/false --no-create-home worker

COPY --chown=worker:workergroup src/ src/
RUN chown -R worker:workergroup /app

USER worker

CMD ["python", "-m", "worker.main"]
