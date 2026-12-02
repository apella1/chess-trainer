# Stages (ADR 0031):
#   base/dev  Vite dev server with HMR. The default (last) stage: docker compose up, make test-web.
#   build     the static production build, with gzip copies for nginx's gzip_static.
#   prod      nginx serving the build and proxying /api (docker-compose.prod.yml).
#
# node:22-slim ships with a built-in "node" user (uid 1000, gid 1000).
# We use it rather than creating a new one to keep the image minimal.
FROM node:22-slim AS base

# The project's licence and third-party notices travel with the image (ADR 0029). `repo` is the
# repository root, a named build context (Compose additional_contexts, Makefile --build-context).
COPY --from=repo LICENSE THIRD_PARTY_NOTICES.md /usr/share/doc/chess-trainer/
LABEL org.opencontainers.image.title="chess-trainer-web" \
      org.opencontainers.image.licenses="GPL-3.0-or-later"

# Install pnpm as root before switching users
RUN npm install -g pnpm@10.28.2

# Create the working directory and give ownership to the node user.
# Must be done as root before USER is set.
RUN mkdir -p /app && chown -R node:node /app

WORKDIR /app

# Switch to the non-root node user for all subsequent steps
USER node

# Copy package files and install dependencies as the node user.
# Ownership is already correct from the chown above.
COPY --chown=node:node package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile

# Copy the rest of the source with correct ownership
COPY --chown=node:node . .

EXPOSE 5176

# --host 0.0.0.0 is required so Vite's port is accessible outside the container
CMD ["pnpm", "dev", "--host", "0.0.0.0"]

FROM base AS build
RUN pnpm build \
 && find dist -type f \( -name '*.js' -o -name '*.css' -o -name '*.html' -o -name '*.svg' -o -name '*.json' \) \
      -size +1k -exec gzip -k -9 {} \;

FROM nginx:1.30-alpine AS prod
COPY --from=repo LICENSE THIRD_PARTY_NOTICES.md /usr/share/doc/chess-trainer/
LABEL org.opencontainers.image.title="chess-trainer-web" \
      org.opencontainers.image.licenses="GPL-3.0-or-later"
RUN rm /etc/nginx/conf.d/default.conf
COPY nginx/ /etc/nginx/chess-trainer/
RUN ln -s /etc/nginx/chess-trainer/site.conf /etc/nginx/conf.d/site.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 5176
HEALTHCHECK --interval=10s --timeout=3s --retries=6 CMD wget -q -O /dev/null http://127.0.0.1:5176/healthz || exit 1

# The dev server stays the default target.
FROM base AS dev
