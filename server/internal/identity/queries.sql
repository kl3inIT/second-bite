-- name: LockEmail :exec
-- Serializes the requests for one address until the transaction ends.
SELECT pg_advisory_xact_lock(hashtextextended('identity:' || @email::text, 0));

-- name: ChallengeUsage :one
-- What the codes of a purpose sent to an address in the last day have used,
-- for its limits; each purpose has its own (SEC-126).
SELECT
    (count(*) FILTER (WHERE created_at > now() - interval '1 hour'))::integer AS sent_last_hour,
    coalesce(max(created_at), 'epoch')::timestamptz AS newest_sent_at,
    coalesce(min(created_at) FILTER (WHERE created_at > now() - interval '1 hour'), 'epoch')::timestamptz AS oldest_sent_last_hour,
    (coalesce(sum(failed_attempts) FILTER (WHERE created_at > now() - interval '1 hour'), 0))::integer AS wrong_last_hour,
    (coalesce(sum(failed_attempts), 0))::integer AS wrong_last_day,
    coalesce(min(created_at) FILTER (WHERE failed_attempts > 0 AND created_at > now() - interval '1 hour'), 'epoch')::timestamptz AS oldest_wrong_last_hour,
    coalesce(min(created_at) FILTER (WHERE failed_attempts > 0), 'epoch')::timestamptz AS oldest_wrong_last_day,
    now()::timestamptz AS checked_at
FROM identity_sign_in_challenges
WHERE email = @email AND purpose = @purpose AND created_at > now() - interval '1 day';

-- name: DeleteOldChallenges :exec
DELETE FROM identity_sign_in_challenges WHERE created_at < now() - interval '1 day';

-- name: EndLiveChallenges :exec
-- A new code replaces the address's earlier ones of its purpose; their wrong
-- guesses still count. A code of the other purpose stays (SEC-126).
UPDATE identity_sign_in_challenges SET expires_at = now()
WHERE email = @email AND purpose = @purpose AND expires_at > now();

-- name: InsertChallenge :one
INSERT INTO identity_sign_in_challenges (id, email, code_hash, purpose, expires_at)
VALUES (@id, @email, @code_hash, @purpose, now() + make_interval(secs => @lifetime_seconds::integer))
RETURNING expires_at;

-- name: DeleteChallenge :execrows
DELETE FROM identity_sign_in_challenges WHERE id = @id;

-- name: SpendAttempt :one
-- Pays for a guess before the code is compared, so every guess is counted. A
-- code of another purpose is not found, so it can neither sign in nor delete.
UPDATE identity_sign_in_challenges
SET failed_attempts = failed_attempts + 1
WHERE id = @id AND purpose = @purpose AND expires_at > now() AND failed_attempts < @max_attempts::integer
RETURNING email, code_hash;

-- name: ChallengeExhausted :one
SELECT EXISTS (
    SELECT 1 FROM identity_sign_in_challenges
    WHERE id = @id AND purpose = @purpose AND expires_at > now() AND failed_attempts >= @max_attempts::integer
);

-- name: UpsertAccount :one
INSERT INTO identity_accounts (email) VALUES (@email::text)
ON CONFLICT (email) DO UPDATE SET email = EXCLUDED.email
RETURNING id, coalesce(email, '')::text AS email, coalesce(username, '')::text AS username, role, display_name;

-- name: GrantRole :one
INSERT INTO identity_accounts (email, role) VALUES (@email::text, @role)
ON CONFLICT (email) DO UPDATE SET role = EXCLUDED.role
RETURNING id, coalesce(email, '')::text AS email, coalesce(username, '')::text AS username, role, display_name;

-- name: LockAdmins :exec
-- Serializes the changes of who is an admin until the transaction ends, so
-- two revokes cannot both leave the other one the last admin.
SELECT pg_advisory_xact_lock(hashtextextended('identity:admins', 0));

