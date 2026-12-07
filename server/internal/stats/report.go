package stats

import (
	"cmp"
	"context"
	"fmt"
	"slices"
	"time"

	"github.com/google/uuid"

	"github.com/kl3inIT/second-bite/server/internal/order"
	"github.com/kl3inIT/second-bite/server/internal/platform"
	"github.com/kl3inIT/second-bite/server/internal/stats/internal/db"
)

// maxReportDays bounds the days one report reads.
const maxReportDays = 92

// fullDayUnits are the portions a store posts on a day for the support
// programme to count it full: "7 to 10 portions a day" (SEC-200).
const fullDayUnits = 7

// ErrReportRangeInvalid refuses a range that ends before it starts or is too long.
var ErrReportRangeInvalid = platform.NewFailure("REPORT_RANGE_INVALID", platform.CategoryValidation, platform.Words{
	VI: "Khoảng ngày không hợp lệ: ngày bắt đầu không sau ngày kết thúc, và tối đa 92 ngày.",
	EN: "The range of days is not valid: it starts no later than it ends and holds at most 92 days.",
})

// Counts are the numbers of a day, a store, or both.
type Counts struct {
	// Views and People count the pages opened and the browsers that opened
	// them, one a day; HomeViews the home's and QRViews those the poster's
	// code brought.
	Views, People, HomeViews, QRViews int
	// Offers and UnitsPosted are what was posted for the day.
	Offers, UnitsPosted int
	// Held counts every order of the day; Collected, Cancelled, Refused and
	// Expired how they ended.
	Held, UnitsHeld, Collected, UnitsCollected, Cancelled, Refused, Expired int
	// CollectedByCustomer counts the collected orders whose customer confirmed
	// the collection, the store not having handed them over first.
	CollectedByCustomer int
	// CollectedVND is what the collected orders came to at the counter.
	CollectedVND int64
	// NewAccounts and NewCustomers are the site's, whatever store is chosen,
	// and none on a store's numbers (SEC-192): the accounts created on the
	// day, and the customers whose first order, by phone number, is collected
	// on it.
	NewAccounts, NewCustomers int
	// OriginalVND is what the collected orders' dishes cost at their original
	// price, and DiscountVND the discounts Second Bite paid back on them,
	// taken by DiscountOrders of them.
	OriginalVND, DiscountVND int64
	DiscountOrders           int
	// GramsCollected are the grams of the units collected whose offer gives a
	// weight, and UnitsWeighed how many units those are.
	GramsCollected, UnitsWeighed int
}

func (c *Counts) addViews(o Counts) {
	c.Views += o.Views
	c.People += o.People
	c.HomeViews += o.HomeViews
	c.QRViews += o.QRViews
}

func (c *Counts) addUsers(o Counts) {
	c.NewAccounts += o.NewAccounts
	c.NewCustomers += o.NewCustomers
}

func (c *Counts) addTrade(o Counts) {
	c.Offers += o.Offers
	c.UnitsPosted += o.UnitsPosted
	c.Held += o.Held
	c.UnitsHeld += o.UnitsHeld
	c.Collected += o.Collected
	c.UnitsCollected += o.UnitsCollected
	c.CollectedByCustomer += o.CollectedByCustomer
	c.Cancelled += o.Cancelled
	c.Refused += o.Refused
	c.Expired += o.Expired
	c.CollectedVND += o.CollectedVND
	c.OriginalVND += o.OriginalVND
	c.DiscountVND += o.DiscountVND
	c.DiscountOrders += o.DiscountOrders
	c.GramsCollected += o.GramsCollected
	c.UnitsWeighed += o.UnitsWeighed
}

// ReportFilter is what an admin reads the report by: days in Vietnam, both
// included, and one store or all of them.
type ReportFilter struct {
	Since, Until time.Time
	SellerID     *uuid.UUID
	// Clock keeps the posts and orders whose window starts, and the views
	// opened, in that part of each day; the zero Clock is the whole day. New
	// users and customers are counted on the whole day whatever it is.
	Clock platform.Clock
}

