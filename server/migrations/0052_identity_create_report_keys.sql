-- Report keys (#281): a secret a script with no person behind it sends as Bearer to read the report and its
-- workbook, and nothing else. Only its SHA-256 is kept, with its first eight characters to tell it apart in a
-- list; the key itself is shown once, when it is made. A key is revoked, never deleted, so the list and the audit
-- trail keep naming it. Its maker is forgotten with their account.
-- +goose Up
CREATE TABLE identity_report_keys (
    id           uuid        PRIMARY KEY DEFAULT uuidv7(),
    name         text        NOT NULL CHECK (char_length(name) BETWEEN 1 AND 100),
    key_hash     bytea       NOT NULL UNIQUE CHECK (octet_length(key_hash) = 32),
    key_prefix   text        NOT NULL CHECK (key_prefix ~ '^sbr_[A-Za-z0-9_-]{4}$'),
    created_by   uuid        REFERENCES identity_accounts (id) ON DELETE SET NULL,
    created_at   timestamptz NOT NULL DEFAULT now(),
    last_used_at timestamptz,
    revoked_at   timestamptz
);

CREATE INDEX identity_report_keys_created_by ON identity_report_keys (created_by);

-- +goose Down
DROP TABLE identity_report_keys;