-- name: CountAdmins :one
SELECT count(*) FROM identity_accounts WHERE role = 'admin';

-- name: ListAdmins :many
SELECT id, coalesce(email, '')::text AS email, coalesce(username, '')::text AS username, role, display_name, created_at, last_signed_in_at, last_sign_in_method
FROM identity_accounts WHERE role = 'admin' ORDER BY coalesce(email, username);

-- name: RecordSignIn :exec
UPDATE identity_accounts SET last_signed_in_at = now(), last_sign_in_method = @method::text WHERE id = @id;

-- name: AccountsForAdmins :many
-- One page of the accounts of the role given (any when empty) whose address
-- or name, folded, holds the query's (any when empty), in the order sort
-- names: by default the newest first; otherwise by name (the address when
-- there is none), creation or last sign-in, '-' first for descending, those
-- never signed in last. total counts them all; it is absent when the page is
-- past the end.
SELECT id, coalesce(email, '')::text AS email, coalesce(username, '')::text AS username, role, display_name, created_at, last_signed_in_at, last_sign_in_method,
       count(*) OVER () AS total
FROM identity_accounts
WHERE (@role::text = '' OR role = @role)
  AND (@query::text = '' OR search_text LIKE '%' || identity_fold(@query::text) || '%' ESCAPE '\')
ORDER BY CASE WHEN @sort::text = 'name' THEN identity_fold(coalesce(nullif(display_name, ''), email, username)) END,
         CASE WHEN @sort::text = '-name' THEN identity_fold(coalesce(nullif(display_name, ''), email, username)) END DESC,
         CASE WHEN @sort::text = 'signedIn' THEN last_signed_in_at END NULLS LAST,
         CASE WHEN @sort::text = '-signedIn' THEN last_signed_in_at END DESC NULLS LAST,
         CASE WHEN @sort::text = 'created' THEN created_at END,
         created_at DESC,
         id
LIMIT @max_rows OFFSET @skip_rows;

-- name: CountAccountsForAdmins :one
SELECT count(*) FROM identity_accounts
WHERE (@role::text = '' OR role = @role)
  AND (@query::text = '' OR search_text LIKE '%' || identity_fold(@query::text) || '%' ESCAPE '\');

-- name: CountAccountsByRole :many
-- How many accounts of each role match the words, whatever the role asked,
-- for the counts above the list.
SELECT role, count(*) AS accounts FROM identity_accounts
WHERE (@query::text = '' OR search_text LIKE '%' || identity_fold(@query::text) || '%' ESCAPE '\')
GROUP BY role;

-- name: GetAccountForAdmins :one
SELECT id, coalesce(email, '')::text AS email, coalesce(username, '')::text AS username, role, display_name, created_at, last_signed_in_at, last_sign_in_method
FROM identity_accounts WHERE id = @id;

-- name: SetRole :one
UPDATE identity_accounts SET role = @role WHERE id = @id
RETURNING id, coalesce(email, '')::text AS email, coalesce(username, '')::text AS username, role, display_name;

-- name: GetAccounts :many
SELECT id, coalesce(email, '')::text AS email, coalesce(username, '')::text AS username, role, display_name FROM identity_accounts WHERE id = ANY(@ids::uuid[]);

-- name: GetAccount :one
SELECT id, coalesce(email, '')::text AS email, coalesce(username, '')::text AS username, role, display_name FROM identity_accounts WHERE id = @id;

-- name: InsertSession :one
INSERT INTO identity_sessions (account_id, token_hash, expires_at)
VALUES (@account_id, @token_hash, now() + make_interval(secs => @lifetime_seconds::integer))
RETURNING id, expires_at;

-- name: FindSession :one
SELECT s.id, s.account_id, s.last_seen_at, a.role, coalesce(a.email, a.username, '')::text AS email
FROM identity_sessions s JOIN identity_accounts a ON a.id = s.account_id
WHERE s.token_hash = @token_hash AND s.expires_at > now();

-- name: TouchSession :exec
UPDATE identity_sessions
SET last_seen_at = now(), expires_at = now() + make_interval(secs => @lifetime_seconds::integer)
WHERE id = @id;

-- name: DeleteSession :exec
DELETE FROM identity_sessions WHERE id = @id;

-- name: DeleteExpiredSessions :exec
DELETE FROM identity_sessions WHERE account_id = @account_id AND expires_at <= now();

-- name: LockSubject :exec
-- Serializes the sign-ins of one external identity until the transaction ends.
SELECT pg_advisory_xact_lock(hashtextextended('identity:' || @provider::text || ':' || @subject::text, 0));

-- name: FindExternalLogin :one
SELECT account_id FROM identity_external_logins WHERE provider = @provider AND subject = @subject;

-- name: RefreshExternalLogin :execrows
-- The name and the picture follow the provider's at each sign-in; a name
-- given only once, as Apple's, is kept when none comes (SEC-38).
UPDATE identity_external_logins
SET name = coalesce(nullif(@name::text, ''), name), picture_url = @picture_url, last_used_at = now()
WHERE provider = @provider AND subject = @subject;

-- name: InsertExternalLogin :exec
INSERT INTO identity_external_logins (account_id, provider, subject, linked_email, email_trusted, name, picture_url)
VALUES (@account_id, @provider, @subject, @linked_email, @email_trusted, @name, @picture_url);

-- name: DeleteUntrustedLogins :many
-- An emailed code proved the address: links whose provider does not speak
-- for it may belong to someone else and are removed, as Firebase and
-- Supabase Auth do. Each answers its sealed refresh token, Apple's, for its
-- revocation (SEC-38).
DELETE FROM identity_external_logins WHERE account_id = @account_id AND NOT email_trusted
RETURNING refresh_token_sealed;

-- name: KeepRefreshToken :exec
-- The refresh token Apple answered at this sign-in replaces the one before
-- (SEC-38).
UPDATE identity_external_logins SET refresh_token_sealed = @refresh_token_sealed
WHERE provider = @provider AND subject = @subject;

-- name: RefreshTokensOf :many
-- The sealed refresh tokens of the account's links to Apple, to revoke when it
-- is deleted (SEC-38).
SELECT refresh_token_sealed::bytea FROM identity_external_logins
WHERE account_id = @account_id AND refresh_token_sealed IS NOT NULL;

-- name: HasUntrustedLogin :one
-- Whether the account of the address holds a link its provider does not speak
-- for: someone linked Google to an outside address and no emailed code has
-- proved it since.
SELECT EXISTS (
    SELECT 1 FROM identity_external_logins l
    JOIN identity_accounts a ON a.id = l.account_id
    WHERE a.email = @email::text AND NOT l.email_trusted
);

-- name: DeleteAccountSessions :exec
DELETE FROM identity_sessions WHERE account_id = @account_id;

-- name: FindAccountByEmail :one
SELECT id, coalesce(email, '')::text AS email, coalesce(username, '')::text AS username, role, display_name FROM identity_accounts WHERE email = @email::text;

-- name: InsertAccount :one
INSERT INTO identity_accounts (email) VALUES (@email::text)
RETURNING id, coalesce(email, '')::text AS email, coalesce(username, '')::text AS username, role, display_name;

-- name: FillDisplayName :one
-- Gives the account a name when it has none; one the person chose is kept.
UPDATE identity_accounts
SET display_name = CASE WHEN display_name = '' THEN @display_name ELSE display_name END
WHERE id = @id
RETURNING id, coalesce(email, '')::text AS email, coalesce(username, '')::text AS username, role, display_name;

-- name: SetDisplayName :one
-- The name the person chose (SEC-61).
UPDATE identity_accounts SET display_name = @display_name WHERE id = @id
RETURNING id, coalesce(email, '')::text AS email, coalesce(username, '')::text AS username, role, display_name;

-- name: DeleteChallengesOf :exec
-- Every code sent to the address, once its account is deleted.
DELETE FROM identity_sign_in_challenges WHERE email = @email;

-- name: DeleteAccount :execrows
-- Its sessions and its external logins go with it (ON DELETE CASCADE).
DELETE FROM identity_accounts WHERE id = @id;

-- name: PurgeExpiredSessions :execrows
-- Every account's sessions past their end, which signing in only clears for its own account.
DELETE FROM identity_sessions WHERE expires_at <= now();

-- name: AccountDays :many
-- The accounts created per day in Vietnam, for the admin's report (SEC-192).
SELECT (created_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date AS day, count(*) AS accounts
FROM identity_accounts
WHERE created_at >= @since AND created_at < @until
GROUP BY 1
ORDER BY 1;

-- name: CountAccountsBefore :one
-- The accounts that exist and were created before the instant, for the report's total.
SELECT count(*) FROM identity_accounts WHERE created_at < @until;

-- name: InsertPasswordAccount :one
-- A person registers with a username and no email (SEC-193). A name already
-- taken gives no row; names are matched exactly, so Lan and lan are two names.
INSERT INTO identity_accounts (username, password_hash) VALUES (@username::text, @password_hash::text)
ON CONFLICT (username) DO NOTHING
RETURNING id, coalesce(email, '')::text AS email, coalesce(username, '')::text AS username, role, display_name;

-- name: FindAccountForPassword :one
-- The account of a username and the hash its password is checked against.
SELECT id, coalesce(email, '')::text AS email, coalesce(username, '')::text AS username, role, display_name, coalesce(password_hash, '')::text AS password_hash
FROM identity_accounts WHERE username = @username::text;

-- name: GetPasswordHash :one
-- The hash a signed-in account confirms its deletion against; empty when it has no password.
SELECT coalesce(password_hash, '')::text AS password_hash FROM identity_accounts WHERE id = @id;

-- name: UpdatePasswordHash :exec
-- A signed-in account replaces the hash of its password (SEC-208).
UPDATE identity_accounts SET password_hash = @password_hash::text WHERE id = @id;

-- name: DeleteOtherSessions :exec
-- The sessions of an account but the one making the request, ended when its password changes (SEC-208).
DELETE FROM identity_sessions WHERE account_id = @account_id AND id <> @id;

-- name: InsertReportKey :one
INSERT INTO identity_report_keys (name, key_hash, key_prefix, created_by)
VALUES (@name, @key_hash, @key_prefix, @created_by)
RETURNING id, created_at;

-- name: FindReportKey :one
-- A key that is not revoked, by the hash of what the request sent.
SELECT id, name, last_used_at FROM identity_report_keys
WHERE key_hash = @key_hash AND revoked_at IS NULL;

-- name: TouchReportKey :exec
UPDATE identity_report_keys SET last_used_at = now() WHERE id = @id;

-- name: ListReportKeys :many
-- Every key, the newest first, with the address or the username of the admin who made it.
SELECT k.id, k.name, k.key_prefix, coalesce(a.email, a.username, '')::text AS created_by, k.created_at, k.last_used_at, k.revoked_at
FROM identity_report_keys k LEFT JOIN identity_accounts a ON a.id = k.created_by
ORDER BY k.created_at DESC, k.id DESC;

-- name: RevokeReportKey :one
-- Revokes the key unless it is already; no row when it is unknown or was revoked before.
UPDATE identity_report_keys SET revoked_at = now() WHERE id = @id AND revoked_at IS NULL
RETURNING id;

-- name: GetReportKey :one
SELECT k.id, k.name, k.key_prefix, coalesce(a.email, a.username, '')::text AS created_by, k.created_at, k.last_used_at, k.revoked_at
FROM identity_report_keys k LEFT JOIN identity_accounts a ON a.id = k.created_by
WHERE k.id = @id;
