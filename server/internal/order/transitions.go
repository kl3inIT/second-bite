package order

import (
	"cmp"
	"context"
	"errors"
	"fmt"
	"log/slog"
	"slices"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/kl3inIT/second-bite/server/internal/order/internal/db"
	"github.com/kl3inIT/second-bite/server/internal/platform"
)

// Cancel cancels an order for its customer, signed in or holding its access,
// until the seller marks it ready, and gives its units back to their
// offers in the same transaction.
func (s *Service) Cancel(ctx context.Context, id uuid.UUID, access, reason string) (Order, error) {
	caller, signedIn := platform.CallerFrom(ctx)

	reason = strings.TrimSpace(reason)
	if utf8.RuneCountInString(reason) > 200 {
		reason = string([]rune(reason)[:200])
	}

	err := s.transition(ctx, id, func(q *db.Queries, tx pgx.Tx, o Order) error {
		if !s.isCustomer(ctx, o, access) {
			return ErrNotFound
		}

		// Until the seller marks it ready, even once the window has opened (SEC-121); an expired order reads as expired.
		if o.Status != StatusConfirmed {
			return ErrCancelTooLate
		}

		if err := q.MarkCancelled(ctx, db.MarkCancelledParams{ID: id, CancelReason: reason}); err != nil {
			return fmt.Errorf("cancelling the order: %w", err)
		}

		for _, l := range o.Lines {
			if err := s.offers.Return(ctx, tx, l.OfferID, l.Units); err != nil {
				return err
			}
		}

		if err := q.InsertEvent(ctx, db.InsertEventParams{
			OrderID: id, Kind: "cancelled", ActorID: uuid.NullUUID{UUID: caller.AccountID, Valid: signedIn},
		}); err != nil {
			return err
		}

		if err := s.pushCancelled(ctx, tx, o); err != nil {
			return err
		}

		return notifyOrder(ctx, tx, id, o.SellerID, StatusCancelled)
	})
	if err != nil {
		return Order{}, err
	}

	s.logged(ctx, "order cancelled", "order.order.cancelled", id, caller)

	return s.Get(ctx, id, access)
}

// Ready marks an order ready for collection, which tells its customer to come.
// Marking it ready again changes nothing.
func (s *Service) Ready(ctx context.Context, id uuid.UUID) (Order, error) {
	caller, err := s.staffOf(ctx, id)
	if err != nil {
		return Order{}, err
	}

	err = s.transition(ctx, id, func(q *db.Queries, tx pgx.Tx, o Order) error {
		switch o.Status {
		case StatusReady:
			return nil
		case StatusConfirmed:
		case StatusCollected, StatusCancelled, StatusRefused, StatusExpired:
			return ErrTransitionNotAllowed
		}

		if err := q.MarkReady(ctx, id); err != nil {
			return fmt.Errorf("marking the order ready: %w", err)
		}

		if err := q.InsertEvent(ctx, db.InsertEventParams{OrderID: id, Kind: "ready", ActorID: actor(caller)}); err != nil {
			return err
		}

		if err := s.pushReady(ctx, tx, o); err != nil {
			return err
		}

		return notifyOrder(ctx, tx, id, o.SellerID, StatusReady)
	})
	if err != nil {
		return Order{}, err
	}

	s.logged(ctx, "order ready", "order.order.ready", id, caller)

	return s.Get(ctx, id, "")
}

// HandOver hands an order over within its window, once staff have matched the
// collector to it by its QR code or by the name and phone number on it, or
// later, for staff who handed it over but pressed "Đã giao" after the window:
// an order that expired is handed over until handOverGrace after its window.
// An order already collected, by staff or confirmed by its customer, is
// answered as it is.
func (s *Service) HandOver(ctx context.Context, id uuid.UUID) (Order, error) {
	caller, err := s.staffOf(ctx, id)
	if err != nil {
		return Order{}, err
	}

	var collected bool

	err = s.transition(ctx, id, func(q *db.Queries, tx pgx.Tx, o Order) error {
		collected, err = s.collect(ctx, q, tx, o, SideSeller, actor(caller))

		return err
	})
	if err != nil {
		return Order{}, err
	}

	if collected {
		s.logged(ctx, "order collected", "order.collection.confirmed", id, caller, slog.String("collected_by", string(SideSeller)))
	}

	return s.Get(ctx, id, "")
}

