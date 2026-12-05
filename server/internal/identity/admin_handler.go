package identity

import (
	"context"
	"net/http"
	"time"

	"github.com/danielgtaylor/huma/v2"
	"github.com/google/uuid"

	"github.com/kl3inIT/second-bite/server/internal/platform"
)

// recordBody is an account as admins see it.
type recordBody struct {
	ID               uuid.UUID     `json:"id"`
	Email            string        `json:"email"                      doc:"Empty for an account made with a username"`
	Username         string        `json:"username"                   doc:"Empty for an account that signs in by email or Google"`
	Role             platform.Role `json:"role"                       enum:"customer,admin"`
	DisplayName      string        `json:"displayName"                doc:"Empty until Google gives one or the person sets it"`
	CreatedAt        time.Time     `json:"createdAt"`
	LastSignedInAt   *time.Time    `json:"lastSignedInAt,omitempty"   doc:"Absent until it signs in"`
	LastSignInMethod string        `json:"lastSignInMethod,omitempty" doc:"How it last signed in: an emailed code, Google or a password" enum:"code,google,password"`
}

func toRecordBody(r Record) recordBody {
	return recordBody{
		ID: r.ID, Email: r.Email, Username: r.Username, Role: r.Role, DisplayName: r.DisplayName, CreatedAt: r.CreatedAt,
		LastSignedInAt: r.LastSignedInAt, LastSignInMethod: r.LastSignInMethod,
	}
}

type adminsOutput struct {
	Body struct {
		Admins []recordBody `json:"admins" doc:"Every admin, by address"`
	}
}

type roleCountsBody struct {
	Customer int `json:"customer"`
	Admin    int `json:"admin"`
}

type adminAccountsOutput struct {
	Body struct {
		Items    []recordBody   `json:"items"`
		Page     int            `json:"page"`
		PageSize int            `json:"pageSize"`
		Total    int            `json:"total"  doc:"How many accounts match the role and the words"`
		Counts   roleCountsBody `json:"counts" doc:"How many accounts of each role match the words, whatever the role asked"`
	}
}

type recordOutput struct {
	Body recordBody
}

type accountPath struct {
	AccountID uuid.UUID `path:"accountId"`
}

// RegisterAdminOperations adds the module's admin operations to admin, the
// group platform.NewAdminGroup returns; their paths omit its prefix.
func RegisterAdminOperations(admin huma.API, s *Service) {
	huma.Register(admin, huma.Operation{
		OperationID: "listAdmins", Method: http.MethodGet, Path: "/admins",
		Summary: "Every admin, by address",
	}, func(ctx context.Context, _ *struct{}) (*adminsOutput, error) {
		admins, err := s.Admins(ctx)
		if err != nil {
			return nil, err
		}

		out := &adminsOutput{}
		out.Body.Admins = make([]recordBody, 0, len(admins))

		for _, a := range admins {
			out.Body.Admins = append(out.Body.Admins, toRecordBody(a))
		}

		return out, nil
	})

	huma.Register(admin, huma.Operation{
		OperationID: "listAccounts", Method: http.MethodGet, Path: "/accounts",
		Summary: "Accounts by role and words, the newest first",
		Description: "q matches the address or the name, Vietnamese marks ignored. " +
			"Sorted by last sign-in, those never signed in come last. A page past the end is empty.",
	}, func(ctx context.Context, in *struct {
		Role string `query:"role" doc:"Keep this role; every role when absent" enum:"customer,admin"`
		Q    string `query:"q"    doc:"Words of the address or the name" maxLength:"100"`
		Sort string `query:"sort" doc:"name, created or signedIn; a leading - is descending; the newest first when absent" enum:"name,-name,created,-created,signedIn,-signedIn"`
		Page int    `query:"page" default:"1" maximum:"10000" minimum:"1"`
		Size int    `query:"size" default:"25" maximum:"100" minimum:"1"`
	},
	) (*adminAccountsOutput, error) {
		page, err := s.ListAccounts(ctx, AccountFilter{
			Role: platform.Role(in.Role), Query: in.Q, Sort: in.Sort, Page: in.Page, Size: in.Size,
		})
		if err != nil {
			return nil, err
		}

		out := &adminAccountsOutput{}
		out.Body.Items = make([]recordBody, 0, len(page.Accounts))
		out.Body.Page, out.Body.PageSize, out.Body.Total = in.Page, in.Size, page.Total
		out.Body.Counts = roleCountsBody{
			Customer: page.Counts[platform.RoleCustomer], Admin: page.Counts[platform.RoleAdmin],
		}

		for _, r := range page.Accounts {
			out.Body.Items = append(out.Body.Items, toRecordBody(r))
		}

		return out, nil
	})

	huma.Register(admin, huma.Operation{
		OperationID: "getAccountForAdmins", Method: http.MethodGet, Path: "/accounts/{accountId}",
		Summary: "An account, with when and how it last signed in",
	}, func(ctx context.Context, in *accountPath) (*recordOutput, error) {
		r, err := s.AccountForAdmins(ctx, in.AccountID)
		if err != nil {
			return nil, err
		}

		return &recordOutput{Body: toRecordBody(r)}, nil
	})

	huma.Register(admin, huma.Operation{
		OperationID: "grantAdmin", Method: http.MethodPost, Path: "/admins",
		Summary: "Make the account of an address an admin",
		Description: "Creates the account when the address has never signed in; its owner signs in with an emailed code. " +
			"Granting an admin again changes nothing.",
	}, func(ctx context.Context, in *struct {
		Body struct {
			Email string `json:"email" doc:"The address of the account" maxLength:"254" minLength:"3"`
		}
	},
	) (*accountOutput, error) {
		a, err := s.GrantAdmin(ctx, in.Body.Email)
		if err != nil {
			return nil, err
		}

		return &accountOutput{Body: toAccountBody(a)}, nil
	})

	huma.Register(admin, huma.Operation{
		OperationID: "revokeAdmin", Method: http.MethodPost, Path: "/admins/{accountId}/revoke",
		Summary: "Make an admin a customer again; never oneself nor the last admin",
		Description: "The account's next request is a customer's; its sessions stay. " +
			"Revoking a customer changes nothing.",
	}, func(ctx context.Context, in *accountPath) (*accountOutput, error) {
		a, err := s.RevokeAdmin(ctx, in.AccountID)
		if err != nil {
			return nil, err
		}

		return &accountOutput{Body: toAccountBody(a)}, nil
	})
	registerReportKeyOperations(admin, s)
}

