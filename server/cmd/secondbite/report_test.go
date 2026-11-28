package main

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/url"
	"strings"
	"testing"
	"time"
)

// reportAdminEmail is the admin who reads the report, granted with the others
// so that its sign-in codes are its own.
const reportAdminEmail = "report.admin@example.com"

type reportCounts struct {
	Views          int   `json:"views"`
	People         int   `json:"people"`
	Offers         int   `json:"offers"`
	UnitsPosted    int   `json:"unitsPosted"`
	Held           int   `json:"held"`
	UnitsHeld      int   `json:"unitsHeld"`
	Collected      int   `json:"collected"`
	UnitsCollected int   `json:"unitsCollected"`
	CollectedVND   int64 `json:"collectedVnd"`
}

type reportResponse struct {
	Totals reportCounts `json:"totals"`
	Days   []struct {
		Day string `json:"day"`
	} `json:"days"`
	Stores []struct {
		SellerID   string       `json:"sellerId"`
		Name       string       `json:"name"`
		Counts     reportCounts `json:"counts"`
		DaysPosted int          `json:"daysPosted"`
		FullDays   int          `json:"fullDays"`
	} `json:"stores"`
	StoreDays []struct {
		Day    string       `json:"day"`
		Counts reportCounts `json:"counts"`
	} `json:"storeDays"`
}

// checkReport opens a store, posts a dish, has an order for two units handed
// over and the store's page and dish opened by one phone, then reads the
// store's numbers as an admin (SEC-80).
func checkReport(t *testing.T, svc service) {
	t.Helper()

	owner := bearer(signIn(t, svc, "report.owner@example.com").Token)
	customer := bearer(signIn(t, svc, "report.customer@example.com").Token)
	admin := bearer(signIn(t, svc, reportAdminEmail).Token)

	sellerID, offerID := postedOfferOf(t, svc, owner, "Bếp Báo Cáo")

	placing := customer.Clone()
	placing.Set("Idempotency-Key", "report-1-0123456789")

	var placed orderResponse

	send(t, http.MethodPost, svc.base+"/orders", placing, cartOf(cartLine{offerID, 2})).decode(t, http.StatusCreated, &placed)
	handOver(t, svc, owner, placed)

	// One phone at one address: two pages, one person.
	phone := http.Header{
		"User-Agent": {"Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Mobile Safari/537.36"},
		forwardedFor: {"113.161.10.30"},
	}
	for _, path := range []string{"/vi/sellers/" + sellerID, "/vi/offers/" + offerID} {
		send(t, http.MethodPost, svc.base+"/stats/views", phone, map[string]string{"path": path})
	}

	var r reportResponse

	send(t, http.MethodGet, svc.base+"/admin/reports?sellerId="+sellerID, admin, nil).decode(t, http.StatusOK, &r)

	want := reportCounts{
		Views: 2, People: 1, Offers: 1, UnitsPosted: 5, Held: 1, UnitsHeld: 2, Collected: 1, UnitsCollected: 2,
		CollectedVND: 30_000,
	}

	switch {
	case len(r.Days) != 7:
		t.Errorf("%d days, want the last seven", len(r.Days))
	case len(r.Stores) != 1 || r.Stores[0].Name != "Bếp Báo Cáo" || r.Stores[0].Counts != want:
		t.Errorf("the store %+v, want %+v", r.Stores, want)
	case r.Stores[0].DaysPosted != 1 || r.Stores[0].FullDays != 0:
		t.Errorf("the store posted on %d days, %d full, want 1 and none: 5 portions are under 7 (SEC-200)",
			r.Stores[0].DaysPosted, r.Stores[0].FullDays)
	case r.Totals != want || len(r.StoreDays) != 1:
		t.Errorf("totals %+v, store days %+v", r.Totals, r.StoreDays)
	}

	checkReportNewUsers(t, svc, admin)
	checkReportExport(t, svc, admin, sellerID)
	checkReportAnalysis(t, svc, admin, sellerID)
	checkOfferUnits(t, svc, admin, sellerID)
	checkReportRangeRefused(t, svc, admin)
	checkShiftReportShifts(t, svc, admin, sellerID)
}

