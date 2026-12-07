# identity

Owns accounts and their role, emailed sign-in codes, Google sign-in, Sign in with Apple, sign-in with a username and a password, and sessions (tables `identity_*`). Decided in the [SEC-10 design](../increments/completed/sec-10-backend-foundation/design.md#identity), the [SEC-29 design](../increments/completed/sec-29-web-sign-in/design.md), the [SEC-193 design](../increments/completed/sec-193-username-sign-in/design.md) and the [SEC-38 design](../increments/active/sec-38-sign-in-with-apple/design.md). Checks: [docs/tests/identity.md](../tests/identity.md).

## Operations

| Operation | Who | Answer |
| --- | --- | --- |
| `POST /auth/sign-in-codes` `{email}` | Anyone | `202 {challengeId, expiresAt}`, whether or not the address has an account |
| `POST /auth/sessions` `{challengeId, code, session}` | Anyone holding a challenge | `201 {token, expiresAt, account}`; the token is shown only here. With `"session": "cookie"` (the web) the token is in the session cookie instead of the body |
| `POST /auth/google` `{idToken, nonce, session}` | Anyone | `201 {token, expiresAt, account}`, the session handed over as for the code |
| `POST /auth/apple` `{idToken, nonce, authorizationCode, givenName, familyName, session}` | Anyone | `201 {token, expiresAt, account}`, the session handed over as for the code (SEC-38) |
| `POST /auth/accounts` `{username, password, session}` | Anyone | `201 {token, expiresAt, account}`: an account with that username and no email is made and signed in, the session handed over as for the code (SEC-193) |
| `POST /auth/password-sessions` `{username, password, session}` | Anyone | `201 {token, expiresAt, account}`, the same; an unknown username and a wrong password answer alike (SEC-193) |
| `GET /auth/methods` | Anyone | `200 {google: {clientId}, apple: {}}`, each when it is configured, `200 {}` when neither is |
| `DELETE /auth/sessions/current` | A signed-in caller | `204`; the session ends and its cookie is cleared |
| `GET /accounts/me` | A signed-in caller | `200 {id, email, username, role, displayName}`; `email` is empty for an account made with a username, `username` for one that signs in by email or Google |
| `PUT /accounts/me` `{displayName}` | A signed-in caller | `200` the account, its name trimmed (SEC-61) |
| `POST /accounts/me/deletion-codes` | A signed-in caller | `202 {challengeId, expiresAt}`; a code that only confirms the deletion is emailed to the account's address (SEC-37) |
| `PUT /accounts/me/password` `{currentPassword, newPassword}` | A signed-in caller whose account has a password | `204`; the hash is replaced and the account's other sessions end, this one stays; the new password follows the rules of a registration and is judged before a try is spent, a wrong current one counts with the username's tries to sign in (SEC-208) |
| `POST /accounts/me/password-deletion` `{password}` | A signed-in caller whose account has a password | `204`; the account is deleted as with the code and the session cookie cleared (SEC-193) |
| `POST /accounts/me/deletion` `{challengeId, code}` | A signed-in caller holding a deletion code of their own address | `204`; the account is deleted and the session cookie cleared |
| `GET /admin/admins` | Admins | `200 {admins}`, by address, each with its creation and last sign-in (SEC-75) |
| `GET /admin/accounts?role=&q=&sort=&page=&size=` | Admins | `200 {items, page, pageSize, total, counts}`: accounts of the role given (every one when none) whose address or name holds `q`, marks ignored; the newest first, or sorted by `name` (the address when there is none), `created` or `signedIn` (`-` descending), those never signed in last either way; `counts` gives each role matching `q`, for the tabs; `size` 1 to 100, 25 by default; a page past the end is empty (SEC-75) |
| `GET /admin/accounts/{accountId}` | Admins | `200` the account with its creation and when and how it last signed in |
| `POST /admin/admins` `{email}` | Admins | `200` the account, an admin; created when the address has never signed in; again, the same, recording nothing |
| `POST /admin/admins/{accountId}/revoke` | Admins, never for themselves | `200` the account, a customer; a customer again, the same; refused for the last admin |
| `GET /admin/report-keys` | Admins | `200 {items}`: every report key, the newest first, with its name, first eight characters, maker, creation, last use and revocation; never the key (#281) |
| `POST /admin/report-keys` `{name}` | Admins | `201 {key, reportKey}`, `Cache-Control: no-store`; the key is in this answer only |
| `POST /admin/report-keys/{keyId}/revoke` | Admins | `200` the key, revoked; its next request answers 401; a revoked key again, the same, recording nothing |

Published to other modules: `Account.Label` (the address, or the username when there is none), `Authenticate` (the middleware that sets the caller), `EnsureAccount` (an account for an address, created if absent), `Accounts` (accounts by identifier), `GrantAdmin`, `RevokeAdmin` and their command-line forms, `AccountDays` (the accounts created per day and those there are, for the admin's report, SEC-192), and the event `AccountDeletedEvent` (`identity.account_deleted`, the account's identifier only), which `seller`, `file` and `order` follow.

Administrative commands: `secondbite admin grant EMAIL` makes an account an admin, creating it if needed; `secondbite admin revoke EMAIL` makes it a customer again, never the last admin.

**Admins** (SEC-75). Changes of who is an admin are serialized by an advisory lock (`identity:admins`); a revoke counts the admins under it, so two admins revoking each other at once leave one. An admin cannot revoke themselves. Sessions are not ended: the role is read with the session on every request, so a revoked admin's next request is a customer's. Each grant and revoke is recorded in the audit trail with its source, `admin` or `command_line`; granting an admin or revoking a customer records nothing. Granting an address an unvouched Google link holds waits for its owner's code, as any gift by address does.

**Report keys** (#281). An admin makes a report key by name in the settings, for a script with no person behind it, such as the bot that sends the daily report at 08:00. The key is `sbr_` and 32 random bytes in unpadded base64url, shown once in the answer that makes it; only its SHA-256 and its first eight characters are stored, as Plausible keeps a key's hash and prefix and Gitea a token's hash and last eight. It is sent as `Authorization: Bearer`, never as the cookie, and reads only the reports, the workbook and the shift report ([platform](platform.md#the-caller)). Its last use moves at most once an hour, as a session's does. Making and revoking a key are recorded in the audit trail; a revoked key is refused at its next request. A key has one fixed scope, no expiry, and no store owns one.

## Rules

- A username and a password (SEC-193): a username is 3 to 30 characters, letters without marks (capitals count), digits, `.`, `_` and `-`, the first and the last a letter or a digit, kept as it was typed and matched exactly, so `Lan` and `lan` are two accounts and a sign-in must give the name as it was made (migration 0046). A password is 8 to 128 characters, valid UTF-8, not the username; it is kept only as an argon2id PHC string (19 MiB, 2 passes, 1 lane, a random 16-byte salt) that carries its parameters, so a later change still verifies the old hashes. At most four argon2 computations run at once.
- An account has an address, or a username with its password hash, or both; the database checks it. An account made with a username has no address: nothing is emailed to it (a store's status email is not sent to its owner), it cannot be made an admin or given a seller membership, which are given by address, and the admins' list shows its username and finds it by words.
- Guessing a password is bounded twice, in this instance's memory like SEC-160's limit: one client address makes at most 30 registrations and password sign-ins in ten minutes; one username gets five tries in fifteen minutes, counted before the password is compared, given back when it was right, and counted for a username that does not exist too. The sixth try is refused with `IDENTITY_SIGN_IN_LIMIT_EXCEEDED` and `Retry-After` without comparing the password, a right one included. A sign-in for a username that does not exist is compared with a hash that matches nothing, so it takes as long and answers as a wrong password does.
- An account made with a username is deleted with its password instead of an emailed code; a wrong password there counts with the same tries as signing in, and an account without a password, or a deletion code asked for by an account without an address, is refused.
- An address is one plain address, kept in lower case; every table keys on that form. An account is created at its first sign-in, or when `EnsureAccount` is called for it (a seller adding staff).
- A code is six random digits, emailed before the request is answered, and lives 15 minutes. Only HMAC-SHA-256 of the challenge and the code under `SECONDBITE_SIGN_IN_CODE_KEY` is stored. A code that could not be sent is deleted, so it neither works nor counts toward the limits.
- One live code per address and purpose: asking for a new one ends the earlier ones of its purpose (SEC-126).
- Each guess is counted before it is compared; after five wrong guesses the code no longer works, even when right. A right code works once.
- Limits per address and purpose, checked under a lock so that requests arriving together cannot pass them: one code a minute, ten an hour (three for deletion codes), fifteen wrong guesses an hour and thirty a day. Each purpose counts only its own codes, so asking for deletion codes never holds back signing in (SEC-126).
- In front of them, one client address asks for at most 30 codes in ten minutes, of any purpose and any email address, so a script cannot spend the email provider's quota; past it, `PLATFORM_TOO_MANY_REQUESTS` (429) with `Retry-After` (SEC-160). The bound is generous for the people behind one mall's Wi-Fi.
- A session token is random (130 bits) and only its SHA-256 is stored. It is sent as `Authorization: Bearer` (the mobile application) or in the cookie `secondbite_session` (the web; `HttpOnly`, `Secure`, `SameSite=Lax`, `Path=/`, kept by the browser up to 400 days while the session's own end stays the server's). The header wins when both are sent. A cookie of an ended session is ignored, so the request goes on anonymously. A session lasts 30 days from its last use; the end moves at most once an hour. An account's expired sessions are deleted when it opens a new one.
- A header with an unknown, ended or malformed token is refused at once; it does not fall back to an anonymous request.
- Google's ID token is verified with go-oidc against Google's published keys (fetched within 5 seconds, then kept): the signature, an issuer of `https://accounts.google.com` or `accounts.google.com`, an audience among `SECONDBITE_GOOGLE_CLIENT_IDS` (comma-separated, the web's first) and the expiry. When a nonce is in the token or posted, the token's must be the hex SHA-256 of the one posted. Without client IDs Google is off.
- A Google identity is found by Google's subject, never by address. A first sign-in needs `email_verified`; it creates the account when no account has the address, links the account that has it when Google speaks for the address (`gmail.com`, or `hd` set), and otherwise is refused so that the person signs in with the code. The account's address never follows Google's. Each link records whether Google speaks for its address; a sign-in with the emailed code removes the account's links that it does not, and when it removes any, ends the account's earlier sessions (a Google sign-in racing it either finishes first, and its session is ended, or finds its link gone and is treated as unlinked), so that a Google account linked to an outside address before its owner arrived loses its way in (account pre-hijacking). Giving something by address waits for that proof: while the address's account holds such a link, `EnsureAccount` (a seller adding staff) and `GrantRole` are refused with `IDENTITY_ADDRESS_UNPROVEN`, under the address lock a Google sign-in takes, so that a role or a membership reaches the address's owner and not whoever linked Google to it first; once the owner has signed in with the code, they succeed. They end no one's sessions (SEC-39). The sign-ins of one identity run under a lock, so two first sign-ins make one link.
- **Sign in with Apple (SEC-38), configuration.** Apple is off until all of these are set; a partial set stops the server at start:
  - `SECONDBITE_APPLE_CLIENT_IDS`, the bundle IDs;
  - `SECONDBITE_APPLE_TEAM_ID` and `SECONDBITE_APPLE_KEY_ID`;
  - the secret `SECONDBITE_APPLE_PRIVATE_KEY`, the `.p8` key in PEM;
  - the secret `SECONDBITE_APPLE_TOKEN_KEY`, 32 bytes in base64.
- **Sign in with Apple, the token.** Apple's identity token is verified as Google's is, against Apple's keys (`https://appleid.apple.com/auth/keys`): the issuer `https://appleid.apple.com`, an audience among the bundle IDs, and the expiry. The nonce is required: the token's must be the hex SHA-256 of the one posted. `email_verified` is read whether Apple sends a boolean or a string.
- **Sign in with Apple, the account.** The identity is linked by the same rules as a Google one. Apple speaks for the addresses it issues: `privaterelay.appleid.com`, `icloud.com`, `me.com` and `mac.com`. The name posted on a first sign-in, family name first, fills an empty display name. When a later sign-in sends no name, the link keeps the one it has.
- **Apple's refresh token.** Each Apple sign-in first exchanges the authorization code at Apple's `/auth/token` for a refresh token, with a client secret the server signs (ES256, valid five minutes).
  - The token is kept on the link, sealed with AES-256-GCM under the token key; the newest replaces the one before.
  - If Apple cannot be reached, the sign-in is refused.
  - If the sign-in is refused after the exchange, the access just given is revoked at once.
- **Revoking Apple's access.** A link to Apple goes when the account is deleted, or when an emailed code removes it as untrusted.
  - The transaction that removes the link publishes its sealed token as `identity.apple_tokens_revoked`.
  - The module's listener sends the token to Apple's `/auth/revoke`, and River retries a failure.
  - A token that cannot be unsealed, or one left after Apple was switched off, is dropped with a warning.
- An account's display name is empty until a Google sign-in fills it with Google's name, or its owner sets one; a name it already has is kept, so Google never replaces the one the person chose. The owner sets it from account settings: trimmed, 1 to 50 characters, no control character (SEC-61). The identity's name and picture follow Google's at each sign-in.
- The last sign-in (SEC-75): opening a session records on the account when, and whether by the emailed code, by Google or by a password. Accounts were given the newest session they still had when this began; one whose sessions had all ended shows none. Admins find accounts by words without marks: a generated column folds the address and the name with `identity_fold` (NFC, lower case, Vietnamese marks removed, đ as d), and the query is folded by the same function.
- A code carries its purpose: a sign-in code only signs in, a deletion code only deletes (SEC-37). Each purpose has its own limits and its own live code (SEC-126).
- Deleting an account (SEC-37): the signed-in person asks for a deletion code, emailed to the account's address, and sends it back. The records of emails sent to the address are forgotten first (`notification`), since afterwards no one knows the address; then, in one transaction, the address's codes and the account are deleted, its sessions and external logins with it, `audit` forgets the address in the admins' trail (SEC-75), and `AccountDeletedEvent` is written to the outbox, delivered at once and again two minutes later. The second delivery forgets what a request authenticated before the deletion wrote after the first one, such as a store it opened or a photo it uploaded; the listeners are idempotent, so it changes nothing else (SEC-126). Signing in again with the address makes a new account. An admin may delete their own account like anyone.

## Data

| Table | Holds | Lifecycle |
| --- | --- | --- |
| `identity_accounts` | Address (unique, lower case, absent for an account made with a username), username (unique, absent for the others), password hash, role (`customer`, `admin`), display name, when and how it last signed in, its words folded for admins' search | Kept until its owner deletes it |
| `identity_external_logins` | Provider (`google`, `apple`), subject (unique with the provider), account, the address when linked and whether the provider speaks for it, name and picture as last sent, Apple's refresh token sealed (`apple` only), when linked and last used | Deleted with the account, or by a sign-in with the emailed code when Google does not speak for its address |
| `identity_sign_in_challenges` | Address, code hash, purpose (`sign_in` or `delete_account`), wrong guesses, expiry | Deleted when used, ended by a newer code, a day after it was sent, or with the address's account |
| `identity_report_keys` | Name, the key's SHA-256 (unique), its first eight characters, the admin who made it, creation, last use, revocation (#281) | Kept: a key is revoked, never deleted; its maker is set to none when their account is deleted |
| `identity_sessions` | Account, token hash, last use, expiry | Deleted on sign-out; expired ones when the account opens a new session, and every account's each day by the schedule `identity.purge_sessions` (SEC-167) |

## Failures

| Code | Status | When |
| --- | --- | --- |
| `IDENTITY_EMAIL_INVALID` | 400 | Not one plain address |
| `IDENTITY_CODE_INCORRECT` | 400 | Wrong code; the guess is spent |
| `IDENTITY_SESSION_INVALID` | 401 | Unknown, ended or malformed token; with `WWW-Authenticate: Bearer` |
| `IDENTITY_GOOGLE_TOKEN_INVALID` | 401 | Google's token fails its signature, issuer, audience, expiry or nonce, or Google's keys cannot be fetched |
| `IDENTITY_EMAIL_NOT_VERIFIED` | 403 | A first Google or Apple sign-in whose address the provider has not verified, or that has none |
| `IDENTITY_GOOGLE_LINK_REQUIRED` | 409 | The address has an account and Google does not speak for it |
| `IDENTITY_APPLE_TOKEN_INVALID` | 401 | Apple's token fails its signature, issuer, audience, expiry or nonce check, has no nonce, or Apple's keys cannot be fetched |
| `IDENTITY_APPLE_LINK_REQUIRED` | 409 | The address has an account and Apple did not issue it |
| `IDENTITY_USERNAME_INVALID` | 400 | A username that is not 3 to 30 allowed characters (SEC-193) |
| `IDENTITY_PASSWORD_INVALID` | 400 | A password shorter than 8 or longer than 128 characters, or the username |
| `IDENTITY_USERNAME_TAKEN` | 409 | The username is another account's, exactly as typed |
| `IDENTITY_CREDENTIALS_INCORRECT` | 400 | An unknown username or a wrong password, alike; 400 like a wrong code so that a client does not read it as an ended session |
| `IDENTITY_SIGN_IN_LIMIT_EXCEEDED` | 429 | The username has used its five tries in the window; `Retry-After` gives the wait |
| `IDENTITY_PASSWORD_INCORRECT` | 400 | A wrong password confirming a deletion, or the wrong current password of a change (SEC-208) |
| `IDENTITY_NO_EMAIL` | 409 | A deletion code asked for, or used, by an account that has no address |
| `IDENTITY_NO_PASSWORD` | 409 | A deletion by password, or a change of the password, asked for by an account that has none |
| `IDENTITY_ADDRESS_UNPROVEN` | 409 | A role or a seller membership is given by address while the address's account holds a Google link Google does not speak for; the owner signs in once with the emailed code, then it succeeds (SEC-39) |
| `IDENTITY_DISPLAY_NAME_INVALID` | 400 | A display name empty once trimmed, longer than 50 characters, or holding a control character |
| `IDENTITY_ACCOUNT_NOT_FOUND` | 404 | The account does not exist |
| `IDENTITY_ADMIN_SELF` | 409 | An admin revokes their own account |
| `IDENTITY_LAST_ADMIN` | 409 | The revoke would leave no admin |
| `IDENTITY_REPORT_KEY_NAME_INVALID` | 400 | A report key's name empty once trimmed or longer than 100 characters |
| `IDENTITY_REPORT_KEY_NOT_FOUND` | 404 | The report key does not exist |
| `IDENTITY_CHALLENGE_GONE` | 410 | The code expired, was used or was ended by a newer one; also a code of the other purpose, or a deletion code of another address, so a challenge tells nothing of who asked for it |
| `IDENTITY_CODE_ATTEMPTS_EXHAUSTED` | 410 | Five wrong guesses on this code |
| `IDENTITY_CODE_LIMIT_EXCEEDED` | 429 | A limit per address; `Retry-After` gives the wait |
| `IDENTITY_SESSION_UNAVAILABLE` | 503 | The session could not be checked; `Retry-After` 5 seconds |
| `IDENTITY_GOOGLE_NOT_CONFIGURED` | 503 | No Google client ID is configured |
| `IDENTITY_APPLE_NOT_CONFIGURED` | 503 | Sign in with Apple is not configured |
| `IDENTITY_APPLE_UNAVAILABLE` | 503 | Apple did not exchange the authorization code |

A code that could not be emailed answers `notification`'s 503 ([notification](notification.md#failures)).

## Not yet

- Linking Google from a signed-in session; when someone needs it.
- Apple's server-to-server notifications (`consent-revoked`, `account-deleted`, `email-disabled`), and Sign in with Apple on the web and Android (SEC-38).
- Recovering a forgotten password, and adding an address to an account made with a username: both need an address, which the register form does not ask for (SEC-193).
- The wrong-try counts live in one instance's memory, so several instances each count their own.