// DayCounts are a day's numbers.
type DayCounts struct {
	Day time.Time
	Counts
}

// StoreCounts are a store's numbers over the range.
type StoreCounts struct {
	SellerID uuid.UUID
	Name     string
	Counts
	// DaysPosted are the days the store has a post on, and FullDays those it
	// posted at least fullDayUnits portions on (SEC-200).
	DaysPosted, FullDays int
}

// StoreDayCounts are a store's numbers on a day.
type StoreDayCounts struct {
	Day      time.Time
	SellerID uuid.UUID
	Name     string
	Counts
}

// Report is the admin's report (SEC-80): the totals, every day of the range,
// each store over the range, and each store on each day it has numbers.
// People add up over days, since a visitor's key changes every day. Accounts
// are those there are at the end of the range (SEC-192).
type Report struct {
	Since, Until time.Time
	// Clock is the part of each day the report keeps.
	Clock    platform.Clock
	Totals   Counts
	Accounts int
	// Customers had an order handed over in the range, and Returning of them
	// had one on another day too, up to its end; the site's, whatever store is
	// chosen (SEC-200).
	Customers, Returning int
	Days                 []DayCounts
	Stores               []StoreCounts
	StoreDays            []StoreDayCounts
}

type storeDay struct {
	day    time.Time
	seller uuid.UUID
}

// Report reads the numbers of f for an admin. The views are this module's;
// the posts, the orders and the stores' names are asked of their modules.
// With a store chosen, the views are those of its page and its dishes'. A
// report key reads it too (#281).
func (s *Service) Report(ctx context.Context, f ReportFilter) (Report, error) {
	if err := platform.RequireReportReader(ctx); err != nil {
		return Report{}, err
	}

	if f.Until.Before(f.Since) || f.Until.Sub(f.Since) >= maxReportDays*24*time.Hour {
		return Report{}, ErrReportRangeInvalid
	}

	cells, err := s.storeDays(ctx, f)
	if err != nil {
		return Report{}, err
	}

	days := map[time.Time]*Counts{}
	for d := f.Since; !d.After(f.Until); d = d.AddDate(0, 0, 1) {
		days[d] = &Counts{}
	}

	for key, c := range cells {
		if day, ok := days[key.day]; ok {
			day.addTrade(*c)

			if f.SellerID != nil {
				day.addViews(*c)
			}
		}
	}

	if f.SellerID == nil {
		if err := s.siteViews(ctx, f, days); err != nil {
			return Report{}, err
		}
	}

	accounts, customers, err := s.newUsers(ctx, f, days)
	if err != nil {
		return Report{}, err
	}

	r, err := s.assemble(ctx, f, days, cells)
	if err != nil {
		return Report{}, err
	}

	r.Accounts = accounts
	r.Customers, r.Returning = customers.Customers, customers.Returning

	return r, nil
}

// siteViews adds every view of the site to days, for a report of every store.
func (s *Service) siteViews(ctx context.Context, f ReportFilter, days map[time.Time]*Counts) error {
	from, until := f.Clock.Bounds()

	views, err := s.queries.ViewDays(ctx, db.ViewDaysParams{Since: date(f.Since), Until: date(f.Until), TimeFrom: from, TimeUntil: until})
	if err != nil {
		return fmt.Errorf("counting the views: %w", err)
	}

	for _, v := range views {
		if day, ok := days[v.Day.Time]; ok {
			day.addViews(Counts{Views: int(v.Views), People: int(v.People), HomeViews: int(v.HomeViews), QRViews: int(v.QrViews)})
		}
	}

	return nil
}