// Collect is its customer's word, signed in or holding its access, that they
// collected the order: within its window, as a hand-over, for a store that did
// not press "Đã giao". The order is then collected as if staff had handed it
// over. An order already collected is answered as it is, so the store and its
// customer confirming at once make one collection.
func (s *Service) Collect(ctx context.Context, id uuid.UUID, access string) (Order, error) {
	caller, signedIn := platform.CallerFrom(ctx)

	var collected bool

	err := s.transition(ctx, id, func(q *db.Queries, tx pgx.Tx, o Order) error {
		if !s.isCustomer(ctx, o, access) {
			return ErrNotFound
		}

		var err error

		collected, err = s.collect(ctx, q, tx, o, SideCustomer, uuid.NullUUID{UUID: caller.AccountID, Valid: signedIn})

		return err
	})
	if err != nil {
		return Order{}, err
	}

	if collected {
		s.logged(ctx, "order collected", "order.collection.confirmed", id, caller, slog.String("collected_by", string(SideCustomer)))
	}

	return s.Get(ctx, id, access)
}

// handOverGrace is how long after its window an order that expired may still
// be handed over by staff, and a late hand-over taken back: as long as its
// customer may report a problem with it.
const handOverGrace = problemGrace

// handOverUntil is when staff can no longer hand o over late: handOverGrace
// after its window, for an order that expired. None for an order in any other
// state, or once that time has passed.
func (s *Service) handOverUntil(o Order) *time.Time {
	if o.Status != StatusExpired {
		return nil
	}

	until := o.WindowEnd.Add(handOverGrace)
	if !s.now().Before(until) {
		return nil
	}

	return &until
}

// collect ends o as collected, confirmed by side, in the transaction that
// locked it: still open and its window opened, or expired and handed over late
// by the seller's people, it records one event and tells the sockets following
// it and its seller's orders. An order already collected is left as it is and
// collect answers false.
func (s *Service) collect(ctx context.Context, q *db.Queries, tx pgx.Tx, o Order, by Side, who uuid.NullUUID) (bool, error) {
	switch {
	case o.Status == StatusCollected:
		return false, nil
	case by == SideSeller && s.handOverUntil(o) != nil:
	case !o.Status.open():
		return false, ErrTransitionNotAllowed
	case s.now().Before(o.WindowStart):
		return false, ErrOutsideWindow
	}

	if err := q.MarkCollected(ctx, db.MarkCollectedParams{ID: o.ID, CollectedBy: textOf(string(by))}); err != nil {
		return false, fmt.Errorf("collecting the order: %w", err)
	}

	if err := q.InsertEvent(ctx, db.InsertEventParams{OrderID: o.ID, Kind: "collected", ActorID: who}); err != nil {
		return false, err
	}

	return true, notifyOrder(ctx, tx, o.ID, o.SellerID, StatusCollected)
}

// Reopen takes a mistaken hand-over or refusal back: the order is open again,
// and the units a refusal had returned are taken again, or the call fails when
// they are gone. A hand-over made after the window is taken back to expired,
// until handOverGrace after the window. An order its customer cancelled stays
// cancelled, and so does any other whose window is over.
func (s *Service) Reopen(ctx context.Context, id uuid.UUID) (Order, error) {
	caller, err := s.staffOf(ctx, id)
	if err != nil {
		return Order{}, err
	}

	err = s.transition(ctx, id, func(q *db.Queries, tx pgx.Tx, o Order) error {
		to, ok := s.reopenedTo(o)
		if !ok {
			return ErrTransitionNotAllowed
		}

		if o.Status == StatusRefused && o.RefuseReason.foodKept() {
			// One order of identifiers, so two orders sharing offers never wait on each other's rows.
			lines := slices.SortedFunc(slices.Values(o.Lines), func(a, b Line) int {
				return cmp.Compare(a.OfferID.String(), b.OfferID.String())
			})

			for _, l := range lines {
				// Without the cap per order: the order met it when placed, and a
				// reopening corrects the store's refusal (SEC-205).
				if err := s.offers.TakeBack(ctx, tx, l.OfferID, l.Units); err != nil {
					return takeFailure(err)
				}
			}
		}

		if err := q.MarkReopened(ctx, db.MarkReopenedParams{ID: id, State: string(to)}); err != nil {
			return fmt.Errorf("reopening the order: %w", err)
		}

		if err := q.InsertEvent(ctx, db.InsertEventParams{OrderID: id, Kind: "reopened", ActorID: actor(caller)}); err != nil {
			return err
		}

		return notifyOrder(ctx, tx, id, o.SellerID, to)
	})
	if err != nil {
		return Order{}, err
	}

	s.logged(ctx, "order reopened", "order.order.reopened", id, caller)

	return s.Get(ctx, id, "")
}

