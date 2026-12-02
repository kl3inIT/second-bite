package stats

import (
	"context"
	"mime"
	"net/http"
	"time"

	"github.com/danielgtaylor/huma/v2"
	"github.com/google/uuid"

	"github.com/kl3inIT/second-bite/server/internal/platform"
)

// defaultReportDays is the range a report reads when none is asked: the last
// week, today included.
const defaultReportDays = 7

type reportInput struct {
	Since     string    `query:"since"    doc:"The first day in Vietnam, YYYY-MM-DD; six days before until when empty" pattern:"^[0-9]{4}-[0-9]{2}-[0-9]{2}$"`
	Until     string    `query:"until"    doc:"The last day in Vietnam, YYYY-MM-DD, included; today when empty"         pattern:"^[0-9]{4}-[0-9]{2}-[0-9]{2}$"`
	SellerID  uuid.UUID `query:"sellerId" doc:"Keep one store's numbers; the views are then its page's and its dishes'"`
	TimeFrom  string    `query:"timeFrom"  doc:"Keep what starts at or after this time of each day in Vietnam, HH:MM; with timeUntil" pattern:"^([01][0-9]|2[0-3]):[0-5][0-9]$"`
	TimeUntil string    `query:"timeUntil" doc:"Keep what starts before this time of each day, HH:MM or 24:00; new users stay the whole day's" pattern:"^(([01][0-9]|2[0-3]):[0-5][0-9]|24:00)$"`
}

type countsBody struct {
	Views               int   `json:"views"          doc:"Pages opened"`
	People              int   `json:"people"         doc:"Browsers that opened them, each counted once a day"`
	HomeViews           int   `json:"homeViews"      doc:"Opens of the home; none for a store"`
	QRViews             int   `json:"qrViews"        doc:"Opens the poster's code brought (utm_source=qr)"`
	Offers              int   `json:"offers"         doc:"Offers posted for the day"`
	UnitsPosted         int   `json:"unitsPosted"`
	Held                int   `json:"held"           doc:"Orders, however they ended"`
	UnitsHeld           int   `json:"unitsHeld"`
	Collected           int   `json:"collected"`
	UnitsCollected      int   `json:"unitsCollected"`
	Cancelled           int   `json:"cancelled"`
	Refused             int   `json:"refused"`
	Expired             int   `json:"expired"        doc:"Orders the customer did not come for"`
	CollectedByCustomer int   `json:"collectedByCustomer" doc:"Collected orders whose customer confirmed the collection, the store not having handed them over first"`
	CollectedVND        int64 `json:"collectedVnd"   doc:"What the collected orders came to at the counter"`
	NewAccounts         int   `json:"newAccounts"    doc:"Accounts created, the site's whatever store is chosen; none on a store's numbers"`
	NewCustomers        int   `json:"newCustomers"   doc:"Customers whose first order, by phone number, is collected then; the site's, as newAccounts"`
	OriginalVND         int64 `json:"originalVnd"    doc:"What the collected orders' dishes cost at their original price"`
	DiscountVND         int64 `json:"discountVnd"    doc:"The discounts Second Bite paid back on the collected orders"`
	DiscountOrders      int   `json:"discountOrders" doc:"Collected orders that took a discount"`
	GramsCollected      int   `json:"gramsCollected" doc:"Grams of the units collected whose dish gives a weight"`
	UnitsWeighed        int   `json:"unitsWeighed"   doc:"The units collected whose dish gives a weight"`
}

type reportDayBody struct {
	Day    string     `json:"day"    format:"date"`
	Counts countsBody `json:"counts"`
}

type reportStoreBody struct {
	SellerID   uuid.UUID  `json:"sellerId"`
	Name       string     `json:"name"`
	Counts     countsBody `json:"counts"`
	DaysPosted int        `json:"daysPosted" doc:"Days of the range the store has a post on, whatever became of it"`
	FullDays   int        `json:"fullDays"   doc:"Days it posted at least 7 portions on, the support programme's full day"`
}

type reportStoreDayBody struct {
	Day      string     `json:"day"      format:"date"`
	SellerID uuid.UUID  `json:"sellerId"`
	Name     string     `json:"name"`
	Counts   countsBody `json:"counts"`
}

type reportOutput struct {
	Body struct {
		Since     string               `json:"since"     format:"date"`
		Until     string               `json:"until"     format:"date"`
		Totals    countsBody           `json:"totals"`
		Accounts  int                  `json:"accounts"  doc:"The accounts there are at the end of the range"`
		Customers int                  `json:"customers" doc:"Customers, by phone number, with an order handed over in the range; the site's whatever store is chosen"`
		Returning int                  `json:"returningCustomers" doc:"Those of the customers with orders handed over on at least two days up to the range's end"`
		Days      []reportDayBody      `json:"days"      doc:"Every day of the range, in order"`
		Stores    []reportStoreBody    `json:"stores"    doc:"Each store with numbers in the range, the most orders first"`
		StoreDays []reportStoreDayBody `json:"storeDays" doc:"Each store on each day it has numbers, by day then name"`
	}
}

