# Report keys: a script reads the report and its workbook

Status: implemented, in review. Tracked in GitHub issue [#281](https://github.com/kl3inIT/second-bite/issues/281) (approved by the owner on 4 December 2026); the workers that built it have no Linear access, so the issue is the record.

## What a person can do

- An admin opens Settings › Report keys, names a key ("Daily report bot"), and copies it from the dialog that shows it once. Afterwards the page lists it by name, its first eight characters, who made it and when, its last use and whether it is revoked. The admin revokes it there after confirming.
- The SecondBite Bot's 08:00 routine (Hypomnema kl3inIT/hypomnema#1890) sends the key as `Authorization: Bearer` and reads `GET /admin/reports` and `GET /admin/reports/workbook` for yesterday. It reaches nothing else.

## Before

Every admin operation sits behind the admin group (`server/internal/platform/admin.go`) and `RequireAdmin`; a caller came only from a person's session (`identity/session.go`, `FindSession`). The only way in for a script was an admin's session token: full admin, with writes, tied to a person. No API key existed in the server.

## Decisions, and where they come from

| # | Decision | From |
| --- | --- | --- |
| 1 | A key is `sbr_` and 32 random bytes in unpadded base64url, shown once. Only its SHA-256 is stored, with its first eight characters to tell it apart; it has a name, its maker, `created_at`, `last_used_at` and `revoked_at`. | Gitea `models/auth/access_token.go` (hash and last eight), Plausible `lib/plausible/auth/api_key.ex` (key hash and prefix), Discourse `app/models/api_key.rb` (hash, truncated key, revoked, last used) |
| 2 | A key reaches only what its scope names, and the scope is fixed: `getReport` and `exportReportWorkbook`, with GET. Everything else, admin or not, routed or not, is 403 `PLATFORM_REPORT_KEY_REFUSED`. | Plausible `authorize_public_api.ex` (a route asks a scope), Gitea `access_token_scope.go` (`read:admin` apart from `write:admin`), Discourse `api_key_scope.rb` |
| 3 | Sent as `Authorization: Bearer`; the `sbr_` prefix sends `Authenticate` to the keys table, not the sessions table (a session token, base32, never holds `_`). Unknown or revoked: 401 `IDENTITY_SESSION_INVALID`, as an unknown Bearer. Never read from the cookie. | Gitea and Plausible take their tokens as Bearer |
| 4 | Made and revoked by an admin in the settings beside Email and Ordering; making and revoking go into the audit trail (`report_key.create`, `report_key.revoke`). | Plausible Settings › API keys, Grafana service-account tokens, Discourse's admin API keys page |
| 5 | The key acts as no person. It travels in the request's context as `platform.ReportKey`, apart from `platform.Caller`, so `CallerFrom` finds nobody, `RequireAdmin` never passes it and `RequireCaller` refuses it. The services the two operations reach check `platform.RequireReportReader` (admin or key). | Own inference: a key can never pass a check written for admins or people |
| 6 | The allow-list is one map of routes, `platform.ReportKeyMay`, read twice: by `identity.Authenticate` before routing (so unknown paths, `HEAD` and non-huma routes are refused too) and by the admin group middleware (so the group lets a key through for those two operations only). | Own inference; the issue asks for the group to allow, never to deny |
| 7 | `last_used_at` moves at most once an hour, as a session's end does. | `identity.findCaller` (`sessionTouchEvery`) |

What none of the references do: a scope fixed to two operations instead of one chosen per key. One use needs nothing more.

## What the two operations read

`getReport` reads `stats.Report`. `exportReportWorkbook` reads `stats.Report` (twice, for the previous period), `stats.Analysis`, the review counts of `order` and the stores' feedback of `seller`. Those checks became `RequireReportReader`:

- `stats.Report`, `stats.Analysis`;
- `order.ReviewStatsForReports`, new: the counts by stars and the mean only, so the workbook no longer calls `ListReviewsForAdmins`, which returns reviews with customers' names; that one keeps `RequireAdmin`;
- `seller.FeedbackForAdmins`: the stores' own words, all of which the workbook prints.

`stats.shift` (`/admin/shift-reports/export`), which lists buyers' names and phone numbers, keeps `RequireAdmin` and is refused before routing.

## Contract

| Operation | Who | Answer |
| --- | --- | --- |
| `GET /admin/report-keys` | Admins | `200 {items}`, newest first, never the key |
| `POST /admin/report-keys` `{name}` | Admins | `201 {key, reportKey}`, `Cache-Control: no-store` |
| `POST /admin/report-keys/{keyId}/revoke` | Admins | `200` the key; a revoked key again, the same, recording nothing |

Failures: `IDENTITY_REPORT_KEY_NAME_INVALID` (400), `IDENTITY_REPORT_KEY_NOT_FOUND` (404), `PLATFORM_REPORT_KEY_REFUSED` (403).

## Data

Migration `0052_identity_create_report_keys.sql`: `identity_report_keys` (name 1–100 characters, `key_hash` 32 bytes unique, `key_prefix` `sbr_` and four, `created_by` nullable with `ON DELETE SET NULL`, timestamps). Keys are revoked, never deleted. Down drops the table.

## Not in scope

Keys with other scopes, expiry, keys owned by stores, and making the production key: an admin makes it after deploy (runbook: [backend](../../../runbooks/backend.md#administrative-commands)), and its value goes only into Hypomnema's vault.

## Verification plan

Tests first (`cmd/secondbite/report_key_test.go`, `web/tests/e2e/admin-report-keys.spec.ts`), committed before the implementation; then the contract, the web client and the mobile client generated again. Results in [verification.md](verification.md).
