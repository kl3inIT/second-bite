package main

import (
	"bytes"
	"crypto/rand"
	"encoding/base64"
	"encoding/json"
	"net/http"
	"net/url"
	"reflect"
	"regexp"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/xuri/excelize/v2"
)

// reportKeyAdminEmail makes and revokes the report keys of its check.
const reportKeyAdminEmail = "report.key.admin@example.com"

const (
	codeReportKeyRefused = "PLATFORM_REPORT_KEY_REFUSED"
	contentTypeXLSX      = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
)

// reportKeyShape is what a key looks like: sbr_ and at least 32 random bytes
// in unpadded base64url (#281).
var reportKeyShape = regexp.MustCompile(`^sbr_[A-Za-z0-9_-]{43,}$`)

type reportKeyBody struct {
	ID         string     `json:"id"`
	Name       string     `json:"name"`
	Prefix     string     `json:"prefix"`
	CreatedBy  string     `json:"createdBy"`
	CreatedAt  time.Time  `json:"createdAt"`
	LastUsedAt *time.Time `json:"lastUsedAt"`
	RevokedAt  *time.Time `json:"revokedAt"`
}

// nameBody names what is made.
type nameBody struct {
	Name string `json:"name"`
}

type createdReportKey struct {
	Key       string        `json:"key"`
	ReportKey reportKeyBody `json:"reportKey"`
}

// createReportKey makes a report key named name as admin.
func createReportKey(t *testing.T, svc service, admin http.Header, name string) createdReportKey {
	t.Helper()

	var created createdReportKey

	send(t, http.MethodPost, svc.base+"/admin/report-keys", admin, nameBody{name}).
		decode(t, http.StatusCreated, &created)

	return created
}

// checkReportKeys makes a report key as an admin, reads the reports, the
// workbook and the shift report with it and nothing else, then revokes it
// (#281, #284).
func checkReportKeys(t *testing.T, svc service) {
	t.Helper()

	admin := bearer(signIn(t, svc, reportKeyAdminEmail).Token)
	customer := bearer(signIn(t, svc, "report.key.customer@example.com").Token)

	// A customer can neither make nor revoke a key.
	p := send(t, http.MethodPost, svc.base+"/admin/report-keys", customer, nameBody{"Mine"}).
		problem(t, http.StatusForbidden)
	if p.Code != codeAdminRequired {
		t.Errorf("a customer making a key: code %q, want %q", p.Code, codeAdminRequired)
	}

	created := createReportKey(t, svc, admin, "Daily report bot")
	key, id := created.Key, created.ReportKey.ID

	switch {
	case !reportKeyShape.MatchString(key):
		t.Fatalf("the key %d characters long does not look like sbr_ and 32 random bytes", len(key))
	case created.ReportKey.Prefix != key[:8]:
		t.Errorf("prefix %q, want the key's first eight characters", created.ReportKey.Prefix)
	case created.ReportKey.Name != "Daily report bot" || created.ReportKey.CreatedBy != reportKeyAdminEmail:
		t.Errorf("the key %+v, want its name and its maker", created.ReportKey)
	case created.ReportKey.LastUsedAt != nil || created.ReportKey.RevokedAt != nil:
		t.Errorf("a new key %+v is used or revoked", created.ReportKey)
	}

	checkReportKeyStoredHashed(t, svc, id, key)

	if got := countRows(t, svc, "SELECT count(*) FROM audit_events WHERE action = 'report_key.create' AND resource_id = $1", id); got != 1 {
		t.Errorf("%d audit events for making the key, want 1", got)
	}

	p = send(t, http.MethodPost, svc.base+"/admin/report-keys/"+id+"/revoke", customer, nil).problem(t, http.StatusForbidden)
	if p.Code != codeAdminRequired {
		t.Errorf("a customer revoking a key: code %q, want %q", p.Code, codeAdminRequired)
	}

	withKey := bearer(key)
	checkReportKeyReads(t, svc, admin, customer, withKey, id)
	checkReportKeyRefusedElsewhere(t, svc, withKey)

	checkReportKeyListed(t, svc, admin, id, key)
	checkReportKeyRevoked(t, svc, admin, id, withKey)
}