// RegisterAdminOperations adds the module's admin operations to admin, the
// group every admin operation is under.
func RegisterAdminOperations(admin huma.API, s *Service) {
	huma.Register(admin, huma.Operation{
		OperationID: "getReport", Method: http.MethodGet, Path: "/reports",
		Summary: "The prototype's numbers per day and store: pages opened, posts and orders",
		Description: "Days are Vietnam's; posts and orders count on their collection day. People add up over days, " +
			"since a visitor is counted once a day.",
	}, func(ctx context.Context, in *reportInput) (*reportOutput, error) {
		f, err := reportFilter(in, dayOf(s.now()))
		if err != nil {
			return nil, err
		}

		r, err := s.Report(ctx, f)
		if err != nil {
			return nil, err
		}

		return reportOf(r), nil
	})

	registerAnalysisOperation(admin, s)
	registerShiftOperations(admin, s)

	huma.Register(admin, huma.Operation{
		OperationID: "exportReportWorkbook", Method: http.MethodGet, Path: "/reports/workbook",
		Summary: "The report and its analysis as an Excel workbook",
		Description: "The same days and store as getReport, in Vietnamese: a summary, the CSV's rows, then a sheet per " +
			"part of the analysis (kinds, discounts, dishes, orders not collected, weekday and hour). Figures are numbers.",
		Responses: map[string]*huma.Response{
			"200": {Description: "The workbook", Content: map[string]*huma.MediaType{contentTypeXLSX: {}}},
		},
	}, func(ctx context.Context, in *reportInput) (*csvOutput, error) {
		f, err := reportFilter(in, dayOf(s.now()))
		if err != nil {
			return nil, err
		}

		r, err := s.Report(ctx, f)
		if err != nil {
			return nil, err
		}

		a, err := s.Analysis(ctx, f)
		if err != nil {
			return nil, err
		}

		details, err := s.workbookDetails(ctx, f)
		if err != nil {
			return nil, err
		}

		body, err := reportWorkbook(r, a, f.SellerID != nil, details)
		if err != nil {
			return nil, err
		}

		return &csvOutput{
			ContentType:        contentTypeXLSX,
			ContentDisposition: mime.FormatMediaType("attachment", map[string]string{"filename": workbookName(r)}),
			CacheControl:       "no-store",
			Body:               body,
		}, nil
	})

	huma.Register(admin, huma.Operation{
		OperationID: "exportReport", Method: http.MethodGet, Path: "/reports/export",
		Summary: "The report as a CSV file, one row per day and store",
		Description: "The same numbers as getReport, in Vietnamese, for the sponsor's sheet: a row for the whole site " +
			"on each day when no store is chosen, a row per store and day, and the totals last. UTF-8 with a byte order mark.",
		Responses: map[string]*huma.Response{
			"200": {Description: "The report as CSV", Content: map[string]*huma.MediaType{contentTypeCSV: {}}},
		},
	}, func(ctx context.Context, in *reportInput) (*csvOutput, error) {
		f, err := reportFilter(in, dayOf(s.now()))
		if err != nil {
			return nil, err
		}

		r, err := s.Report(ctx, f)
		if err != nil {
			return nil, err
		}

		body, err := reportCSV(r, f.SellerID != nil)
		if err != nil {
			return nil, err
		}

		return &csvOutput{
			ContentType:        contentTypeCSV,
			ContentDisposition: mime.FormatMediaType("attachment", map[string]string{"filename": csvName(r)}),
			CacheControl:       "no-store",
			Body:               body,
		}, nil
	})
}

const contentTypeCSV = "text/csv; charset=utf-8"

type csvOutput struct {
	ContentType        string `header:"Content-Type"`
	ContentDisposition string `header:"Content-Disposition"`
	CacheControl       string `header:"Cache-Control"`
	Body               []byte
}

// reportFilter reads the range asked, the last week up to today by default.
func reportFilter(in *reportInput, today time.Time) (ReportFilter, error) {
	f := ReportFilter{Until: today}

	if in.Until != "" {
		until, err := time.Parse(time.DateOnly, in.Until)
		if err != nil {
			return ReportFilter{}, ErrReportRangeInvalid
		}

		f.Until = until
	}

	f.Since = f.Until.AddDate(0, 0, 1-defaultReportDays)

	if in.Since != "" {
		since, err := time.Parse(time.DateOnly, in.Since)
		if err != nil {
			return ReportFilter{}, ErrReportRangeInvalid
		}

		f.Since = since
	}

	if in.SellerID != uuid.Nil {
		f.SellerID = &in.SellerID
	}

	clock, ok := platform.ParseClock(in.TimeFrom, in.TimeUntil)
	if !ok {
		return ReportFilter{}, ErrReportRangeInvalid
	}

	f.Clock = clock

	return f, nil
}

func reportOf(r Report) *reportOutput {
	out := &reportOutput{}
	out.Body.Since, out.Body.Until = r.Since.Format(time.DateOnly), r.Until.Format(time.DateOnly)
	out.Body.Totals = countsOf(r.Totals)
	out.Body.Accounts = r.Accounts
	out.Body.Customers, out.Body.Returning = r.Customers, r.Returning

	out.Body.Days = make([]reportDayBody, len(r.Days))
	for i, d := range r.Days {
		out.Body.Days[i] = reportDayBody{Day: d.Day.Format(time.DateOnly), Counts: countsOf(d.Counts)}
	}

	out.Body.Stores = make([]reportStoreBody, len(r.Stores))
	for i, st := range r.Stores {
		out.Body.Stores[i] = reportStoreBody{
			SellerID: st.SellerID, Name: st.Name, Counts: countsOf(st.Counts), DaysPosted: st.DaysPosted, FullDays: st.FullDays,
		}
	}

	out.Body.StoreDays = make([]reportStoreDayBody, len(r.StoreDays))
	for i, sd := range r.StoreDays {
		out.Body.StoreDays[i] = reportStoreDayBody{
			Day: sd.Day.Format(time.DateOnly), SellerID: sd.SellerID, Name: sd.Name, Counts: countsOf(sd.Counts),
		}
	}

	return out
}

func countsOf(c Counts) countsBody { return countsBody(c) }
