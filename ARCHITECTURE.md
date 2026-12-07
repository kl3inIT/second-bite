# Second Bite architecture

System map and ownership boundaries for what is implemented today. Intended outcomes live in [docs/vision.md](docs/vision.md); planned work lives in [docs/roadmap.md](docs/roadmap.md). Detailed module contracts live in `docs/specs/<module>.md`, and cross-cutting runtime mechanics/traps live in [docs/internals/runtime-and-invariants.md](docs/internals/runtime-and-invariants.md).

## Deployables and runtime topology

- **Backend (`server/cmd/secondbite`):** single Go binary serving the HTTP/WebSocket API, running PostgreSQL migrations on startup, and processing transactional outbox jobs on River (`docs/runbooks/backend.md`).
- **Database & storage:** PostgreSQL 18 with PostGIS 3.6 holds all module tables (`identity_*`, `seller_*`, `offer_*`, `order_*`, `file_*`, `audit_events`, `stats_*`, `notification_*`) plus River outbox queues and `LISTEN/NOTIFY` fan-out. Uploaded photos live in PostgreSQL by default or in an S3-compatible store when configured.
- **Web app (`web/`):** Next.js application serving customer (`/vi`, `/en`), store operator (`/stores/...`), and admin (`/admin/...`) surfaces. Calls the backend at same-origin `/api/...` via the client generated from `api/openapi.yaml`, serves Web Push via `web/public/sw.js`, and renders Hanoi maps from the same-origin `/map/` PMTiles service (`docs/guidelines/web.md`).
- **Mobile app (`mobile/`):** Flutter customer app reading offers through a client generated from `api/openapi.yaml`, signing in via emailed code or Google with Bearer tokens stored in Keychain/Keystore (`docs/guidelines/mobile.md`).
- **Deployment:** container images (`server/Dockerfile`, `web/Dockerfile`) deployed via Docker Compose on a shared host — automatically to staging, manually to production after approval (`docs/runbooks/ci-cd.md`).

For cross-cutting auth, deletion cascade, guest order cookie, WebSocket/Web Push, and indexing invariants, see [docs/internals/runtime-and-invariants.md](docs/internals/runtime-and-invariants.md).

A script with no person behind it, such as the bot that sends the daily report, reads `GET /admin/reports` and `GET /admin/reports/workbook`, and nothing else, with a report key an admin made in the settings: a Bearer token starting `sbr_`, shown once, kept only as its SHA-256; it acts as no person and never passes an admin check ([platform](docs/specs/platform.md#the-caller), [identity](docs/specs/identity.md#operations)).

## Code and capability boundaries

Modules live under `server/internal/`; each root package is that module's published API.

| Module | Owns | Published API |
| --- | --- | --- |
| [`identity`](docs/specs/identity.md) | Accounts & roles (`customer`, `admin`), sign-in codes, Google links, username/password credentials, sessions, report keys (`identity_*`) | `Service`, `Authenticate` middleware, `AccountDays`, `AccountDeletedEvent` |
| [`seller`](docs/specs/seller.md) | Sellers, moderation status & history, soft delete, owners/staff, customer favourites, store feedback (`seller_*`) | `Service`, `Publishing`, `Publics`, `Blocked`, `IsActiveIn` |
| [`offer`](docs/specs/offer.md) | Surplus offers, seller dish catalogs, global offer settings (`offer_*`) | `Service` |
| [`order`](docs/specs/order.md) | Orders, status transitions, reviews, problem reports, order chat, live tickets, reminders, promotions & store payouts (`order_*`) | `Service` |
| [`file`](docs/specs/file.md) | Blob storage (PostgreSQL or S3) and uploaded JPEG photo variants (`file_*`) | `Service` (`Upload`, serve, `Claim`) |
| [`audit`](docs/specs/audit.md) | Transactional admin action log (`audit_events`) | `Service` (transactional record, address erasure) |
| [`stats`](docs/specs/stats.md) | Daily page views with rotating visitor salt and admin reports (`stats_*`) | None (HTTP endpoints only; reads from `identity`, `offer`, `order`, `seller`) |
| [`notification`](docs/specs/notification.md) | Admin-configured email delivery (SMTP/Brevo), email log, Web Push subscriptions & VAPID dispatch (`notification_*`) | `Service` (email, settings, `QueuePush`) |

`internal/platform` is shared technical infrastructure, not a domain module ([`docs/specs/platform.md`](docs/specs/platform.md)). It carries request caller helpers (`platform.CallerFrom`, `RequireCaller`, `RequireAdmin`) and the report key a script may send instead (`platform.ReportKeyFrom`, `ReportKeyMay`, `RequireReportReader`), so modules authorize without depending on `identity`.

### Allowed module dependencies

One line per module, naming the modules whose published API it may use, such as "- `seller` → `identity`". A module not listed may use none. `internal/platform` depends on no module, and every module may use it. The boundary test (`server/internal/boundaries_test.go`) reads this list.

- `file` → `identity`
- `identity` → `audit`, `notification`
- `notification` → `audit`
- `offer` → `audit`, `file`, `identity`, `seller`
- `order` → `audit`, `file`, `identity`, `notification`, `offer`, `seller`
- `seller` → `audit`, `file`, `identity`, `notification`
- `stats` → `identity`, `offer`, `order`, `seller`

## Repository contents

| Path | Holds today |
| --- | --- |
| `server/` | Go service (`cmd/secondbite`, `internal/`, `migrations/`) — [backend guideline](docs/guidelines/backend.md) |
| `web/` | Next.js app (`src/app/[locale]`, tokens from `DESIGN.md`, generated API client, unit & Playwright tests) — [web guideline](docs/guidelines/web.md) |
| `mobile/` | Flutter app, `packages/app_ui`, web preview `preview/`, generated OpenAPI client — [mobile guideline](docs/guidelines/mobile.md) |
| `api/` | `openapi.yaml` contract generated from backend operations and verified by tests |
| `infrastructure/` | Release Compose files, `deploy.sh`/`rollout.sh` + stand-in tests, DB backups, Hanoi PMTiles fetcher — [releases & delivery](docs/runbooks/ci-cd.md) |
| `compose.yaml` | Local PostgreSQL+PostGIS, Mailpit, and `s3` profile (VersityGW) |
| `.github/workflows/` | Backend, web, mobile, release, staging/production deploy, deployment-test, uptime, and GHCR cleanup workflows |
| `docs/` | Brief, vision, roadmap, conventions, guidelines, `internals/`, `specs/`, `tests/`, `runbooks/`, `decisions/`, `research/`, and increments |
| `.agents/skills/` | Vendored Go, Figma, shadcn, Flutter/Dart, and VGV skills ([sources](.agents/skills/SOURCES.md)) |