// checkShiftReportShifts reads today's shift report by two shifts the admin
// named, sent as the web sends them: the parameter repeated, each value
// holding a comma (HH:MM-HH:MM,Name). Together they cover the day, so the
// store's one order is in one of them; the workbook is read with the same
// shifts, and shifts that overlap are refused.
func checkShiftReportShifts(t *testing.T, svc service, admin http.Header, sellerID string) {
	t.Helper()

	today := time.Now().In(time.FixedZone("ICT", 7*60*60)).Format(time.DateOnly)
	query := func(shifts ...string) string {
		q := url.Values{"since": {today}, "until": {today}, "sellerId": {sellerID}, "shift": shifts}

		return q.Encode()
	}
	named := query("00:00-12:00,Ca đầu", "12:00-24:00,Ca cuối")

	var r struct {
		Days []struct {
			Shifts []struct {
				Name   string            `json:"name"`
				From   string            `json:"from"`
				Until  string            `json:"until"`
				Orders []json.RawMessage `json:"orders"`
			} `json:"shifts"`
		} `json:"days"`
	}

	send(t, http.MethodGet, svc.base+"/admin/shift-reports?"+named, admin, nil).decode(t, http.StatusOK, &r)

	if len(r.Days) != 1 || len(r.Days[0].Shifts) != 2 {
		t.Fatalf("the report by two named shifts: %+v", r)
	}

	first, last := r.Days[0].Shifts[0], r.Days[0].Shifts[1]
	if first.Name != "Ca đầu" || first.From != "00:00" || first.Until != "12:00" ||
		last.Name != "Ca cuối" || last.From != "12:00" || last.Until != "24:00" ||
		len(first.Orders)+len(last.Orders) != 1 {
		t.Errorf("the shifts %+v and %+v, want the store's one order in one of them", first, last)
	}

	book := send(t, http.MethodGet, svc.base+"/admin/shift-reports/export?"+named, admin, nil)
	if book.status != http.StatusOK || !bytes.HasPrefix(book.body, []byte("PK")) {
		t.Errorf("the workbook by two named shifts: %d %q", book.status, book.body)
	}

	overlapping := query("00:00-13:00,Ca đầu", "12:00-24:00,Ca cuối")
	if p := send(t, http.MethodGet, svc.base+"/admin/shift-reports?"+overlapping, admin, nil).
		problem(t, http.StatusBadRequest); p.Code != "REPORT_SHIFTS_INVALID" {
		t.Errorf("overlapping shifts: %q", p.Code)
	}
}

// checkReportNewUsers reads the site's new users (SEC-192): at least the
// three accounts signed in above and the customer who ordered today, other
// checks adding theirs, and the accounts there are at least as many.
func checkReportNewUsers(t *testing.T, svc service, admin http.Header) {
	t.Helper()

	var r struct {
		Accounts  int `json:"accounts"`
		Customers int `json:"customers"`
		Returning int `json:"returningCustomers"`
		Totals    struct {
			NewAccounts  int `json:"newAccounts"`
			NewCustomers int `json:"newCustomers"`
		} `json:"totals"`
	}

	send(t, http.MethodGet, svc.base+"/admin/reports", admin, nil).decode(t, http.StatusOK, &r)

	if r.Totals.NewAccounts < 3 || r.Totals.NewCustomers < 1 || r.Accounts < r.Totals.NewAccounts {
		t.Errorf("new users %+v, accounts %d", r.Totals, r.Accounts)
	}

	// SEC-200: the customer whose order was handed over today, other checks adding theirs.
	if r.Customers < 1 || r.Returning > r.Customers {
		t.Errorf("customers %d, returning %d", r.Customers, r.Returning)
	}
}

