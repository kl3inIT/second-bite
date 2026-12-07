# Report keys: plan

Design: [design.md](design.md). Tracked in GitHub issue #281, on the branch `hyp/tsk_wxsdft5ji3bg3amozgg3l7rfiu` (no Linear access, so no SEC number).

| # | Step | Checks | State |
| --- | --- | --- | --- |
| 1 | Failing server test: a key reads the report and its workbook, 403 elsewhere, 401 revoked or unknown, only the hash stored, last use moves, customers refused, audit | `TestService` › a report key reads the report and its workbook, nothing else | Done, failing before step 3 |
| 2 | Failing browser test: make a key, see it once, revoke it | `admin-report-keys.spec.ts` | Done, failing before step 4 |
| 3 | Server: migration 0052, queries, `platform.ReportKey` and the allow-list, `identity` lookup and admin operations, audit catalog, `RequireReportReader` where the two operations read; contract | `go test ./...`, `TestOpenAPIDocumentIsCurrent`, golangci-lint, `sqlc diff` | Done |
| 4 | Web page under Settings, stub routes, audit labels; web and mobile clients | `pnpm check`, Playwright, mobile generated-code check | Done |
| 5 | Specs, architecture, runbook, test matrix | Read against the code | Done |
