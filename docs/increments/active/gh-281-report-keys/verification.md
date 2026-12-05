# Report keys: verification

Run on 5 December 2026 on an arm64 worker, PostgreSQL 18 with PostGIS 3 in Docker (an arm64 build of the compose image's packages), Mailpit and VersityGW at the compose versions; no secret or real key appears below.

| Command | Result |
| --- | --- |
| `go test ./cmd/secondbite -run 'TestService/while_running/a_report_key'` at `414fe543` (tests only) | Fails: `status 404, want 403` on `POST /admin/report-keys` (`PLATFORM_ROUTE_NOT_FOUND`) |
| The same at the head | Passes |
| `go test -p 2 -count=1 ./...` (server) | Every package `ok` |
| `golangci-lint run ./...` (v2.15.0) | 0 issues |
| `go tool sqlc diff`, `go mod tidy -diff`, `go tool govulncheck ./...` with go.mod's Go, the released-migrations check against `origin/main` | Clean; no vulnerabilities; no migration on `main` changed |
| `go test ./cmd/secondbite -run TestOpenAPIDocumentIsCurrent` | Passes after `-update` |
| `pnpm check` (tokens, messages, API client, oxlint, prettier, typecheck, unit tests, knip) | Passes |
| Playwright `admin-report-keys.spec.ts` at `0abe5f8f` (tests only) | Fails on both projects: no heading "Cài đặt" (the page does not exist) |
| Playwright `admin-report-keys`, `admin-email`, `admin-order-limits`, `admin-audit`, `admin-shell`, `admin-reports` at the head, mobile and desktop | 57 passed, 1 skipped (as on `main`) |
| Mobile: `flutter gen-l10n`, `swagger_parser`, `build_runner`, `dart format lib/core/api`, `dart format --set-exit-if-changed .`, `flutter analyze` (Flutter 3.47.7) | Client regenerated; formatted; no issues |

The scenario the server test exercises: a customer is refused making and revoking a key (403); an admin makes one (201, `sbr_` and 43 base64url characters, prefix its first eight, one `report_key.create` event); the row holds the key's SHA-256 and no column holds the key; the key reads `/admin/reports?since=&until=` (two days) and `/admin/reports/workbook` (200, the Excel type); `last_used_at` is set, and moves again when set two hours back; every other admin operation of the contract, `/admin/shift-reports/export`, `/admin/reports/export`, `/admin/reports/csv`, `/admin/reports/analysis`, `/admin/accounts`, `POST /admin/admins`, `POST /admin/report-keys`, `POST /orders`, `POST /stats/views`, `GET /accounts/me`, `/admin/reports/`, `POST /admin/reports` answer 403 `PLATFORM_REPORT_KEY_REFUSED` and `HEAD /admin/reports` 403; the list shows the key used and never the key; revoking records one `report_key.revoke`; the revoked key and an unknown `sbr_` key get 401 `IDENTITY_SESSION_INVALID`.