// checkReportExport downloads the store's report as a file of CSV, which
// starts with a byte order mark and names the store with its marks.
func checkReportExport(t *testing.T, svc service, admin http.Header, sellerID string) {
	t.Helper()

	csv := send(t, http.MethodGet, svc.base+"/admin/reports/export?sellerId="+sellerID, admin, nil)
	if csv.status != http.StatusOK || csv.header.Get("Content-Type") != "text/csv; charset=utf-8" ||
		!strings.HasPrefix(csv.header.Get("Content-Disposition"), "attachment; filename=bao-cao-") ||
		!bytes.HasPrefix(csv.body, []byte("\xEF\xBB\xBF")) || !bytes.Contains(csv.body, []byte("Bếp Báo Cáo")) {
		t.Errorf("the export: %d %v %q", csv.status, csv.header, csv.body)
	}
}

// checkReportAnalysis reads the store's analysis, its one dish sold most, and
// its workbook (report-products-export).
func checkReportAnalysis(t *testing.T, svc service, admin http.Header, sellerID string) {
	t.Helper()

	var a struct {
		Kinds   []struct{ Posted, Collected int } `json:"kinds"`
		TopSold []struct {
			Name      string `json:"name"`
			Collected int    `json:"collected"`
		} `json:"topSold"`
		Visits []struct {
			Key   string `json:"key"`
			Count int    `json:"count"`
		} `json:"visits"`
	}

	send(t, http.MethodGet, svc.base+"/admin/reports/analysis?sellerId="+sellerID, admin, nil).decode(t, http.StatusOK, &a)

	if len(a.Kinds) != 1 || a.Kinds[0].Posted != 5 || a.Kinds[0].Collected != 2 || len(a.TopSold) != 1 ||
		a.TopSold[0].Collected != 2 || len(a.Visits) != 3 || a.Visits[0].Key != "1" || a.Visits[0].Count != 1 {
		t.Errorf("the store's analysis %+v", a)
	}

	book := send(t, http.MethodGet, svc.base+"/admin/reports/workbook?sellerId="+sellerID, admin, nil)
	if book.status != http.StatusOK ||
		book.header.Get("Content-Type") != "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" ||
		!strings.HasSuffix(book.header.Get("Content-Disposition"), ".xlsx") || !bytes.HasPrefix(book.body, []byte("PK")) {
		t.Errorf("the workbook: %d %v", book.status, book.header)
	}
}

// checkOfferUnits reads what became of the store's post's units: two of five
// collected by one order, three left.
func checkOfferUnits(t *testing.T, svc service, admin http.Header, sellerID string) {
	t.Helper()

	var u struct {
		Posts, Posted, Left, Collected, CollectedOrders, Held, Missed int
	}

	send(t, http.MethodGet, svc.base+"/admin/offer-units?sellerId="+sellerID, admin, nil).decode(t, http.StatusOK, &u)

	if u.Posts != 1 || u.Posted != 5 || u.Left != 3 || u.Collected != 2 || u.CollectedOrders != 1 || u.Held != 0 || u.Missed != 0 {
		t.Errorf("the store's units %+v", u)
	}
}

// checkReportRangeRefused refuses a reversed range and one of 93 days.
func checkReportRangeRefused(t *testing.T, svc service, admin http.Header) {
	t.Helper()

	today := time.Now()
	for name, query := range map[string]string{
		"a reversed range": "since=" + today.Format(time.DateOnly) + "&until=2000-01-01",
		"93 days":          "since=" + today.AddDate(0, 0, -92).Format(time.DateOnly) + "&until=" + today.Format(time.DateOnly),
	} {
		if p := send(t, http.MethodGet, svc.base+"/admin/reports?"+query, admin, nil).
			problem(t, http.StatusBadRequest); p.Code != "REPORT_RANGE_INVALID" {
			t.Errorf("%s: %q", name, p.Code)
		}
	}
}