// checkReportKeyListed reads the admins' list: it shows the used key by its
// prefix, never the key itself.
func checkReportKeyListed(t *testing.T, svc service, admin http.Header, id, key string) {
	t.Helper()

	list := send(t, http.MethodGet, svc.base+"/admin/report-keys", admin, nil)

	var listed struct {
		Items []reportKeyBody `json:"items"`
	}

	list.decode(t, http.StatusOK, &listed)

	if strings.Contains(string(list.body), key[8:]) {
		t.Error("the list of keys holds a key")
	}

	found := false

	for _, k := range listed.Items {
		if k.ID == id {
			found = k.Prefix == key[:8] && k.LastUsedAt != nil && k.RevokedAt == nil
		}
	}

	if !found {
		t.Errorf("the list %+v does not show the used key %s", listed.Items, id)
	}
}

// checkReportKeyRevoked revokes the key as admin, which is recorded; then the
// revoked key and a key never made are refused as an unknown token is.
func checkReportKeyRevoked(t *testing.T, svc service, admin http.Header, id string, withKey http.Header) {
	t.Helper()

	var revoked reportKeyBody

	send(t, http.MethodPost, svc.base+"/admin/report-keys/"+id+"/revoke", admin, nil).decode(t, http.StatusOK, &revoked)

	if revoked.RevokedAt == nil {
		t.Errorf("the revoked key %+v has no revokedAt", revoked)
	}

	if got := countRows(t, svc, "SELECT count(*) FROM audit_events WHERE action = 'report_key.revoke' AND resource_id = $1", id); got != 1 {
		t.Errorf("%d audit events for revoking the key, want 1", got)
	}

	unknown := make([]byte, 32)
	_, _ = rand.Read(unknown)

	for name, header := range map[string]http.Header{
		"revoked": withKey,
		"unknown": bearer("sbr_" + base64.RawURLEncoding.EncodeToString(unknown)),
	} {
		p := send(t, http.MethodGet, svc.base+"/admin/reports", header, nil).problem(t, http.StatusUnauthorized)
		if p.Code != codeSessionInvalid {
			t.Errorf("a %s key: code %q, want %q", name, p.Code, codeSessionInvalid)
		}
	}
}

// checkReportKeyStoredHashed checks the key's row holds its SHA-256 and its
// prefix, and no column holds the key or its secret part.
func checkReportKeyStoredHashed(t *testing.T, svc service, id, key string) {
	t.Helper()

	if got := countRows(t, svc, "SELECT count(*) FROM identity_report_keys WHERE id = $1 AND key_hash = sha256(convert_to($2, 'UTF8'))", id, key); got != 1 {
		t.Errorf("the key's row does not hold its SHA-256")
	}

	if got := countRows(t, svc, "SELECT count(*) FROM identity_report_keys k WHERE id = $1 AND (row_to_json(k)::text LIKE '%' || $2 || '%' OR encode(key_hash, 'escape') LIKE '%' || $2 || '%')", id, key[8:]); got != 0 {
		t.Errorf("a column of the key's row holds the key")
	}
}

// checkReportKeyReads reads the report, its workbook and the shift report with
// the key, with the parameters they take, and sees its last use move.
func checkReportKeyReads(t *testing.T, svc service, admin, customer, withKey http.Header, id string) {
	t.Helper()

	today := time.Now().In(time.FixedZone("ICT", 7*60*60))
	query := "?since=" + today.AddDate(0, 0, -1).Format(time.DateOnly) + "&until=" + today.Format(time.DateOnly)

	var r reportResponse

	send(t, http.MethodGet, svc.base+"/admin/reports"+query, withKey, nil).decode(t, http.StatusOK, &r)

	if len(r.Days) != 2 {
		t.Errorf("%d days, want the two asked", len(r.Days))
	}

	book := send(t, http.MethodGet, svc.base+"/admin/reports/workbook"+query, withKey, nil)
	if book.status != http.StatusOK || book.header.Get("Content-Type") != contentTypeXLSX || len(book.body) == 0 {
		t.Errorf("the workbook: %d %q, %d bytes", book.status, book.header.Get("Content-Type"), len(book.body))
	}

	checkKeyReadsShiftReport(t, svc, admin, customer, withKey, today)

	if got := countRows(t, svc, "SELECT count(*) FROM identity_report_keys WHERE id = $1 AND last_used_at > now() - interval '1 minute'", id); got != 1 {
		t.Error("the key's last use did not move when it was used")
	}

	// The last use moves at most once an hour, as a session's does.
	execSQL(t, svc, "UPDATE identity_report_keys SET last_used_at = now() - interval '2 hours' WHERE id = $1", id)
	send(t, http.MethodGet, svc.base+"/admin/reports", withKey, nil).decode(t, http.StatusOK, &r)

	if got := countRows(t, svc, "SELECT count(*) FROM identity_report_keys WHERE id = $1 AND last_used_at > now() - interval '1 minute'", id); got != 1 {
		t.Error("the key's last use, two hours old, did not move when it was used")
	}
}

