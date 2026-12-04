# SEC-209 — The admin shift report and its Excel export: plan

Design: [design.md](design.md). Tracked in Linear as SEC-209.

| # | Step | State |
| --- | --- | --- |
| 1 | Design and plan | Done, 24 November 2026 |
| 2 | `stats`: the shifts (validation), the cut and the numbers, and `GET /admin/shift-reports` | Done, 24 November 2026 |
| 3 | `stats`: the workbook and `GET /admin/shift-reports/export` | Done, 24 November 2026 |
| 4 | Go tests of steps 2 and 3 | Done, 24 November 2026 |
| 5 | Contract `api/openapi.yaml` and the web's generated client | Done, 24 November 2026 |
| 6 | Web: the page, the tabs, the tables, the shifts form, the strings in both catalogs, the menu entry | Done, 24 November 2026 |
| 7 | Web: the stub backend and the specs | Done, 24 November 2026 |
| 8 | The module specs and test matrix, `ARCHITECTURE.md`, the roadmap | Done, 24 November 2026 |
| 9 | Proof against the real service, then merge through a pull request and move this increment to `completed/` | To do |
| 10 | The portions awaiting collection and those nobody ordered, in the contract, the page, the workbook and the generated clients (SEC-212) | Done, 29 November 2026 |

## List price per order

- Sum the saved original prices in the existing shift-order projection and regenerate the OpenAPI contract and clients.
- Display the total after the portion count on screen and in the workbook. Verify an order with multiple dishes and portions in Go and check the new column in the existing Playwright test.