// reportKeyBody is a report key as admins see it, without the key (#281).
type reportKeyBody struct {
	ID         uuid.UUID  `json:"id"`
	Name       string     `json:"name"`
	Prefix     string     `json:"prefix"               doc:"The key's first eight characters, to tell it apart"`
	CreatedBy  string     `json:"createdBy"            doc:"The address or username of the admin who made it; empty once that account is deleted"`
	CreatedAt  time.Time  `json:"createdAt"`
	LastUsedAt *time.Time `json:"lastUsedAt,omitempty" doc:"When it was last used, to the hour; absent until it is"`
	RevokedAt  *time.Time `json:"revokedAt,omitempty"  doc:"Absent while it works"`
}

func toReportKeyBody(k ReportKey) reportKeyBody {
	return reportKeyBody{
		ID: k.ID, Name: k.Name, Prefix: k.Prefix, CreatedBy: k.CreatedBy, CreatedAt: k.CreatedAt,
		LastUsedAt: k.LastUsedAt, RevokedAt: k.RevokedAt,
	}
}

type reportKeysOutput struct {
	Body struct {
		Items []reportKeyBody `json:"items" doc:"Every report key, the newest first"`
	}
}

type createdReportKeyOutput struct {
	CacheControl string `header:"Cache-Control"`
	Body         struct {
		Key       string        `json:"key"       doc:"The key, sent as Authorization: Bearer; shown only here, as only its SHA-256 is kept"`
		ReportKey reportKeyBody `json:"reportKey"`
	}
}

type reportKeyOutput struct {
	Body reportKeyBody
}

// registerReportKeyOperations adds the admins' operations on report keys.
func registerReportKeyOperations(admin huma.API, s *Service) {
	huma.Register(admin, huma.Operation{
		OperationID: "listReportKeys", Method: http.MethodGet, Path: "/report-keys",
		Summary: "Every report key, the newest first, without the keys themselves",
	}, func(ctx context.Context, _ *struct{}) (*reportKeysOutput, error) {
		keys, err := s.ReportKeys(ctx)
		if err != nil {
			return nil, err
		}

		out := &reportKeysOutput{}
		out.Body.Items = make([]reportKeyBody, 0, len(keys))

		for _, k := range keys {
			out.Body.Items = append(out.Body.Items, toReportKeyBody(k))
		}

		return out, nil
	})

	huma.Register(admin, huma.Operation{
		OperationID: "createReportKey", Method: http.MethodPost, Path: "/report-keys",
		DefaultStatus: http.StatusCreated,
		Summary:       "Make a report key, shown once",
		Description: "A report key, sent as Authorization: Bearer, reads GET /admin/reports and GET /admin/reports/workbook " +
			"and nothing else; it acts as no person. The key is in this answer only.",
	}, func(ctx context.Context, in *struct {
		Body struct {
			Name string `json:"name" doc:"What the key is for, such as the bot that sends the daily report" maxLength:"100" minLength:"1"`
		}
	},
	) (*createdReportKeyOutput, error) {
		k, key, err := s.CreateReportKey(ctx, in.Body.Name)
		if err != nil {
			return nil, err
		}

		out := &createdReportKeyOutput{CacheControl: "no-store"}
		out.Body.Key, out.Body.ReportKey = key, toReportKeyBody(k)

		return out, nil
	})

	huma.Register(admin, huma.Operation{
		OperationID: "revokeReportKey", Method: http.MethodPost, Path: "/report-keys/{keyId}/revoke",
		Summary:     "Revoke a report key",
		Description: "Its next request is refused with 401. Revoking a revoked key changes nothing.",
	}, func(ctx context.Context, in *struct {
		KeyID uuid.UUID `path:"keyId"`
	},
	) (*reportKeyOutput, error) {
		k, err := s.RevokeReportKey(ctx, in.KeyID)
		if err != nil {
			return nil, err
		}

		return &reportKeyOutput{Body: toReportKeyBody(k)}, nil
	})
}
