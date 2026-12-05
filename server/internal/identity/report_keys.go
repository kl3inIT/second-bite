package identity

import (
	"context"
	"crypto/rand"
	"encoding/base64"
	"errors"
	"fmt"
	"log/slog"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/kl3inIT/second-bite/server/internal/audit"
	"github.com/kl3inIT/second-bite/server/internal/identity/internal/db"
	"github.com/kl3inIT/second-bite/server/internal/platform"
)

// A report key is sbr_ and 32 random bytes in unpadded base64url; its first
// eight characters are kept to tell it apart in a list, as Plausible keeps a
// key's prefix and Gitea the last eight of a token (#281).
const (
	reportKeyBytes        = 32
	reportKeyPrefixLength = 8
	maxReportKeyName      = 100
)

// ReportKey is a report key as admins list it; the key itself is never kept.
type ReportKey struct {
	ID   uuid.UUID
	Name string
	// Prefix is the key's first eight characters.
	Prefix string
	// CreatedBy names the admin who made it, their address or username; empty
	// once their account is deleted.
	CreatedBy  string
	CreatedAt  time.Time
	LastUsedAt *time.Time
	RevokedAt  *time.Time
}

// ReportKeys lists every report key, the newest first, to an admin.
func (s *Service) ReportKeys(ctx context.Context) ([]ReportKey, error) {
	if _, err := platform.RequireAdmin(ctx); err != nil {
		return nil, err
	}

	rows, err := s.queries.ListReportKeys(ctx)
	if err != nil {
		return nil, fmt.Errorf("listing the report keys: %w", err)
	}

	keys := make([]ReportKey, 0, len(rows))
	for _, r := range rows {
		keys = append(keys, reportKeyOf(db.GetReportKeyRow(r)))
	}

	return keys, nil
}

// CreateReportKey makes a report key named name, for the admin of ctx, and
// returns it with the key, which is shown only now: only its SHA-256 is kept.
// Making it is recorded in the audit trail.
func (s *Service) CreateReportKey(ctx context.Context, name string) (ReportKey, string, error) {
	caller, err := platform.RequireAdmin(ctx)
	if err != nil {
		return ReportKey{}, "", err
	}

	name = strings.TrimSpace(name)
	if name == "" || utf8.RuneCountInString(name) > maxReportKeyName {
		return ReportKey{}, "", ErrReportKeyNameInvalid
	}

	secret := make([]byte, reportKeyBytes)
	_, _ = rand.Read(secret) // crypto/rand.Read never fails (Go 1.24)
	key := platform.ReportKeyPrefix + base64.RawURLEncoding.EncodeToString(secret)

	var k ReportKey

	err = pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := s.queries.WithTx(tx)

		row, err := q.InsertReportKey(ctx, db.InsertReportKeyParams{
			Name: name, KeyHash: tokenHash(key), KeyPrefix: key[:reportKeyPrefixLength],
			CreatedBy: uuid.NullUUID{UUID: caller.AccountID, Valid: true},
		})
		if err != nil {
			return fmt.Errorf("making the report key: %w", err)
		}

		k = ReportKey{
			ID: row.ID, Name: name, Prefix: key[:reportKeyPrefixLength], CreatedBy: caller.Label, CreatedAt: row.CreatedAt,
		}

		return s.trail.Record(ctx, tx, reportKeyResource(k), audit.ReportKeyCreated{Name: name})
	})
	if err != nil {
		return ReportKey{}, "", err
	}

	s.logger.InfoContext(ctx, "report key created",
		slog.String("event", "identity.report_key.created"),
		slog.String("report_key_id", k.ID.String()),
		slog.String("account_id", caller.AccountID.String()),
	)

	return k, key, nil
}

// RevokeReportKey revokes the report key id, for an admin: its next request is
// refused as an unknown token is. Revoking is recorded in the audit trail;
// revoking a revoked key changes and records nothing.
func (s *Service) RevokeReportKey(ctx context.Context, id uuid.UUID) (ReportKey, error) {
	caller, err := platform.RequireAdmin(ctx)
	if err != nil {
		return ReportKey{}, err
	}

	var (
		k       ReportKey
		revoked bool
	)

	err = pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error {
		q := s.queries.WithTx(tx)

		_, err := q.RevokeReportKey(ctx, id)
		revoked = err == nil

		if err != nil && !errors.Is(err, pgx.ErrNoRows) {
			return fmt.Errorf("revoking the report key: %w", err)
		}

		row, err := q.GetReportKey(ctx, id)
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrReportKeyNotFound
		}

		if err != nil {
			return fmt.Errorf("reading the report key: %w", err)
		}

		k = reportKeyOf(row)

		if !revoked {
			return nil
		}

		return s.trail.Record(ctx, tx, reportKeyResource(k), audit.ReportKeyRevoked{})
	})
	if err != nil {
		return ReportKey{}, err
	}

	if revoked {
		s.logger.InfoContext(ctx, "report key revoked",
			slog.String("event", "identity.report_key.revoked"),
			slog.String("report_key_id", k.ID.String()),
			slog.String("account_id", caller.AccountID.String()),
		)
	}

	return k, nil
}

// findReportKey returns the report key token names, or ErrSessionInvalid when
// it is unknown or revoked, as an unknown session token is. Its last use moves
// at most once an hour, as a session's does.
func (s *Service) findReportKey(ctx context.Context, token string) (platform.ReportKey, error) {
	row, err := s.queries.FindReportKey(ctx, tokenHash(token))
	if errors.Is(err, pgx.ErrNoRows) {
		return platform.ReportKey{}, ErrSessionInvalid
	}

	if err != nil {
		return platform.ReportKey{}, fmt.Errorf("finding the report key: %w", err)
	}

	if row.LastUsedAt == nil || time.Since(*row.LastUsedAt) > sessionTouchEvery {
		if err := s.queries.TouchReportKey(ctx, row.ID); err != nil {
			return platform.ReportKey{}, fmt.Errorf("recording the report key's use: %w", err)
		}
	}

	return platform.ReportKey{ID: row.ID, Name: row.Name}, nil
}

func reportKeyOf(r db.GetReportKeyRow) ReportKey {
	return ReportKey{
		ID: r.ID, Name: r.Name, Prefix: r.KeyPrefix, CreatedBy: r.CreatedBy, CreatedAt: r.CreatedAt,
		LastUsedAt: r.LastUsedAt, RevokedAt: r.RevokedAt,
	}
}

func reportKeyResource(k ReportKey) audit.Resource {
	return audit.Resource{Type: audit.ResourceReportKey, ID: k.ID.String(), Label: k.Name}
}
