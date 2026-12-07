# Runtime mechanics and cross-cutting invariants

Durable cross-cutting behaviors and non-obvious traps shared across `server/`, `web/`, and `mobile/`. Per-module contracts live in `docs/specs/<module>.md`; operational commands live in `docs/runbooks/`.

## Backend startup and CLI commands

- Single Go binary `secondbite` (`server/cmd/secondbite`): reads config, opens a PostgreSQL pool, runs pending migrations under a lock, starts River outbox listeners, and serves HTTP until `SIGINT`/`SIGTERM` with graceful drain.
- Operator subcommands: `secondbite email configure`, `secondbite admin grant`, `secondbite admin revoke` (refuses to revoke the last admin), and `secondbite push keys` (generates VAPID keys).
- Every HTTP error (including unknown routes) returns RFC 9457 Problem Details with a `code` and `requestId`; every request carries `X-Request-Id` / `request_id`. Probes are `/livez` and `/readyz`.

## Authentication, accounts, and deletion cascade

- Three sign-in paths issue `Authorization: Bearer` session tokens: 6-digit emailed code (SMTP or Brevo; Mailpit in dev), Google, or username + password (argon2id, rate-limited per IP and username).
- **Username-only account trap:** accounts created with a username have no email, cannot be made admin, change passwords using the old password, and delete using their password instead of an emailed code (`docs/specs/identity.md`).
- **Report keys (#281, #284):** a Bearer token starting `sbr_` is a report key, not a session; it reaches only `GET /admin/reports`, `GET /admin/reports/workbook`, `GET /admin/shift-reports` and `GET /admin/shift-reports/export` (allow-list `platform.ReportKeyMay`, checked before routing and by the admin group), gets 403 `PLATFORM_REPORT_KEY_REFUSED` everywhere else, and is kept apart from the caller so `RequireAdmin`/`RequireCaller` never pass it (`docs/specs/platform.md`).
- **Admin safety:** an admin cannot revoke themselves, and the last admin cannot be revoked. Every admin action is written to `audit_events` in the same DB transaction as the mutation.
- **Deletion cascade:** deleting an account removes the account, sessions, Google link, and address-bound emails synchronously, then fans out via the River transactional outbox so `seller` removes memberships/favourites (blocking owned sellers), `order` follows, and `file` removes unused photos.

## Orders, guest access, live updates, and Web Push

- **Guest orders:** customers may check out without signing in. Multi-seller carts split into one order per seller under one checkout; unauthenticated access is held in the `secondbite_orders` httpOnly cookie (`web/src/features/orders/order-access.ts`).
- **Live socket:** `GET /live` (WebSocket) delivers order/chat notices using short-lived single-use tickets minted by the API, fanned out across server instances via PostgreSQL `LISTEN/NOTIFY` (`docs/specs/platform.md#the-live-socket`). Order chat messages expire 30 days after the pickup window.
- **Direct VAPID Web Push:** `order` enqueues pushes inside the mutation's DB transaction via `notification.QueuePush`. `notification` sends directly to browser push services with VAPID keys (no push SaaS). Without `SECONDBITE_PUSH_PUBLIC_KEY` (which also requires `SECONDBITE_SITE_URL`), Web Push is disabled. Push subscriptions follow `/live` topics proven with live tickets (7-day TTL). On iOS, Safari only enables Web Push after the site is added to the Home Screen via the web app manifest (`web/public/sw.js`).

## Media, maps, and web indexing

- **Photos:** uploaded photos are re-encoded as metadata-stripped JPEGs in two sizes (`/photos/{id}/1600.jpg`, `/400.jpg`), stored in PostgreSQL by default or an S3-compatible store when configured (`file` module).
- **Map tiles:** seller pinning uses MapLibre (`react-map-gl`) over a self-hosted PMTiles extract of Hanoi served at `/map/` on the same origin, bounded to Hanoi (`infrastructure/map/fetch.sh`).
- **Same-origin API proxy:** `web/` calls `/api/...` on its own origin through the OpenAPI-generated client; Next.js proxies `/api/...` to the Go server in development.
- **SEO / indexing trap:** `/robots.txt` allows crawlers **only** when `SECONDBITE_INDEXABLE=true` (set in production Compose only; `web/src/app/robots.ts`). Private pages emit `noindex`; public pages emit `/vi` & `/en` alternates, canonical URLs, JSON-LD, and appear in `/sitemap.xml`.
