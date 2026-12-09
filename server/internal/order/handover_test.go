package order_test

import (
	"context"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/kl3inIT/second-bite/server/internal/order"
	"github.com/kl3inIT/second-bite/server/internal/platform"
)

// lateGrace is how long after its window staff may still hand over an order
// that expired (#286).
const lateGrace = 48 * time.Hour

// countEvents is how many events of kind an order holds.
func (f fixture) countEvents(t *testing.T, id uuid.UUID, kind string) int {
	t.Helper()

	var n int
	if err := f.pool.QueryRow(t.Context(),
		"SELECT count(*) FROM order_events WHERE order_id = $1 AND kind = $2", id, kind).Scan(&n); err != nil {
		t.Fatal(err)
	}

	return n
}

// lateScene is a store whose three orders' windows ended an hour ago: one
// read as expired, one stored so by the job, one its customer confirms.
type lateScene struct {
	owner, staff, customer, admin context.Context //nolint:containedctx // the callers of one scene, as the checks pass them
	shop                          uuid.UUID
	read, stored, mine            order.Order
}

func (f fixture) lateScene(t *testing.T) lateScene {
	t.Helper()

	sc := lateScene{
		owner: f.as(t, "owner", platform.RoleCustomer), staff: f.as(t, "staff", platform.RoleCustomer),
		customer: f.as(t, "customer", platform.RoleCustomer), admin: f.as(t, "admin", platform.RoleAdmin),
	}
	sc.shop = f.shop(sc.owner, t, "La Paris", "staff")
	croissant := f.post(sc.owner, t, sc.shop, "Croissant", 10, 20_000, time.Now())
	sc.read, sc.stored, sc.mine = f.placeOne(sc.customer, t, croissant), f.placeOne(sc.customer, t, croissant),
		f.placeOne(sc.customer, t, croissant)

	for _, o := range []order.Order{sc.read, sc.stored, sc.mine} {
		f.shift(t, o.ID, -3*time.Hour)
	}

	if _, err := f.pool.Exec(t.Context(), "UPDATE order_orders SET state = 'expired' WHERE id = $1", sc.stored.ID); err != nil {
		t.Fatal(err)
	}

	return sc
}

// testLateHandOver: staff who handed the food over but pressed "Đã giao" after
// the window still end the order as collected, whether the expiry job has
// stored it as expired or not; its customer may not, and a press taken back
// returns it to expired.
func testLateHandOver(t *testing.T, f fixture) {
	t.Helper()

	sc := f.lateScene(t)
	start := checkLateRead(t, f, sc)

	_, err := f.orders.Collect(sc.customer, sc.mine.ID, "")
	mustFail(t, "its customer confirming after the window", err, order.ErrTransitionNotAllowed)

	for name, o := range map[string]order.Order{"read as expired": sc.read, "stored as expired": sc.stored} {
		checkHandedOverLate(t, f, sc, name, o.ID)
	}

	if got, err := f.orders.Get(sc.customer, sc.read.ID, ""); err != nil || got.Status != order.StatusCollected {
		t.Errorf("the customer's order: %+v, %v", got.Status, err)
	}

	checkLateCounted(sc.admin, t, f, sc.shop, start)
	checkLateUndone(t, f, sc)
}

// checkLateRead: the seller's people are told until when an expired order may
// be handed over; its customer and admins are not. It returns the window's
// start.
func checkLateRead(t *testing.T, f fixture, sc lateScene) time.Time {
	t.Helper()

	seen, err := f.orders.Get(sc.staff, sc.read.ID, "")
	if err != nil || seen.Status != order.StatusExpired || seen.HandOverUntil == nil ||
		!seen.HandOverUntil.Equal(seen.WindowEnd.Add(lateGrace)) {
		t.Fatalf("the expired order to staff: %+v, %v", seen, err)
	}

	listed, err := f.orders.OfSeller(sc.owner, sc.shop, seen.WindowStart)
	if err != nil || len(listed) != 3 || listed[0].HandOverUntil == nil {
		t.Fatalf("the seller's list: %+v, %v", listed, err)
	}

	for who, ctx := range map[string]context.Context{"customer": sc.customer, "admin": sc.admin} {
		if got, err := f.orders.Get(ctx, sc.read.ID, ""); err != nil || got.HandOverUntil != nil {
			t.Errorf("the expired order to its %s: %v, %v", who, got.HandOverUntil, err)
		}
	}

	return seen.WindowStart
}

// checkHandedOverLate: staff hand the order over late, once.
func checkHandedOverLate(t *testing.T, f fixture, sc lateScene, name string, id uuid.UUID) {
	t.Helper()

	collected, err := f.orders.HandOver(sc.staff, id)
	if err != nil || collected.Status != order.StatusCollected || collected.CollectedBy != order.SideSeller ||
		collected.CollectedAt == nil || time.Since(*collected.CollectedAt) > time.Minute || collected.HandOverUntil != nil {
		t.Fatalf("handing over late, %s: %+v, %v", name, collected, err)
	}

	// A second press finds it as it is.
	if again, err := f.orders.HandOver(sc.owner, id); err != nil || again.CollectedAt == nil ||
		!again.CollectedAt.Equal(*collected.CollectedAt) {
		t.Errorf("a second press, %s: %+v, %v", name, again, err)
	}

	if n := f.countEvents(t, id, "collected"); n != 1 {
		t.Errorf("collected events, %s: %d, want 1", name, n)
	}
}

