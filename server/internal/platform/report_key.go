package platform

import (
	"context"
	"net/http"

	"github.com/google/uuid"
)

// ReportKeyPrefix starts every report key, so a Bearer token is told apart
// from a session token, which never holds an underscore (#281).
const ReportKeyPrefix = "sbr_"

// ReportKey is the report key a request was sent with: a script with no
// person behind it, such as the daily report a bot sends (#281). It is kept in
// the request's context apart from the Caller, so CallerFrom, RequireCaller
// and RequireAdmin never take it for a person or an admin; only
// RequireReportReader lets it through.
type ReportKey struct {
	ID uuid.UUID
	// Name is what the admin called the key, for the log only.
	Name string
}

type reportKeyKey struct{}

// WithReportKey returns a context carrying k.
func WithReportKey(ctx context.Context, k ReportKey) context.Context {
	return context.WithValue(ctx, reportKeyKey{}, k)
}

// ReportKeyFrom returns the report key of ctx, if one was presented.
func ReportKeyFrom(ctx context.Context) (ReportKey, bool) {
	k, ok := ctx.Value(reportKeyKey{}).(ReportKey)

	return k, ok
}

// reportKeyRoutes are the only routes a report key reaches: the report
// (getReport), its workbook (exportReportWorkbook), the shift report
// (getShiftReport) and its export (exportShiftReport), read with GET and the
// parameters they take (#281, #284). It is an allow-list: a route added later,
// and every other method, refuses a key until it is named here.
var reportKeyRoutes = map[string]bool{
	http.MethodGet + " " + AdminPrefix + "/reports":              true,
	http.MethodGet + " " + AdminPrefix + "/reports/workbook":     true,
	http.MethodGet + " " + AdminPrefix + "/shift-reports":        true,
	http.MethodGet + " " + AdminPrefix + "/shift-reports/export": true,
}

// ReportKeyMay tells whether a report key may call method on path, the path
// as the request names it, without its query.
func ReportKeyMay(method, path string) bool {
	return reportKeyRoutes[method+" "+path]
}

// ErrReportKeyRefused refuses a report key on anything outside reportKeyRoutes.
var ErrReportKeyRefused = NewFailure("PLATFORM_REPORT_KEY_REFUSED", CategoryNotPermitted, Words{
	VI: "Khóa báo cáo chỉ đọc được báo cáo, file Excel của báo cáo và báo cáo theo ca.",
	EN: "A report key reads only the reports, the workbook and the shift report.",
})

// RequireReportReader passes an admin, or a report key, which reads the
// allowed report routes: the one check of what those operations read. Every
// other operation keeps RequireAdmin or RequireCaller, which a key never
// passes.
func RequireReportReader(ctx context.Context) error {
	if _, ok := ReportKeyFrom(ctx); ok {
		return nil
	}

	_, err := RequireAdmin(ctx)

	return err
}