// checkKeyReadsShiftReport places a synthetic order on a dedicated store,
// reads today's shift report and its export with the key, and checks the
// export matches the admin's and carries the buyer's name, phone and listed price.
func checkKeyReadsShiftReport(t *testing.T, svc service, admin, customer, withKey http.Header, today time.Time) {
	t.Helper()

	owner := bearer(signIn(t, svc, "report.key.owner@example.com").Token)
	sellerID, offerID := postedOfferOf(t, svc, owner, "Bếp Khóa Báo Cáo")

	const (
		buyerName  = "Khách Khóa Báo Cáo"
		buyerPhone = "0900000084"
	)

	placing := customer.Clone()
	placing.Set("Idempotency-Key", "report-key-shift-1-0123456789")

	var placed orderResponse

	send(t, http.MethodPost, svc.base+"/orders", placing, cart{
		Lines: []cartLine{{offerID, 1}}, Name: buyerName, Phone: buyerPhone,
	}).decode(t, http.StatusCreated, &placed)

	day := today.Format(time.DateOnly)
	shiftQuery := "?" + url.Values{
		"since": {day}, "until": {day}, "sellerId": {sellerID},
		"shift": {"00:00-12:00,Ca đầu", "12:00-24:00,Ca cuối"},
	}.Encode()

	var shift struct {
		Days []struct {
			Shifts []struct {
				Orders []json.RawMessage `json:"orders"`
			} `json:"shifts"`
		} `json:"days"`
	}

	send(t, http.MethodGet, svc.base+"/admin/shift-reports"+shiftQuery, withKey, nil).decode(t, http.StatusOK, &shift)

	if len(shift.Days) != 1 || len(shift.Days[0].Shifts) != 2 ||
		len(shift.Days[0].Shifts[0].Orders)+len(shift.Days[0].Shifts[1].Orders) != 1 {
		t.Errorf("the shift report: %+v, want one day with the synthetic order", shift)
	}

	keyShiftBook := send(t, http.MethodGet, svc.base+"/admin/shift-reports/export"+shiftQuery, withKey, nil)
	if keyShiftBook.status != http.StatusOK || keyShiftBook.header.Get("Content-Type") != contentTypeXLSX || len(keyShiftBook.body) == 0 {
		t.Fatalf("the shift workbook with a key: %d %q, %d bytes", keyShiftBook.status, keyShiftBook.header.Get("Content-Type"), len(keyShiftBook.body))
	}

	adminShiftBook := send(t, http.MethodGet, svc.base+"/admin/shift-reports/export"+shiftQuery, admin, nil)
	if adminShiftBook.status != http.StatusOK || adminShiftBook.header.Get("Content-Type") != contentTypeXLSX {
		t.Fatalf("the shift workbook as admin: %d %q", adminShiftBook.status, adminShiftBook.header.Get("Content-Type"))
	}

	if got, want := keyShiftBook.header.Get("Content-Disposition"), adminShiftBook.header.Get("Content-Disposition"); got != want {
		t.Errorf("shift workbook disposition %q, want %q", got, want)
	}

	assertSameWorkbook(t, keyShiftBook.body, adminShiftBook.body, buyerName, buyerPhone, "30000")
}