// newUsers adds the site's new accounts and first-time customers to days, and
// answers the accounts there are at the end of the range (SEC-192) and the
// range's customers with those who came back (SEC-200). They are the site's
// whatever store is chosen: an account and a customer belong to no store.
func (s *Service) newUsers(ctx context.Context, f ReportFilter, days map[time.Time]*Counts) (int, order.Customers, error) {
	since := time.Date(f.Since.Year(), f.Since.Month(), f.Since.Day(), 0, 0, 0, 0, vietnam)
	until := time.Date(f.Until.Year(), f.Until.Month(), f.Until.Day()+1, 0, 0, 0, 0, vietnam)

	accounts, total, err := s.identities.AccountDays(ctx, since, until)
	if err != nil {
		return 0, order.Customers{}, err
	}

	for _, a := range accounts {
		if day, ok := days[a.Day]; ok {
			day.NewAccounts += a.Accounts
		}
	}

	firsts, err := s.orders.FirstOrderDays(ctx, since, until)
	if err != nil {
		return 0, order.Customers{}, err
	}

	for _, c := range firsts {
		if day, ok := days[c.Day]; ok {
			day.NewCustomers += c.Customers
		}
	}

	customers, err := s.orders.CollectedCustomers(ctx, since, until)
	if err != nil {
		return 0, order.Customers{}, err
	}

	return total, customers, nil
}

// storeDays merges the views, the posts and the orders of each store and day.
func (s *Service) storeDays(ctx context.Context, f ReportFilter) (map[storeDay]*Counts, error) {
	since := time.Date(f.Since.Year(), f.Since.Month(), f.Since.Day(), 0, 0, 0, 0, vietnam)
	until := time.Date(f.Until.Year(), f.Until.Month(), f.Until.Day()+1, 0, 0, 0, 0, vietnam)
	cells := map[storeDay]*Counts{}

	cell := func(day time.Time, seller uuid.UUID) *Counts {
		key := storeDay{day, seller}
		if cells[key] == nil {
			cells[key] = &Counts{}
		}

		return cells[key]
	}

	posts, err := s.offers.PostDays(ctx, since, until, f.SellerID, f.Clock)
	if err != nil {
		return nil, err
	}

	for _, p := range posts {
		cell(p.Day, p.SellerID).addTrade(Counts{Offers: p.Offers, UnitsPosted: p.Units})
	}

	orders, err := s.orders.OrderDays(ctx, since, until, f.SellerID, f.Clock)
	if err != nil {
		return nil, err
	}

	for _, o := range orders {
		cell(o.Day, o.SellerID).addTrade(Counts{
			Held: o.Held, UnitsHeld: o.UnitsHeld, Collected: o.Collected, UnitsCollected: o.UnitsCollected,
			CollectedByCustomer: o.CollectedByCustomer,
			Cancelled:           o.Cancelled, Refused: o.Refused, Expired: o.Expired, CollectedVND: o.CollectedVND,
			OriginalVND: o.OriginalVND, DiscountVND: o.DiscountVND, DiscountOrders: o.DiscountOrders,
		})
	}

	if err := s.weighCollected(ctx, since, until, f, cell); err != nil {
		return nil, err
	}

	views, err := s.storeViewDays(ctx, f)
	if err != nil {
		return nil, err
	}

	for _, v := range views {
		if f.SellerID == nil || v.SellerID == *f.SellerID {
			cell(v.Day.Time, v.SellerID).addViews(Counts{Views: int(v.Views), People: int(v.People), QRViews: int(v.QrViews)})
		}
	}

	return cells, nil
}

// weighCollected adds to each store and day the grams of the units collected
// whose offer gives a weight per unit, asked of offer.
func (s *Service) weighCollected(ctx context.Context, since, until time.Time, f ReportFilter, cell func(time.Time, uuid.UUID) *Counts) error {
	outcomes, err := s.orders.OfferOutcomes(ctx, since, until, f.SellerID, f.Clock)
	if err != nil {
		return err
	}

	ids := make([]uuid.UUID, 0, len(outcomes))
	for _, o := range outcomes {
		if o.UnitsCollected > 0 {
			ids = append(ids, o.OfferID)
		}
	}

	if len(ids) == 0 {
		return nil
	}

	weights, err := s.offers.WeightsOf(ctx, ids)
	if err != nil {
		return err
	}

	for _, o := range outcomes {
		if grams, ok := weights[o.OfferID]; ok && o.UnitsCollected > 0 {
			cell(o.Day, o.SellerID).addTrade(Counts{GramsCollected: grams * o.UnitsCollected, UnitsWeighed: o.UnitsCollected})
		}
	}

	return nil
}

