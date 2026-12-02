# ADR 0031: Local production packaging

## Status
Accepted (2026-12-02, Phase 9b, local part). Decided under the owner's standing delegation
("proceed" on running 9b's packaging locally, with hosting deferred). The public part of 9b
(HTTPS, a public origin, secure cookies, a deploy script, who may register) stays deferred.

## Context
The web service runs the Vite dev server in production use: unminified modules, a file watcher,
and no caching, compression, or security headers. The API publishes port 8084 to the host, so
anything in front of it can be bypassed. Login and registration have no rate limit. The owner
wants the app self-contained, local, and free (`plan.md`), so this is about running the real
build on the owner's machine, not about hosting.

## Decision
1. **Web image stages.** `web/Dockerfile` gains a `build` stage (`pnpm build`, then gzip copies of
   text assets for `gzip_static`) and a `prod` stage on `nginx:1.30-alpine` that holds only the
   built files, the nginx config, `LICENSE`, and the notices. The dev server stays the default
   (last) stage, so `docker compose up`, `make test-web`, and `make lint-web` are unchanged.
2. **nginx config** (`web/nginx/`), listening on 5176 so the app keeps its URL:
   - SPA fallback to `index.html`; `index.html` is `no-cache`, hashed `/assets/*` are
     `max-age=31536000, immutable`, and a missing asset is a 404 rather than the page.
   - gzip, pre-compressed and on the fly. Brotli is not in the stock image; a custom build is not
     worth it locally.
   - Security headers on every page and asset: `Content-Security-Policy` (`default-src 'self'`;
     `style-src` allows inline styles, which the board library sets; no inline scripts),
     `X-Content-Type-Options`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`.
   - `/api/` is proxied to `api:8084`, resolved through Docker's DNS on each request so an API
     restart does not leave nginx with a stale address. `Host` is passed with its port so the
     API sees same-origin requests (CSRF and CORS unchanged). Responses are not buffered and the
     read timeout is 10 minutes, for the streamed export (ADR 0027). Bodies up to 10 MB.
   - `/actuator` is not proxied. `/healthz` answers for the container healthcheck.
   - **Rate limit:** `POST`s to `/api/auth/login` and `/api/auth/register` share one bucket per
     client address: 10 a minute with a burst of 5. Over it, a `429` with the API's error body
     shape (`status`, `error`, `message`, `path`) so the web app shows the message.
3. **`docker-compose.prod.yml`**, an override on `docker-compose.yml`: the web service builds
   `target: prod` and gets a healthcheck; the API's host port is removed (`!reset`), so the only way
   in is through nginx and its rate limit. Everything else, including the database volume, is the
   same project, so switching is a web and API recreate with no data change.
   `make prod-up` runs it. Setting `COMPOSE_FILE=docker-compose.yml:docker-compose.prod.yml` in
   `.env` (Compose's own variable, listed commented in `.env.example`) makes plain
   `docker compose up` and `make up` use it too.
4. **Session cookie stays `secure: false`.** Browsers drop secure cookies over plain HTTP on some
   hosts, and there is no TLS locally. It turns on with HTTPS in the public part of 9b.
5. **Test:** `make test-web-prod` (part of `make test`) builds the prod image and runs it against a
   stub API in a throwaway network, checking headers, compression, caching, the SPA fallback, the
   proxy, the hidden actuator, and the rate limit.

## Rationale
- nginx is the 9b plan's choice and the smallest piece that does static files, compression,
  headers, proxying, and rate limiting together. No new dependency in the app itself.
- A proxy-level limit protects both endpoints without API code or state; it only holds if the
  API is not reachable around it, hence the removed port.
- An override keeps one Compose file as the source of truth and makes the switch reversible.

## Consequences
- New image: `nginx:1.30-alpine` (BSD-2-Clause), listed in `THIRD_PARTY_NOTICES.md` and
  `docs/distribution.md`.
- In prod mode the API is not on `localhost:8084`; use `docker compose exec api curl …` or the app.
- Dev mode (`docker compose up`) keeps hot reload and has no rate limit; it is for development.
- Follow-ups for the public part: TLS, `secure` cookies, a production CORS origin, a deploy
  guide, and a registration policy.