// assertSameWorkbook verifies that two XLSX files have the same sheets and
// cell values, and that every value in mustContain appears in some cell.
func assertSameWorkbook(t *testing.T, got, want []byte, mustContain ...string) {
	t.Helper()

	gf, err := excelize.OpenReader(bytes.NewReader(got))
	if err != nil {
		t.Fatalf("opening the key's shift workbook: %v", err)
	}
	defer gf.Close() //nolint:errcheck // in-memory workbook

	wf, err := excelize.OpenReader(bytes.NewReader(want))
	if err != nil {
		t.Fatalf("opening the admin's shift workbook: %v", err)
	}
	defer wf.Close() //nolint:errcheck // in-memory workbook

	gotSheets, wantSheets := gf.GetSheetList(), wf.GetSheetList()
	if !reflect.DeepEqual(gotSheets, wantSheets) {
		t.Fatalf("shift workbook sheets %v, want %v", gotSheets, wantSheets)
	}

	seen := make(map[string]bool, len(mustContain))

	for _, name := range wantSheets {
		gotRows, err := gf.GetRows(name)
		if err != nil {
			t.Fatalf("reading sheet %q of key's shift workbook: %v", name, err)
		}

		wantRows, err := wf.GetRows(name)
		if err != nil {
			t.Fatalf("reading sheet %q of admin's shift workbook: %v", name, err)
		}

		if !reflect.DeepEqual(gotRows, wantRows) {
			t.Errorf("sheet %q rows differ:\ngot:  %v\nwant: %v", name, gotRows, wantRows)
		}

		markCellsSeen(gotRows, mustContain, seen)
	}

	for _, needle := range mustContain {
		if !seen[needle] {
			t.Errorf("shift workbook is missing %q", needle)
		}
	}
}

// markCellsSeen records which needles appear as a cell value in rows.
func markCellsSeen(rows [][]string, needles []string, seen map[string]bool) {
	for _, row := range rows {
		for _, needle := range needles {
			if slices.Contains(row, needle) {
				seen[needle] = true
			}
		}
	}
}

// checkReportKeyRefusedElsewhere sends the key everywhere outside the
// allow-list: every other admin operation, writes and other methods are
// refused with 403.
func checkReportKeyRefusedElsewhere(t *testing.T, svc service, withKey http.Header) {
	t.Helper()

	type call struct{ method, path string }

	calls := []call{
		{http.MethodGet, "/admin/reports/export"},
		{http.MethodGet, "/admin/reports/csv"},
		{http.MethodGet, "/admin/reports/analysis"},
		{http.MethodGet, "/admin/accounts"},
		{http.MethodPost, "/admin/admins"},
		{http.MethodPost, "/admin/report-keys"},
		{http.MethodPost, "/orders"},
		{http.MethodPost, "/stats/views"},
		{http.MethodGet, "/accounts/me"},
		{http.MethodGet, "/admin/reports/"},
		{http.MethodPost, "/admin/reports"},
		{http.MethodGet, "/admin/shift-reports/"},
		{http.MethodPost, "/admin/shift-reports"},
	}

	for _, op := range adminOperations(t) {
		switch op.id {
		case "getReport", "exportReportWorkbook", "getShiftReport", "exportShiftReport":
		default:
			calls = append(calls, call{op.method, pathParam.ReplaceAllString(op.path, "0190a000-0000-7000-8000-000000000000")})
		}
	}

	for _, c := range calls {
		p := send(t, c.method, svc.base+c.path, withKey, nil).problem(t, http.StatusForbidden)
		if p.Code != codeReportKeyRefused {
			t.Errorf("%s %s with a report key: code %q, want %q", c.method, c.path, p.Code, codeReportKeyRefused)
		}
	}

	// HEAD answers no body, only the status.
	for _, path := range []string{"/admin/reports", "/admin/shift-reports"} {
		if head := send(t, http.MethodHead, svc.base+path, withKey, nil); head.status != http.StatusForbidden {
			t.Errorf("HEAD %s with a report key: status %d, want 403", path, head.status)
		}
	}
}