// storeViewDays counts the views of stores' pages and of their dishes', the
// dishes' stores asked of offer.
func (s *Service) storeViewDays(ctx context.Context, f ReportFilter) ([]db.StoreViewDaysRow, error) {
	from, until := f.Clock.Bounds()

	dishes, err := s.queries.OfferSubjects(ctx, db.OfferSubjectsParams{
		Since: date(f.Since), Until: date(f.Until), TimeFrom: from, TimeUntil: until,
	})
	if err != nil {
		return nil, fmt.Errorf("reading the dishes viewed: %w", err)
	}

	owners, err := s.offers.SellersOf(ctx, dishes)
	if err != nil {
		return nil, err
	}

	params := db.StoreViewDaysParams{Since: date(f.Since), Until: date(f.Until), TimeFrom: from, TimeUntil: until}
	for dish, seller := range owners {
		params.OfferIds = append(params.OfferIds, dish)
		params.OfferSellers = append(params.OfferSellers, seller)
	}

	views, err := s.queries.StoreViewDays(ctx, params)
	if err != nil {
		return nil, fmt.Errorf("counting the stores' views: %w", err)
	}

	return views, nil
}

// assemble names the stores and orders the report: the days in order, the
// stores by orders held then name, a store's days by day then name.
func (s *Service) assemble(ctx context.Context, f ReportFilter, days map[time.Time]*Counts, cells map[storeDay]*Counts) (Report, error) {
	r := Report{Since: f.Since, Until: f.Until, Clock: f.Clock}

	for day, c := range days {
		r.Days = append(r.Days, DayCounts{Day: day, Counts: *c})
		r.Totals.addViews(*c)
		r.Totals.addTrade(*c)
		r.Totals.addUsers(*c)
	}

	slices.SortFunc(r.Days, func(a, b DayCounts) int { return a.Day.Compare(b.Day) })

	stores := map[uuid.UUID]*StoreCounts{}

	for key, c := range cells {
		if stores[key.seller] == nil {
			stores[key.seller] = &StoreCounts{SellerID: key.seller}
		}

		st := stores[key.seller]
		st.addViews(*c)
		st.addTrade(*c)

		if c.Offers > 0 {
			st.DaysPosted++
		}

		if c.UnitsPosted >= fullDayUnits {
			st.FullDays++
		}
	}

	ids := make([]uuid.UUID, 0, len(stores))
	for id := range stores {
		ids = append(ids, id)
	}

	names, err := s.sellers.NamesOf(ctx, ids)
	if err != nil {
		return Report{}, err
	}

	for id, st := range stores {
		st.Name = names[id]
		r.Stores = append(r.Stores, *st)
	}

	slices.SortFunc(r.Stores, func(a, b StoreCounts) int {
		return cmp.Or(cmp.Compare(b.Held, a.Held), cmp.Compare(a.Name, b.Name), cmp.Compare(a.SellerID.String(), b.SellerID.String()))
	})

	for key, c := range cells {
		r.StoreDays = append(r.StoreDays, StoreDayCounts{Day: key.day, SellerID: key.seller, Name: names[key.seller], Counts: *c})
	}

	slices.SortFunc(r.StoreDays, func(a, b StoreDayCounts) int {
		return cmp.Or(a.Day.Compare(b.Day), cmp.Compare(a.Name, b.Name), cmp.Compare(a.SellerID.String(), b.SellerID.String()))
	})

	return r, nil
}