// reopenedTo is the state Reopen returns o to, and whether it may: confirmed
// for one collected or refused within its window, but not refused as
// withdrawn; expired for one handed over after its window, until
// handOverGrace after it.
func (s *Service) reopenedTo(o Order) (Status, bool) {
	if o.Status == StatusCollected && o.CollectedAt != nil && !o.CollectedAt.Before(o.WindowEnd) {
		return StatusExpired, s.now().Before(o.WindowEnd.Add(handOverGrace))
	}

	ok := (o.Status == StatusCollected || o.Status == StatusRefused) && o.WindowEnd.After(s.now()) &&
		o.RefuseReason != RefuseWithdrawn

	return StatusConfirmed, ok
}

// Refuse ends an order staff will not hand over: the food is no longer
// suitable, the order is wrong, the customer did not answer or come, or the
// food ran out. Its units go back to their offers when the customer did not
// come, and are not offered again otherwise.
func (s *Service) Refuse(ctx context.Context, id uuid.UUID, reason RefuseReason, note string) (Order, error) {
	note = strings.TrimSpace(note)
	if !reason.valid() || utf8.RuneCountInString(note) > 200 {
		return Order{}, ErrRefusalInvalid
	}

	caller, err := s.staffOf(ctx, id)
	if err != nil {
		return Order{}, err
	}

	err = s.transition(ctx, id, func(q *db.Queries, tx pgx.Tx, o Order) error {
		if !o.Status.open() {
			return ErrTransitionNotAllowed
		}

		if err := q.MarkRefused(ctx, db.MarkRefusedParams{ID: id, RefuseReason: textOf(string(reason)), RefuseNote: note}); err != nil {
			return fmt.Errorf("refusing the order: %w", err)
		}

		if reason.foodKept() {
			for _, l := range o.Lines {
				if err := s.offers.Return(ctx, tx, l.OfferID, l.Units); err != nil {
					return err
				}
			}
		}

		if err := q.InsertEvent(ctx, db.InsertEventParams{OrderID: id, Kind: "refused", ActorID: actor(caller)}); err != nil {
			return err
		}

		if err := s.pushRefused(ctx, tx, o, reason); err != nil {
			return err
		}

		return notifyOrder(ctx, tx, id, o.SellerID, StatusRefused)
	})
	if err != nil {
		return Order{}, err
	}

	s.logged(ctx, "order refused", "order.order.refused", id, caller)

	return s.Get(ctx, id, "")
}

// staffOf returns the caller when they are one of the order's seller's people;
// anyone else, admins included, does not act on it.
func (s *Service) staffOf(ctx context.Context, id uuid.UUID) (platform.Caller, error) {
	caller, err := platform.RequireCaller(ctx)
	if err != nil {
		return platform.Caller{}, err
	}

	o, err := s.read(ctx, id)
	if err != nil {
		return platform.Caller{}, err
	}

	member, err := s.sellers.Get(ctx, o.SellerID)
	if err != nil || member.MyRole == "" {
		return platform.Caller{}, ErrNotFound
	}

	return caller, nil
}

// transition locks an order, reads it with its lines and applies change in
// one transaction.
func (s *Service) transition(ctx context.Context, id uuid.UUID, change func(*db.Queries, pgx.Tx, Order) error) error {
	return pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := s.queries.WithTx(tx)

		row, err := q.LockOrder(ctx, id)
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrNotFound
		}

		if err != nil {
			return fmt.Errorf("locking the order: %w", err)
		}

		orders := []Order{s.fromRow(db.GetOrderRow(row))}
		// Read in the transaction: a second connection from the pool while this one is
		// held can wait for ever once the pool is full (SEC-128).
		if err := s.withLines(ctx, q, orders); err != nil {
			return err
		}

		return change(q, tx, orders[0])
	})
}

func textOf(s string) pgtype.Text { return pgtype.Text{String: s, Valid: s != ""} }

func (s *Service) logged(ctx context.Context, msg, event string, id uuid.UUID, caller platform.Caller, more ...any) {
	attrs := append([]any{slog.String("event", event), slog.String("order_id", id.String())}, more...)
	if caller.AccountID != uuid.Nil {
		attrs = append(attrs, slog.String("account_id", caller.AccountID.String()))
	}

	s.logger.InfoContext(ctx, msg, attrs...)
}

// actor is who made a transition, as order_events keeps them.
func actor(caller platform.Caller) uuid.NullUUID {
	return uuid.NullUUID{UUID: caller.AccountID, Valid: true}
}