// checkLateUndone: "Hoàn tác" returns a late hand-over to expired, with one
// event and none from the expiry job, and it may be handed over again.
func checkLateUndone(t *testing.T, f fixture, sc lateScene) {
	t.Helper()

	// Other checks run the expiry job too, which may have expired it before it was handed over.
	expiredBefore := f.countEvents(t, sc.read.ID, "expired")

	back, err := f.orders.Reopen(sc.staff, sc.read.ID)
	if err != nil || back.Status != order.StatusExpired || back.CollectedAt != nil || back.CollectedBy != "" ||
		back.HandOverUntil == nil {
		t.Fatalf("a late hand-over taken back: %+v, %v", back, err)
	}

	f.expectState(t, sc.read.ID, "expired", "a late hand-over taken back")

	if n := f.countEvents(t, sc.read.ID, "reopened"); n != 1 {
		t.Errorf("reopened events: %d, want 1", n)
	}

	if err := f.orders.ExpireEnded(t.Context()); err != nil {
		t.Fatal(err)
	}

	if n := f.countEvents(t, sc.read.ID, "expired"); n != expiredBefore {
		t.Errorf("expired events after it was taken back: %d, want %d", n, expiredBefore)
	}

	if _, err := f.orders.HandOver(sc.staff, sc.read.ID); err != nil {
		t.Errorf("handing over again after the undo: %v", err)
	}
}

// checkLateCounted: the late hand-overs of shop count as collected in the
// admin's report and in the orders the shift report reads.
func checkLateCounted(admin context.Context, t *testing.T, f fixture, shop uuid.UUID, start time.Time) {
	t.Helper()

	day := start.In(time.FixedZone("", 7*60*60))
	since := time.Date(day.Year(), day.Month(), day.Day(), 0, 0, 0, 0, day.Location())

	days, err := f.orders.OrderDays(t.Context(), since, since.AddDate(0, 0, 1), &shop, platform.Clock{})
	if err != nil {
		t.Fatal(err)
	}

	collected := 0
	for _, d := range days {
		collected += d.Collected
	}

	if collected != 2 {
		t.Errorf("the report's collected orders: %d, want 2", collected)
	}

	page, err := f.orders.ListForAdmins(admin, order.AdminFilter{SellerID: shop, Page: 1, Size: 10})
	if err != nil || page.Counts[order.StatusCollected] != 2 || page.Counts[order.StatusExpired] != 1 {
		t.Errorf("the shift report's orders: %v, %v", page.Counts, err)
	}
}

// testLateHandOverEnds: two days after its window an expired order is no
// longer handed over nor a late hand-over taken back, and an order that ended
// otherwise is never handed over late.
func testLateHandOverEnds(t *testing.T, f fixture) {
	t.Helper()

	owner := f.as(t, "owner", platform.RoleCustomer)
	customer := f.as(t, "customer", platform.RoleCustomer)
	shop := f.shop(owner, t, "La Paris")
	croissant := f.post(owner, t, shop, "Croissant", 10, 20_000, time.Now())
	later := f.post(owner, t, shop, "Bánh mì", 5, 20_000, time.Now().Add(time.Hour))

	old, undone, refused := f.placeOne(customer, t, croissant), f.placeOne(customer, t, croissant), f.placeOne(customer, t, croissant)
	cancelled := f.placeOne(customer, t, later)

	if _, err := f.orders.Cancel(customer, cancelled.ID, "", ""); err != nil {
		t.Fatal(err)
	}

	if _, err := f.orders.Refuse(owner, refused.ID, order.RefuseNoShow, ""); err != nil {
		t.Fatal(err)
	}

	// Its window ended 49 hours ago.
	f.shift(t, old.ID, -lateGrace-3*time.Hour)

	if got, err := f.orders.Get(owner, old.ID, ""); err != nil || got.Status != order.StatusExpired || got.HandOverUntil != nil {
		t.Errorf("an order expired 49 hours ago, to staff: %+v, %v", got, err)
	}

	_, err := f.orders.HandOver(owner, old.ID)
	mustFail(t, "handing over 49 hours after the window", err, order.ErrTransitionNotAllowed)

	for name, o := range map[string]order.Order{"cancelled": cancelled, "refused": refused} {
		f.shift(t, o.ID, -5*time.Hour)

		_, err := f.orders.HandOver(owner, o.ID)
		mustFail(t, "handing over late an order "+name, err, order.ErrTransitionNotAllowed)
	}

	// A late hand-over is taken back only within the same two days.
	f.shift(t, undone.ID, -3*time.Hour)

	if _, err := f.orders.HandOver(owner, undone.ID); err != nil {
		t.Fatal(err)
	}

	f.shift(t, undone.ID, -lateGrace)

	_, err = f.orders.Reopen(owner, undone.ID)
	mustFail(t, "taking a late hand-over back after two days", err, order.ErrTransitionNotAllowed)
}
