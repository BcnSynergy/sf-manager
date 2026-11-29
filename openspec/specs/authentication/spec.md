# Authentication

Source: `sdd/auth-minimal-skeleton` (merged into main specs at archive, 2026-08-22)

## Purpose

Answers one question end-to-end: is the request authenticated, yes/no.
Covers seeded-admin credential verification, access-token and rotating
refresh-token issuance via httpOnly cookies, session refresh, logout, and
a guard with a public opt-out. Excludes registration, roles/RBAC and demo
mode (proposal Out of Scope). (Refresh tokens added by TD-5, ADR-011 Decision 4; password reset by email
added by password-reset, ADR-018.)

## Requirements

### Requirement: Successful Login

The system MUST verify credentials against the seeded admin user and,
when valid, MUST issue one JWT access token in an httpOnly cookie and MUST
start a refresh session ("Session Refresh") whose refresh token is set in
a second httpOnly cookie.

#### Scenario: Valid credentials

- GIVEN the seeded admin user exists
- WHEN the client POSTs valid credentials to the login endpoint
- THEN status MUST be 2xx and an httpOnly access-token cookie MUST be set
- AND an httpOnly refresh-token cookie MUST be set, scoped to the auth routes and expiring with the refresh token
- AND the body MUST contain only public identity fields (e.g. id, email) — never the hash or raw token

### Requirement: Failed Login — Generic Error

The system MUST reject invalid credentials with an identical, generic
401 regardless of whether the email exists or the password is wrong.

#### Scenario: Wrong password or non-existent user

- GIVEN either a wrong password for an existing email, or an email with no matching user
- WHEN the client submits login credentials
- THEN the response MUST be 401 with the same generic error in both cases
- AND the response time MUST NOT be distinguishable between the two cases (no timing side-channel that reveals whether the email exists)

### Requirement: Protected Endpoint Access Control

The system MUST allow access to non-public endpoints only with a
valid, unexpired, non-revoked access-token cookie whose user currently
exists and is not soft-deleted, and MUST deny access otherwise.
(Previously: validity of the token alone sufficed.)

#### Scenario: Valid session

- GIVEN a valid access-token cookie from a successful login, for an existing user
- WHEN the client calls a protected endpoint
- THEN the response MUST be 2xx

#### Scenario: Missing or invalid session

- GIVEN no cookie, an expired token, or a tampered token
- WHEN the client calls a protected endpoint
- THEN the response MUST be 401

#### Scenario: Valid token, user missing or soft-deleted

- GIVEN a valid token whose user no longer exists or is soft-deleted
- WHEN the client calls a protected endpoint
- THEN the response MUST be 401

### Requirement: Session Introspection (GET /auth/me)

The system MUST expose a `GET /auth/me` endpoint the web app can use to
detect session state. Like the login response, the body MUST NOT
contain the password hash or the raw token value — only public
identity fields, including `role`. The returned `role` and `email` MUST
be the user's current stored values, not the token claims.
(Previously: `role` and `email` were taken from the token claims.)

#### Scenario: Valid session

- GIVEN a valid access-token cookie from a successful login
- WHEN the client calls `GET /auth/me`
- THEN the response MUST be 2xx with a body containing `{ id, email, role }`

#### Scenario: No or invalid session

- GIVEN no cookie, an expired token, or a tampered token
- WHEN the client calls `GET /auth/me`
- THEN the response MUST be 401

#### Scenario: Access token carries role

- GIVEN a user with a given role successfully logs in
- WHEN the resulting access token is decoded
- THEN it MUST contain that user's `role` alongside the existing claims

#### Scenario: Role changed after login

- GIVEN a user's stored role changed after the token was issued
- WHEN the client calls `GET /auth/me`
- THEN the body MUST show the new role

#### Scenario: Soft-deleted user

- GIVEN a valid token whose user was soft-deleted
- WHEN the client calls `GET /auth/me`
- THEN the response MUST be 401

### Requirement: Live User Check on Authenticated Requests

For every non-public request carrying a valid, non-revoked token, the
system MUST verify that the token's user currently exists and is not
soft-deleted. If not, it MUST respond 401, indistinguishable from an
invalid-token 401. If the user cannot be loaded (e.g. a storage
failure), it MUST respond 401 (fail-closed). A revoked token MUST be
rejected with 401 without depending on the user lookup. The acting
user's `role` and `email` MUST be the current stored values, not the
token claims. Public endpoints MUST NOT be affected.

#### Scenario: Soft-deleted user's existing token

- GIVEN a valid, unexpired token whose user was soft-deleted after login
- WHEN the client calls a protected endpoint
- THEN the response MUST be 401, identical to an invalid-token response

#### Scenario: Demoted user acts with current role

- GIVEN a user whose stored role was lowered after the token was issued
- WHEN the client calls a route requiring a permission the new role lacks
- THEN the response MUST be 403

#### Scenario: User lookup fails

- GIVEN a valid token and a user lookup that errors
- WHEN the client calls a protected endpoint
- THEN the response MUST be 401

#### Scenario: Revoked token needs no lookup

- GIVEN a token that was revoked by logout
- WHEN the client calls a protected endpoint
- THEN the response MUST be 401 and no user lookup MUST occur

#### Scenario: Public endpoints unaffected

- GIVEN no cookie
- WHEN the client calls `/health` or the login endpoint
- THEN no user lookup MUST occur and the call MUST NOT be blocked

### Requirement: Logout

The system MUST provide a logout action that ends the session and clears
both the access-token and the refresh-token cookie. A valid access token (correctly signed, unexpired and not already revoked)
MUST be revoked; a presented refresh token MUST have its whole refresh
session revoked. Either one MUST be enough, so that logout works when
only the refresh cookie is left after the access token expired; with
neither a valid access token nor a refresh cookie the response MUST be 401. (Refresh session added by TD-5.) If revoking the session fails on the server, the response MUST still clear both cookies, and MUST report the failure (5xx) rather than success. (EN-176.) A request whose `Origin` header is present and is not
`CORS_ORIGIN` MUST be refused with 403.

Every access token MUST name the refresh session it was issued for. A
valid access token presented to logout MUST also revoke that refresh
session, and once a refresh session is revoked (by logout, reuse
detection or a deleted user), or once it no longer exists because it was
deleted after its absolute expiry, every access token issued for it MUST be
rejected with 401, including one issued by a refresh that ran just
before the logout and whose own token the logout never saw. Other
sessions of the same user MUST NOT be affected. An access token issued
before this rule, which names no session, MUST keep being checked only by
its own revocation until it expires. (EN-174.)

#### Scenario: Logout clears cookie

- GIVEN an authenticated session
- WHEN the client calls the logout endpoint
- THEN both cookies MUST be cleared/expired
- AND reusing the old access-token cookie value on a protected endpoint MUST return 401
- AND presenting the old refresh token to the refresh endpoint MUST return 401

#### Scenario: Logout with only the refresh cookie

- GIVEN a session whose access-token cookie has expired and whose refresh cookie remains
- WHEN the client calls the logout endpoint
- THEN the response MUST be 2xx, both cookies MUST be cleared, and the refresh session MUST be revoked

#### Scenario: Logout invalidates an access token from a concurrent refresh

- GIVEN a session whose refresh token was just exchanged, issuing a second access token
- WHEN the client logs out with the first access token only
- THEN a protected endpoint called with the second access token MUST return 401

#### Scenario: Logout with only the access cookie ends the refresh session

- GIVEN a session whose refresh cookie is not sent with the logout
- WHEN the client logs out with a valid access token only
- THEN presenting that session's refresh token to the refresh endpoint MUST return 401

#### Scenario: Logout leaves the user's other sessions alive

- GIVEN the same user is signed in twice, in two separate sessions
- WHEN one session logs out
- THEN the other session's access token MUST still be accepted

#### Scenario: Logout clears the cookies even when revocation fails

- GIVEN an authenticated session and a storage error while revoking it
- WHEN the client calls the logout endpoint
- THEN the response MUST be a 5xx
- AND both cookies MUST be cleared

#### Scenario: Logout without a session

- GIVEN no valid access token and no refresh cookie
- WHEN the client calls the logout endpoint
- THEN the response MUST be 401

### Requirement: Session Refresh

The system MUST let a client exchange its refresh token, sent in the
refresh-token cookie to `POST /auth/refresh`, for a new access token and a
new refresh token, set in the same two cookies, answering 2xx with the
same public identity fields as login. (ADR-011 Decision 4, TD-5.)

- **Opaque and hashed.** A refresh token MUST be an opaque random value,
  not a JWT, and only a one-way hash of it MAY be stored.
- **Rotation.** Every successful refresh MUST consume the presented token
  and issue its successor in the same refresh session; a login starts a
  new session.
- **Reuse detection.** A consumed token presented again after the grace
  window MUST be rejected with 401 and MUST revoke the whole refresh
  session, so neither the client nor a thief can refresh it again, and
  its access tokens stop being accepted (see "Logout"). Inside
  the grace window a consumed token MUST be honoured once (two tabs
  refreshing at the same time); further attempts inside the window MUST be
  rejected with 401 without revoking and without clearing the cookie (the
  browser may already hold the successor). With a zero grace window there
  is no such exchange.
- **Lifetime.** A refresh session MUST expire when it has not been
  refreshed for the idle timeout and, whatever the activity, when the
  absolute maximum after its login has passed. The defaults MUST be 8 hours
  idle and 7 days absolute (`REFRESH_TOKEN_IDLE_TTL`,
  `REFRESH_TOKEN_ABSOLUTE_TTL`) and a 10-second grace window
  (`REFRESH_TOKEN_REUSE_GRACE`), in the format of `JWT_EXPIRES_IN`. The two
  lifetimes MUST be greater than zero; an invalid value MUST make startup
  fail. The refresh cookie MUST expire with its token.
- **Live user.** The user MUST be read on every refresh: a deleted or
  soft-deleted user MUST be rejected with 401 and the refresh session
  revoked, and the new access token MUST carry the stored role.
- **Rejections.** A missing, unknown, expired, revoked or reused refresh
  token MUST be answered with the same bare 401; when a refresh cookie was
  presented and rejected for any reason other than a concurrent refresh
  (below), the response MUST clear it.
- **Same origin.** A request whose `Origin` header is present and is not
  `CORS_ORIGIN` MUST be refused with 403 without consuming the token.
- **Rate limit.** Refreshes MUST be limited per client key, separately
  from login attempts, with 429 and `Retry-After` past the limit. The
  defaults MUST be 60 refreshes per 60 seconds
  (`REFRESH_RATE_LIMIT_MAX_ATTEMPTS`, `REFRESH_RATE_LIMIT_WINDOW_SECONDS`,
  positive integers; an invalid value MUST make startup fail). Its counters
  MUST be stored only under a keyed hash, as the login counters are (see
  "Login Attempt Rate Limiting").
- **Cookie scope.** The refresh cookie MUST be httpOnly, Secure and
  SameSite like the access-token cookie, and scoped to the auth routes by
  its path (`REFRESH_TOKEN_COOKIE_PATH`, default `/auth`), so it is not
  sent with other API calls.

#### Scenario: Refresh issues a new pair

- GIVEN a client logged in and holding its refresh cookie
- WHEN it POSTs to the refresh endpoint
- THEN the response MUST be 2xx with the public identity fields
- AND new access-token and refresh-token cookies MUST be set, the refresh token MUST differ from the presented one, and the new access token MUST authenticate a protected request

#### Scenario: Reused refresh token revokes the session

- GIVEN a refresh token that was already exchanged, presented after the grace window
- WHEN the client POSTs it to the refresh endpoint
- THEN the response MUST be 401
- AND the successor issued by the earlier exchange MUST be rejected with 401 too

#### Scenario: Concurrent refresh within the grace window

- GIVEN a refresh token exchanged a moment ago, within the grace window
- WHEN a second request presents it
- THEN that request MUST succeed once without revoking the session
- AND a third request presenting it within the window MUST be rejected with 401 without revoking the session

#### Scenario: Idle and absolute expiry

- GIVEN a refresh session not refreshed for 8 hours, or one whose login was 7 days ago
- WHEN its refresh token is presented
- THEN the response MUST be 401

#### Scenario: Deleted user cannot refresh

- GIVEN a user deleted after logging in
- WHEN their refresh token is presented
- THEN the response MUST be 401

#### Scenario: Role change applies on refresh

- GIVEN a user whose role changed after logging in
- WHEN their refresh token is presented
- THEN the response MUST carry the new role

#### Scenario: Request from another origin

- GIVEN a valid refresh token
- WHEN it is presented with an `Origin` header other than `CORS_ORIGIN`
- THEN the response MUST be 403 and the token MUST remain usable from the web app's origin

#### Scenario: Missing or unknown refresh token

- GIVEN no refresh cookie, or one the system never issued
- WHEN the client POSTs to the refresh endpoint
- THEN the response MUST be 401, and an unknown cookie MUST be cleared

#### Scenario: Too many refreshes

- GIVEN a client key that has used up its refreshes in the window
- WHEN it POSTs to the refresh endpoint again
- THEN the response MUST be 429 with a `Retry-After` header

### Requirement: Public Endpoint Opt-Out

The system MUST support marking endpoints public, exempt from the
guard, and MUST mark `/health`, the login endpoint, the refresh endpoint,
the logout endpoint and the two password reset endpoints public. The
refresh and logout endpoints check their own cookies ("Session Refresh",
"Logout"); the password reset endpoints are limited as described in
"Password Reset Rate Limiting".

#### Scenario: Health and login stay reachable

- GIVEN no access-token cookie
- WHEN the client calls `/health`, the login endpoint or the refresh endpoint
- THEN no call MUST be blocked by the guard

### Requirement: CORS Configuration

The system MUST accept credentialed cross-origin requests from the
configured web origin. This applies to any endpoint (public or
protected) reachable from the web app, not just the public-opt-out
endpoints above.

`CORS_ORIGIN` MUST be a serialized origin (lower-case
`scheme://host[:port]`, with no default port, no path and no trailing
slash), because
browsers send the `Origin` header in that form and it is compared exactly.
Any other value MUST stop the API at startup with an error that names the
value and, when one can be derived, the expected origin. (Added by EN-140.)

#### Scenario: CORS origin with a trailing slash stops startup

- GIVEN `CORS_ORIGIN` is `http://localhost:5173/`
- WHEN the API starts
- THEN startup MUST fail with an error naming `"http://localhost:5173/"`
  and suggesting `"http://localhost:5173"`

#### Scenario: Cross-origin request receives CORS headers

- GIVEN a request from the configured web origin (`CORS_ORIGIN`)
- WHEN the client calls the API cross-origin with credentials
- THEN the response MUST include the expected `Access-Control-Allow-Origin`
  and `Access-Control-Allow-Credentials` headers

### Requirement: Soft-Deleted User Login Rejected

A soft-deleted user (`deletedAt` set, ADR-010) MUST NOT be able to
authenticate. Resolved by `sdd-design`: the repository's default
`deletedAt: null` filter makes the lookup behave as if the user does
not exist.

#### Scenario: Soft-deleted user attempts login

- GIVEN a user record has `deletedAt` set
- WHEN that user submits otherwise-valid credentials
- THEN the response MUST be 401 with the same generic error as an
  unknown email — no distinguishable message

### Requirement: Login Attempt Rate Limiting

The system MUST limit the number of attempts to the login endpoint per
client key within a fixed time window. The client key is derived from the
resolved client IP address: for an IPv4 address it is the address itself;
for an IPv6 address it is the /64 prefix of the address (so all addresses
sharing the same first 64 bits share one client key); an IPv6 address that
embeds an IPv4 address MUST be treated as the IPv4 address `a.b.c.d`: the
IPv4-mapped form (`::ffff:a.b.c.d`), the IPv4-compatible form
(`::a.b.c.d`, except when the embedded address starts with `0.0`, such as
`::` and `::1`) and the NAT64 well-known prefix
(`64:ff9b::a.b.c.d`).
The default MUST be 10 attempts per 15 minutes, and both the attempt count
and the window MUST be configurable through environment variables; when
those variables are unset, the defaults MUST apply. Every attempt MUST
count toward the limit, whether it succeeds or fails. Once a client key
has used up its attempts in the window, further attempts from that client
key MUST be rejected with 429 and a `Retry-After` header, without
evaluating the credentials. The counter of this limit for one client key
MUST NOT affect the counter of any other client key; a different client
key MAY still be rejected with 429 by the per-email limit (see "Login
Failure Limiting per Email"), which is independent of this limit. The
counters MUST persist across an API restart and
MUST be shared by all API instances that use the same database, and
concurrent attempts MUST NOT cause attempts to go uncounted. The client IP
and the client key MUST NOT be stored at rest; a counter MUST be
stored only under a keyed hash (an HMAC under the server secret
`THROTTLE_KEY_SECRET`), so that whoever reads the stored data without that
secret cannot test candidate addresses against it. If the client
IP of a request cannot be determined, the request MUST still be
rate-limited and MUST NOT cause an error. If the counter storage fails,
the attempt MUST be refused with 503 and a `Retry-After` header, without
evaluating the credentials, and the failure MUST be logged as a storage
outage; an error that is not a storage failure MUST still answer 500. The
limit MUST apply only to the
login endpoint; no other endpoint MUST be throttled by this requirement.
The 429 response contract (status, generic message, `Retry-After` header)
is unchanged.
(Previously: a storage failure answered a generic 500, and only the
IPv4-mapped form was treated as IPv4, so the IPv4-compatible and NAT64
forms each shared one /64 key. Before that: the isolation statement and the "Limit isolated per client
key" scenario were unqualified, although a different client key can now
also be rejected because of a blocked email; earlier still, the counter
was keyed by the plain client IP, held in process memory (reset by a
restart, not shared across instances), and IPv6 clients were not grouped
by prefix.)

#### Scenario: Attempt over the limit

- GIVEN one client key has made 10 login attempts within the window
- WHEN that client key submits an 11th login attempt
- THEN the response MUST be 429 with a `Retry-After` header

#### Scenario: Successful attempts count

- GIVEN one client key has made 10 login attempts within the window, all with valid credentials
- WHEN that client key submits another login attempt, even with valid credentials
- THEN the response MUST be 429

#### Scenario: Limit isolated per client key

- GIVEN one client key has exhausted its login attempts in the window
- WHEN a different client key submits a login attempt for an email that is not blocked by the per-email limit
- THEN the attempt MUST be processed normally and MUST NOT be rejected with 429 by the per-client-key limit

#### Scenario: Client key stored only as a keyed hash

- GIVEN a client key has made a login attempt
- WHEN the stored throttling data is inspected
- THEN it MUST NOT contain the client IP, and the counter MUST be stored under a keyed hash under `THROTTLE_KEY_SECRET`
- AND the same client key under a different `THROTTLE_KEY_SECRET` MUST be stored under a different key

#### Scenario: Other endpoints unaffected

- GIVEN one client key has exhausted its login attempts in the window
- WHEN that client calls any other endpoint (public or protected)
- THEN the call MUST NOT be rejected with 429 by this limit

#### Scenario: Default limits

- GIVEN the limit environment variables are unset
- WHEN a single client key makes login attempts
- THEN the 10th attempt in 15 minutes MUST be processed and the 11th MUST get 429

#### Scenario: Configured limits

- GIVEN the limit environment variables set a lower attempt count or a different window
- WHEN a single client key makes login attempts
- THEN the configured values MUST apply instead of the defaults

#### Scenario: Window elapsed

- GIVEN a client key was rejected with 429
- WHEN the window has elapsed
- THEN a new login attempt from that client key MUST be processed normally

#### Scenario: IPv6 addresses in the same /64 share a counter

- GIVEN two IPv6 addresses that share the same /64 prefix and differ only in the low 64 bits
- WHEN the first address has exhausted its login attempts in the window and the second address submits a login attempt
- THEN the second attempt MUST be rejected with 429

#### Scenario: Rotating the low 64 bits does not reset the limit

- GIVEN a client has made 10 login attempts within the window from one IPv6 address
- WHEN it submits an 11th attempt from a different IPv6 address in the same /64 prefix
- THEN the response MUST be 429

#### Scenario: IPv6 addresses in different /64 prefixes are isolated

- GIVEN two IPv6 addresses in different /64 prefixes
- WHEN the first address has exhausted its login attempts in the window and the second address submits a login attempt
- THEN the second attempt MUST be processed normally and MUST NOT be rejected with 429

#### Scenario: IPv4 clients are unchanged

- GIVEN two different IPv4 addresses
- WHEN one has exhausted its login attempts in the window
- THEN each IPv4 address MUST have its own counter and the other IPv4 address MUST NOT be rejected with 429

#### Scenario: IPv4-mapped IPv6 shares the IPv4 counter

- GIVEN the IPv4 address `a.b.c.d` has exhausted its login attempts in the window
- WHEN a login attempt arrives from the IPv4-mapped form `::ffff:a.b.c.d`
- THEN the attempt MUST be rejected with 429

#### Scenario: NAT64 and IPv4-compatible IPv6 share the IPv4 counter

- GIVEN the IPv4 address `a.b.c.d` has exhausted its login attempts in the window
- WHEN a login attempt arrives from `64:ff9b::a.b.c.d` or from `::a.b.c.d`
- THEN the attempt MUST be rejected with 429
- AND an attempt from `64:ff9b::` followed by a different IPv4 address MUST NOT be rejected by that counter

#### Scenario: Counter storage unavailable

- GIVEN the storage of the per-client-key counters is unavailable
- WHEN a login attempt is submitted, even with valid credentials
- THEN the response MUST be 503 with a `Retry-After` header, the login MUST be refused and no session cookie MUST be set
- AND the failure MUST be logged as a storage outage

#### Scenario: Counters survive an API restart

- GIVEN a client key has exhausted its login attempts in the window
- WHEN the API is restarted against the same database and that client key submits a login attempt within the window
- THEN the response MUST be 429

#### Scenario: Counters shared across instances

- GIVEN two API instances use the same database
- WHEN one client key makes 6 login attempts through the first instance and 5 through the second within the window
- THEN the 11th attempt MUST be rejected with 429, regardless of the instance that receives it

#### Scenario: Concurrent attempts are all counted

- GIVEN a client key with no attempts in the window
- WHEN 10 login attempts from that client key are submitted concurrently
- THEN all 10 MUST be counted, and the next attempt MUST be rejected with 429

#### Scenario: Client IP cannot be determined

- GIVEN a login request whose client IP cannot be determined
- WHEN the request is submitted
- THEN the request MUST still be subject to rate limiting and MUST NOT cause a server error

### Requirement: Client IP Resolution for Rate Limiting

The IP used for rate limiting MUST be the socket address of the
connection by default. The `TRUST_PROXY` environment variable controls
how many trusted proxy hops are skipped when resolving the client IP from
the forwarded-for header. It MUST accept exactly these values: unset,
empty, or `false` (off); `true` (trust one hop); or a positive integer N
(trust N hops). When `TRUST_PROXY` is a positive integer N, the client IP
MUST be the address N hops back from the socket address in the
forwarded-for chain. `TRUST_PROXY` MUST be off when unset. Any other value
(zero, a negative number, a non-integer number, or any other text,
including CIDR lists and named values) MUST cause application startup to
fail with an error. No production default other than off applies.
(Previously: `TRUST_PROXY` was either off or enabled for exactly one hop; a hop count and startup validation of invalid values were not specified.)

#### Scenario: TRUST_PROXY off

- GIVEN `TRUST_PROXY` is unset or off
- WHEN requests carry different forwarded-for header values from the same socket address
- THEN they MUST share one counter, keyed by the socket address

#### Scenario: TRUST_PROXY on

- GIVEN `TRUST_PROXY` is enabled with `true`
- WHEN requests arrive from the same socket address with different forwarded client IPs
- THEN each forwarded client IP MUST have its own counter

#### Scenario: TRUST_PROXY with a hop count

- GIVEN `TRUST_PROXY` is set to `2`
- WHEN requests arrive from the same socket address through two trusted proxies, with different client IPs two hops back in the forwarded-for chain
- THEN each client IP two hops back MUST have its own counter

#### Scenario: Hop count ignores client-supplied extra entries

- GIVEN `TRUST_PROXY` is set to `2`
- WHEN a client prepends additional, spoofed entries to the forwarded-for chain
- THEN the spoofed entries MUST NOT determine the client IP, and the client IP MUST remain the address two hops back from the socket address

#### Scenario: TRUST_PROXY empty or false

- GIVEN `TRUST_PROXY` is set to the empty string or to `false`
- WHEN the application starts
- THEN it MUST start with proxy trust off

#### Scenario: Invalid TRUST_PROXY value rejected at startup

- GIVEN `TRUST_PROXY` is set to `0`, `-1`, `1.5`, `loopback`, a CIDR list, or any other value outside the accepted set
- WHEN the application starts
- THEN startup MUST fail with an error and the application MUST NOT begin serving requests

### Requirement: Login Form Validation (Web)

The login form MUST require both fields client-side before submission
and MUST show one generic error on server rejection (a 4xx answer),
never per-field.
When the server rejects an attempt with 429 (rate limited), the form
MUST show a generic message "Too many login attempts. Please try
again later." (EN, ES and CA), distinct from the invalid-credentials
message, without a countdown, and MUST remain usable for a later retry.
When the attempt gets no answer (the API is unreachable), a 5xx, or an
unreadable answer, the form MUST show "Cannot reach the server. Please
try again in a moment." (EN, ES and CA) instead of the
invalid-credentials message, and MUST remain usable for a later retry.
(EN-175.)
(Previously: covered only client-side validation and the 401 generic
error; before EN-175 a network failure or a 5xx also showed the
invalid-credentials message.)

#### Scenario: Empty fields blocked client-side

- GIVEN the login form is empty
- WHEN the user submits
- THEN submission MUST be blocked with a required-field message

#### Scenario: Server error shown generically

- GIVEN the server returns 401 with a generic error
- WHEN the form receives that response
- THEN the UI MUST show one generic message, not field-specific errors

#### Scenario: Rate-limited message

- GIVEN the server returns 429 for a login attempt
- WHEN the form receives that response
- THEN the UI MUST show the rate-limited message
- AND the invalid-credentials message MUST NOT be shown
- AND no countdown or retry time MUST be shown

#### Scenario: Form usable after rate limit

- GIVEN the rate-limited message is shown
- WHEN the user edits the fields and submits again
- THEN the form MUST send the attempt and MUST show the result of that attempt

#### Scenario: Server unavailable is not shown as wrong credentials

- GIVEN the API cannot be reached, answers a login attempt with a 5xx, or gives an unreadable answer
- WHEN the form receives that outcome
- THEN the UI MUST show the server-unavailable message
- AND the invalid-credentials message MUST NOT be shown
- AND a later submit MUST be sent and MUST show the result of that attempt

#### Scenario: Localized server-unavailable message

- GIVEN the UI locale is ES or CA
- WHEN the server-unavailable message is shown
- THEN it MUST render "No se puede conectar con el servidor. Vuelve a intentarlo en un momento." (ES) or "No es pot connectar amb el servidor. Torna-ho a provar d'aquí a un moment." (CA)

#### Scenario: Localized rate-limited message

- GIVEN the UI locale is ES or CA
- WHEN the rate-limited message is shown
- THEN it MUST render the corresponding translated string

### Requirement: Redirect When Unauthenticated (Web)

The web app MUST redirect unauthenticated visits to protected routes
to `/login`, including when the session ends mid-session because an
authenticated API call issued under the current session returned 401 and
the silent refresh ("Silent Session Refresh (Web)") was refused.
A 401 returned for a call issued under an earlier session MUST NOT end
the current session.
(Previously: any authenticated API call returning 401 ended the session,
regardless of which session issued the call.)

#### Scenario: Unauthenticated visit redirected

- GIVEN no valid session
- WHEN the user navigates to a protected route
- THEN the app MUST redirect to `/login`

#### Scenario: Session ends mid-session

- GIVEN a signed-in user on a protected route
- WHEN an authenticated API call (not login) issued under the current session returns 401 and the silent refresh is refused
- THEN the local session MUST be cleared and the app MUST redirect to `/login`

#### Scenario: Current-session 401 ends the session and redirects

- GIVEN a signed-in user on a protected route who sent an authenticated API call under the current session
- WHEN that call returns 401 and the silent refresh is refused
- THEN the local session MUST be cleared
- AND the app MUST redirect to `/login`
- AND the session-ended notice MUST be shown

#### Scenario: Stale 401 after re-login keeps the new session

- GIVEN an authenticated API call was sent under an earlier session
- AND the user then signs in again, starting a new session
- WHEN the earlier call returns 401
- THEN the new session MUST remain active
- AND the app MUST NOT redirect to `/login`
- AND the caller of the earlier call MUST still receive the 401 error

### Requirement: Silent Session Refresh (Web)

The access token is short-lived (`JWT_EXPIRES_IN`, 15 minutes by default),
so the web app MUST renew it without the user noticing. (TD-5, ADR-011
Decision 4.)

- When an authenticated API call issued under the current session
  returns 401, the web app MUST call the refresh endpoint once and, if it
  succeeds, MUST retry the call once, returning the retried result to the
  caller (a call that waited for another tab's refresh first retries
  without refreshing, as below). Only a refused refresh, or a 401 on the
  retry after a refresh, MUST end the session ("Session-Ended Notice
  (Web)").
- Calls that get a 401 at the same time MUST share one refresh, and
  refreshes MUST be serialized across the browser's tabs (Web Locks where
  the browser supports them), so tabs do not present the same refresh
  token at once.
- Where the browser supports Web Locks, a call whose 401 finds another
  tab's refresh in progress MUST wait for it and retry with the cookies it
  set, without refreshing again. Only if that retry also returns 401 MUST
  the web app refresh and retry as above, so a waiting tab does not rotate
  the refresh token a second time. A refresh that ends before the call
  checks for it is not seen, and the call refreshes itself. The call MUST
  stop waiting for that other tab after 9 seconds and then refresh as
  above.
- A refresh waiting for the cross-tab lock MUST be abandoned without being
  sent, and then counts as unavailable, once the same tab is seen holding
  the lock at two checks 9 seconds apart (a frozen tab, so between 9 and
  18 seconds after it took the lock), so a refresh, and login and logout
  waiting for it, never wait without limit. While the lock passes from tab
  to tab it MUST keep waiting, however long the queue takes in total; a
  check that finds no tab holding the lock counts as the queue moving,
  but not two such checks in a row. A lock held only in shared mode is
  followed the same way, by its lowest client id. Where the browser does
  not report which tab holds the lock, the refresh MUST be abandoned 9
  seconds after it asked for the lock. A check MAY decide up to 1 second
  after it is due while it waits for the browser's answer to the lock
  query, and that delay carries over to the next check, so these limits
  can run late by up to 1 second per check. (EN-174, EN-177, EN-179.)
- A refresh whose response is lost to a network error MUST be retried
  once, at once, within the API's grace window. The whole refresh, that
  retry included, MUST be abandoned 9 seconds after its first request
  (a later retry could fall outside the API's grace window, 10 seconds by
  default, which starts when the API consumes the token, and revoke the
  session; the
  second of margin absorbs request latency) and then counts as
  unavailable.
- Only a refusal (a 4xx answer from the refresh endpoint other than 429)
  MUST end the session. When the refresh is unavailable (still unreachable
  after that retry, rate-limited with 429, answering 5xx, or with an
  unreadable answer), the call MUST fail with that error and the session
  MUST stay, so an API restart, a short outage or a shared office IP
  hitting the refresh limit does not log users out.
- Logout MUST wait for a refresh in flight before calling the logout
  endpoint, including any other tab's refresh in progress where the
  browser supports Web Locks (that refresh's new access token is one the
  logout would otherwise not revoke); it MUST stop waiting for other tabs
  after 9 seconds (the refresh deadline), so a frozen tab cannot block the
  logout.
- Login MUST stop the session check in flight from starting a refresh and
  MUST wait for a refresh already in flight before calling the login
  endpoint, including any other tab's refresh in progress as for logout,
  with the same 9-second limit for other tabs, so the
  previous session's cookies cannot be set over the new session's. If
  the login fails (rejected, unreachable or with an unreadable answer),
  the app MUST NOT stay in the loading state.
- If the session changes while the refresh runs (logout or another
  login), the call MUST be neither retried nor reported as a session end;
  its caller MUST still receive the 401.
- On load, when the session check answers 401, the web app MUST try one
  refresh before treating the visitor as signed out.

#### Scenario: Expired access token renewed silently

- GIVEN a signed-in user whose access token has expired and whose refresh token is valid
- WHEN an authenticated API call returns 401
- THEN the web app MUST refresh the session and retry the call, and the user MUST see the call's result with no redirect and no notice

#### Scenario: Refused refresh ends the session

- GIVEN a signed-in user whose refresh token is no longer valid
- WHEN an authenticated API call returns 401
- THEN the session MUST end with the session-ended notice and a redirect to `/login`

#### Scenario: Unavailable refresh keeps the session

- GIVEN a signed-in user whose access token has expired
- WHEN an authenticated API call returns 401 and the refresh endpoint is unreachable or answers 5xx
- THEN the call MUST fail with a network or server error, and the session MUST NOT end (no notice, no redirect)

#### Scenario: Concurrent 401s share one refresh

- GIVEN two authenticated API calls that return 401 at the same time
- WHEN the web app handles them
- THEN exactly one refresh request MUST be sent, and both calls MUST be retried after it

#### Scenario: A tab waiting for another tab's refresh reuses it

- GIVEN two tabs of a signed-in user whose access token has expired, and one tab's refresh in progress
- WHEN an authenticated API call in the other tab returns 401
- THEN that tab MUST wait for the refresh to finish and retry the call without sending a refresh request of its own
- AND only if the retried call returns 401 again MUST it refresh and retry once more

#### Scenario: A refresh behind a frozen tab is abandoned

- GIVEN another tab holds the refresh lock and never releases it
- WHEN an authenticated API call in this tab returns 401
- THEN the call MUST fail as unavailable within 18 seconds (9 waiting for that tab's refresh, 9 waiting for the lock) without sending a refresh request
- AND the session MUST NOT end

#### Scenario: A refresh queued behind several tabs keeps waiting

- GIVEN two other tabs are refreshing one after the other, each holding the lock for 6 seconds
- WHEN a refresh in this tab waits behind them
- THEN it MUST NOT be abandoned, and MUST be sent once it gets the lock, 12 seconds after asking

#### Scenario: Logout waits for another tab's refresh

- GIVEN two tabs of a signed-in user, and one tab's refresh in progress
- WHEN the user logs out in the other tab, where no call is waiting for that refresh
- THEN the app MUST call the logout endpoint only after that refresh has finished, or after 9 seconds if it has not
- AND when that refresh finished first, the session MUST NOT stay usable after the logout

#### Scenario: Login waits for a refresh in flight

- GIVEN the session check on load answered 401 and its refresh is still in progress
- WHEN the user submits the login form
- THEN the app MUST call the login endpoint only after that refresh has finished
- AND the signed-in session MUST be the one the login created

#### Scenario: A session check pending at login never refreshes

- GIVEN the session check on load has not answered yet
- WHEN the user submits the login form and the check then answers 401
- THEN the app MUST NOT call the refresh endpoint for that check

#### Scenario: A failed login during the session check stops loading

- GIVEN the session check on load has not answered yet
- WHEN the user submits the login form and the login is rejected, the API is unreachable, or its answer is unreadable
- THEN the app MUST NOT stay in the loading state
- AND the visitor MUST be treated as signed out

#### Scenario: Session restored on load through a refresh

- GIVEN a visitor whose access cookie has expired but whose refresh cookie is valid
- WHEN the app loads
- THEN the session MUST be restored without showing the login page

### Requirement: Session Check Unavailable on Load (Web)

On load, the web app MUST treat the visitor as signed out when the session
check answers 401 and the refresh that follows is refused, or answers any
other 4xx except 429. When the check cannot tell (the API is unreachable, answers 429 or 5xx, does not
answer within 10 seconds, the refresh is unavailable, or the answer is
unreadable), a protected page MUST NOT redirect
to `/login`. It MUST instead show "Cannot reach the server" with the message
"We could not check your session. Try again in a moment." and a "Try again"
button (EN, ES and CA). The button MUST run the session check again without
reloading the page. The login page itself MUST keep working, and a
successful login MUST clear this state. (EN-142.)

#### Scenario: API unavailable on load

- GIVEN a visitor with a valid refresh cookie
- WHEN the app loads on a protected page and the session check answers 5xx or cannot reach the API
- THEN the page MUST show the "Cannot reach the server" message with a "Try again" button, and MUST NOT redirect to `/login`

#### Scenario: Try again restores the session

- GIVEN the "Cannot reach the server" message is shown
- WHEN the API is available again and the user presses "Try again"
- THEN the session check MUST run again and, when it succeeds, the protected page MUST render

#### Scenario: Signed-out visitor still goes to the login page

- GIVEN a visitor without a valid session
- WHEN the app loads on a protected page, the session check answers 401 and the refresh is refused
- THEN the visitor MUST be redirected to `/login`

#### Scenario: Another 4xx on load signs the visitor out

- GIVEN a visitor opening a protected page
- WHEN the session check answers a 4xx other than 401 or 429
- THEN the visitor MUST be redirected to `/login` without the "Cannot reach the server" message

#### Scenario: A login clears the unavailable state

- GIVEN the session check on load was unavailable
- WHEN the user signs in successfully on `/login`
- THEN the "Cannot reach the server" message MUST NOT show again, and a session check still running MUST NOT replace the signed-in user

### Requirement: Session-Ended Notice (Web)

When an authenticated API call other than login, issued under the
current session, returns 401 mid-session and the silent refresh ("Silent
Session Refresh (Web)") is refused, the web app MUST end the local
session, redirect to `/login`, and show the notice "Your session has
ended. Please sign in again." (EN, ES and CA). The notice MUST NOT
disclose the reason. A failed login attempt MUST NOT show this notice. A
401 returned for a call issued under an earlier session (before a
re-login or before a logout) MUST NOT end the current session and MUST
NOT show this notice; the caller of that call MUST still receive the 401
error.
(Previously: any authenticated API call returning 401 mid-session ended
the session and showed the notice, regardless of which session issued
the call.)

#### Scenario: Mid-session 401

- GIVEN a signed-in user whose session is no longer accepted by the API
- WHEN any authenticated API call issued under the current session returns 401 and the silent refresh is refused
- THEN the app MUST land on `/login` showing the session-ended notice
- AND the notice MUST NOT state why the session ended

#### Scenario: Failed login shows no session-ended notice

- GIVEN the login form
- WHEN the login call returns 401
- THEN the generic login error MUST be shown and the session-ended notice MUST NOT

#### Scenario: Localized notice

- GIVEN the UI locale is ES or CA
- WHEN the notice is shown
- THEN it MUST render the corresponding translated string

#### Scenario: Stale 401 after re-login does not end the new session

- GIVEN an authenticated API call was sent under an earlier session
- AND the user then signs in again, starting a new session
- WHEN the earlier call returns 401
- THEN the new session MUST remain active
- AND the session-ended notice MUST NOT be shown
- AND the caller of the earlier call MUST still receive the 401 error

#### Scenario: Stale 401 across logout raises no notice

- GIVEN an authenticated API call was sent before the user logged out
- WHEN the call returns 401 after the logout
- THEN the session-ended notice MUST NOT be shown
- AND the caller of that call MUST still receive the 401 error

#### Scenario: Stale 401 across logout and new login keeps the new session

- GIVEN an authenticated API call was sent before the user logged out
- AND the user then signs in again, starting a new session
- WHEN the earlier call returns 401
- THEN the new session MUST remain active
- AND the session-ended notice MUST NOT be shown

#### Scenario: Current-session 401 still shows the notice

- GIVEN a signed-in user who sent an authenticated API call under the current session
- WHEN that call returns 401
- THEN the local session MUST end, the app MUST land on `/login`, and the session-ended notice MUST be shown

### Requirement: Logout Flow (Web)

The web app MUST trigger the logout endpoint and redirect to `/login`
once the session is cleared.

#### Scenario: Logout redirects

- GIVEN an authenticated session
- WHEN the user triggers logout
- THEN the app MUST call the logout endpoint and redirect to `/login`

### Requirement: Login Page Branding

The `/login` page MUST render the SF-Manager app logo static asset.

#### Scenario: Logo visible on login page

- GIVEN the user navigates to `/login`
- THEN the page MUST render the app logo asset

### Requirement: Login Failure Limiting per Email

The system MUST limit the number of failed login attempts per email within
a fixed time window, independently of and in addition to the per-client-key
limit ("Login Attempt Rate Limiting"). The email used for limiting MUST be
normalized by trimming surrounding whitespace and lowercasing, so that
case and whitespace variants of one email share one counter. A request
whose email fails request validation MUST be rejected as invalid input before
this limit applies and MUST NOT count as a failure. The default MUST be 5
failed attempts per 15 minutes (900 seconds), and the block duration MUST
equal the window. Both values MUST be configurable through the environment
variables `LOGIN_EMAIL_RATE_LIMIT_MAX_FAILURES` and
`LOGIN_EMAIL_RATE_LIMIT_WINDOW_SECONDS`; when those variables are unset,
the defaults MUST apply, and a value that is not a positive integer MUST
cause application startup to fail with an error.

Only failed credential checks MUST count toward this limit; successful
logins MUST NOT count. A successful login MUST reset the failure counter
of that email. Once an email has used up its failures in the window,
further login attempts for that email, from any client key, MUST be
rejected with 429 and a `Retry-After` header, without evaluating the
credentials. The 429 response MUST be identical in status, body and
message to the per-client-key 429, and MUST NOT disclose which limit
applied. The block MUST be temporary: it ends when the window elapses, and
no persistent lock is stored on the user.

Existing, unknown and soft-deleted emails MUST be treated identically:
they MUST be counted, blocked and answered with the same status, body and
message at every step, so that the limit cannot be used to tell whether an
account exists. Failures for one email submitted from many different
client keys MUST all be counted against that email. When both the client
key and the email are blocked, the response MUST be 429 with the larger of
the two `Retry-After` values, except when the email's block state cannot
be read in time (the read fails, takes longer than 500 ms, or 10 such reads
are already pending in that API instance), in which case the client key's `Retry-After` MUST be
sent. A request rejected by the per-client-key
limit MUST NOT evaluate credentials and MUST NOT add a failure to any
email counter.

The counters MUST persist across an API restart and MUST be shared by all
API instances that use the same database, and concurrent failed attempts
MUST NOT cause failures to go uncounted. The raw email MUST NOT be stored
at rest or written to logs; only a keyed hash of it (an HMAC under the
server secret `THROTTLE_KEY_SECRET`) MAY be, so that whoever reads the
stored data or the logs without that secret cannot test candidate emails
against it. If the
block state cannot be read, or a failed attempt cannot be recorded, because
the counter storage fails, the login MUST be refused with 503 and a
`Retry-After` header (fail closed), and the failure MUST be logged as a
storage outage; an error that is not a storage failure MUST still answer 500. If the counter
reset after a valid login fails, the login MUST still succeed and a
warning MUST be logged. When an email becomes blocked, the system MUST log
one warning identified by the hash only.

The web login page MUST show the existing rate-limited message for this
429; no distinct message and no countdown MUST be shown.
(Previously: a storage failure on the block check or the failure record
answered 500.)

#### Scenario: Email blocked after the failure limit

- GIVEN an existing email has had 5 failed login attempts within the window
- WHEN a 6th login attempt is submitted for that email
- THEN the response MUST be 429 with a `Retry-After` header
- AND the credentials MUST NOT be evaluated

#### Scenario: Fewer failures than the limit are processed

- GIVEN an existing email has had 4 failed login attempts within the window
- WHEN a login attempt with valid credentials is submitted for that email
- THEN the login MUST succeed

#### Scenario: Default limits

- GIVEN the email limit environment variables are unset
- WHEN failed login attempts are submitted for one email
- THEN the 5th failed attempt in 15 minutes MUST be answered 401 and the next attempt MUST get 429
- AND the `Retry-After` value MUST NOT exceed 900 seconds

#### Scenario: Configured limits

- GIVEN the email limit environment variables set a different failure count or window
- WHEN failed login attempts are submitted for one email
- THEN the configured values MUST apply instead of the defaults

#### Scenario: Invalid configuration rejected at startup

- GIVEN `LOGIN_EMAIL_RATE_LIMIT_MAX_FAILURES` or `LOGIN_EMAIL_RATE_LIMIT_WINDOW_SECONDS` is set to zero, a negative number, a non-integer number, or non-numeric text, or `LOGIN_EMAIL_RATE_LIMIT_MAX_FAILURES` is set above 2147483647, or `LOGIN_EMAIL_RATE_LIMIT_WINDOW_SECONDS` is set above 86400 (24 hours, which bounds the lockout a misconfiguration could cause)
- WHEN the application starts
- THEN startup MUST fail with an error and the application MUST NOT begin serving requests

#### Scenario: Only failed attempts count

- GIVEN an existing email has had many successful logins within the window
- WHEN a login attempt with valid credentials is submitted for that email
- THEN the login MUST succeed and the successful logins MUST NOT have counted toward the email limit

#### Scenario: Successful login resets the counter

- GIVEN an existing email has had 4 failed login attempts within the window
- WHEN a login with valid credentials succeeds, followed by 4 more failed attempts for that email
- THEN the following attempt MUST be processed normally and MUST NOT be rejected with 429

#### Scenario: Distributed attempts from many client keys are counted

- GIVEN 5 failed login attempts for one email were submitted from 5 different client keys within the window
- WHEN a 6th attempt for that email is submitted from a sixth client key
- THEN the response MUST be 429 with a `Retry-After` header
- AND the credentials MUST NOT be evaluated

#### Scenario: Blocking one email does not affect another email

- GIVEN one email is blocked
- WHEN a login attempt for a different email is submitted from any client key not blocked by the per-client-key limit
- THEN the attempt MUST be processed normally and MUST NOT be rejected with 429

#### Scenario: Email variants share one counter

- GIVEN failed attempts were submitted for `User@Example.com`, `user@example.com` and `USER@EXAMPLE.COM`, 5 in total within the window
- WHEN another attempt is submitted for `user@example.com`
- THEN the response MUST be 429

#### Scenario: Invalid email is rejected before the limit

- GIVEN a login request whose email is missing or not a string
- WHEN it is submitted
- THEN the response MUST be 400
- AND it MUST NOT count as a failed attempt for any email

#### Scenario: Unknown email behaves like an existing email

- GIVEN one email belongs to an existing user and another email belongs to no user
- WHEN the same sequence of failed attempts is submitted for each, up to and including the blocked attempt
- THEN the status, body, message and `Retry-After` presence MUST be identical for both at every step

#### Scenario: Soft-deleted email behaves like an existing email

- GIVEN an email belongs to a soft-deleted user
- WHEN 5 failed attempts and then a 6th attempt are submitted for that email
- THEN the responses MUST be identical to those for an existing email at every step, including the 429 on the 6th attempt

#### Scenario: Blocked response identical to the per-client-key response

- GIVEN an email is blocked by the email limit and no client key is blocked
- WHEN a login attempt for that email is submitted
- THEN the response status, body and message MUST be identical to the 429 returned by the per-client-key limit

#### Scenario: Valid credentials rejected while the email is blocked

- GIVEN an existing email is blocked
- WHEN a login attempt with the correct password is submitted for that email
- THEN the response MUST be 429 and no session MUST be established

#### Scenario: Window elapsed

- GIVEN an email was blocked
- WHEN the window has elapsed
- THEN a new login attempt for that email MUST be processed normally

#### Scenario: Both limits blocked uses the larger Retry-After

- GIVEN a client key and an email are both blocked, with different remaining times
- WHEN a login attempt from that client key for that email is submitted
- THEN the response MUST be 429
- AND the `Retry-After` value MUST be the larger of the two remaining times

#### Scenario: Request rejected by the client-key limit adds no email failure

- GIVEN a client key is blocked by the per-client-key limit and an email has 0 recorded failures
- WHEN 5 login attempts for that email are submitted from that client key and rejected with 429
- THEN the email MUST NOT be blocked
- AND a login attempt for that email from a different, unblocked client key MUST be processed normally

#### Scenario: Counters survive an API restart

- GIVEN an email is blocked
- WHEN the API is restarted against the same database and a login attempt for that email is submitted within the window
- THEN the response MUST be 429

#### Scenario: Counters shared across instances

- GIVEN two API instances use the same database
- WHEN 3 failed attempts for one email are submitted through the first instance and 2 through the second within the window
- THEN the next attempt for that email MUST be rejected with 429, regardless of the instance that receives it

#### Scenario: Concurrent failures are all counted

- GIVEN an email with no failures in the window
- WHEN 5 failed login attempts for that email are submitted concurrently
- THEN all 5 MUST be counted, and the next attempt for that email MUST be rejected with 429

#### Scenario: Raw email not stored or logged

- GIVEN failed login attempts were submitted for an email
- WHEN the stored throttling data and the application logs are inspected
- THEN neither MUST contain the raw email, and the email MUST appear only as a keyed hash under `THROTTLE_KEY_SECRET`
- AND the same email under a different `THROTTLE_KEY_SECRET` MUST be stored under a different key

#### Scenario: Block is logged once with the hash only

- GIVEN an email has had 4 failed login attempts within the window
- WHEN the 5th failed attempt makes the email blocked
- THEN exactly one warning MUST be logged for the block, identified by the hash and not by the raw email
- AND further rejected attempts in the same window MUST NOT log additional block warnings

#### Scenario: Storage error when checking the block state fails closed

- GIVEN the throttling storage is unavailable
- WHEN a login attempt is submitted
- THEN the response MUST be 503 with a `Retry-After` header and the login MUST be refused

#### Scenario: Storage error when recording a failure fails closed

- GIVEN the credentials are wrong and recording the failure fails because the throttling storage errors
- WHEN the login attempt is processed
- THEN the response MUST be 503 with a `Retry-After` header and the login MUST be refused

#### Scenario: Reset failure after a valid login does not block the login

- GIVEN valid credentials and the counter reset fails because the throttling storage errors
- WHEN the login attempt is processed
- THEN the login MUST succeed
- AND a warning MUST be logged

#### Scenario: Web shows the existing rate-limited message

- GIVEN the login page and a login call that returns 429 because the email is blocked
- WHEN the response is received
- THEN the existing rate-limited message MUST be shown, with no countdown and no distinct message for the email limit
- AND the form MUST remain usable

### Requirement: Password Reset Request

The system MUST let a user without a session ask for a password reset link
with `POST /auth/password-reset/request`, a public endpoint. The body MUST
be `{ email, locale? }`: the email is trimmed and lowercased like the login
email, and `locale` is one of `en`, `es` or `ca` and defaults to `en`. A body
that fails validation MUST be answered `400` and MUST send nothing.

For a valid body the system MUST always answer `202` with an empty body,
whether or not the email belongs to an account, so the endpoint cannot be
used to find out which emails have accounts. The lookup, the creation of the
token and the sending of the email MUST happen after the answer and MUST NOT
delay it; a failure in that work (a database error, an email relay that
refuses the message) MUST NOT change the answer. Such a failure MUST be
logged without the email address, without the token and without the error's
message text (it can quote the recipient); only the error's name and code
MAY be logged.

When the API shuts down, it MUST give the work of requests already answered
`202` up to 8 seconds to finish, with its database connection still open,
and log a fixed warning for work it abandons after that. Once shutdown
reaches the password reset service, a valid request MUST be answered `503`
instead of `202`,
for every email alike, and MUST start no work.

An email MUST be sent only to an active user: an unknown email and the email
of a soft-deleted user MUST get no token and no email. The token MUST be a
random 256-bit value; only its SHA-256 hash MAY be stored, together with its
expiry, which MUST be 30 minutes after the request. Requesting a new link
MUST invalidate the user's earlier unused links.

The email MUST be written in the requested language (`en`, `es` or `ca`),
with the subject and the body in plain text and in HTML, built from text kept
in the code. It MUST contain the link `<web origin>/reset-password#token=<token>`,
where the web origin is the configured `CORS_ORIGIN` (the token travels in the
fragment, so it never reaches a server log or a `Referer` header), MUST say
that the link expires in 30 minutes, and MUST say that it can be ignored if
the user did not ask for it.

#### Scenario: Active user receives the link

- GIVEN an active user with email `ana@example.com` and `CORS_ORIGIN` `https://app.example.com`
- WHEN a client posts `{ "email": " Ana@Example.com ", "locale": "es" }` to the request endpoint
- THEN the response MUST be `202` with an empty body
- AND one email MUST be sent to `ana@example.com` in Spanish whose link is `https://app.example.com/reset-password#token=<token>`
- AND the email MUST state the 30-minute lifetime and that it can be ignored
- AND only the SHA-256 hash of `<token>` MUST be stored, expiring 30 minutes after the request

#### Scenario: Unknown or soft-deleted email gets the same answer

- GIVEN an email that belongs to no account, and the email of a soft-deleted user
- WHEN a client posts each of them to the request endpoint
- THEN each response MUST be identical in status, body and headers to the one for an active user
- AND no token MUST be stored and no email MUST be sent

#### Scenario: A failing email relay does not change the answer

- GIVEN an active user and an email relay that refuses the message
- WHEN a client posts the user's email to the request endpoint
- THEN the response MUST be `202`
- AND the failure MUST be logged with its error name and code only, never the address or the message text

#### Scenario: Request during shutdown

- GIVEN the API has started shutting down
- WHEN a client posts the email of an active user, or an unknown email, to the request endpoint
- THEN each response MUST be `503`
- AND no token MUST be stored and no email MUST be sent

#### Scenario: A new request invalidates the earlier link

- GIVEN an active user who requested a link and has not used it
- WHEN the user requests another link
- THEN the earlier link MUST be rejected as invalid
- AND the new link MUST work

#### Scenario: Invalid body

- GIVEN a body with a missing or malformed email, or a locale other than `en`, `es` and `ca`
- WHEN a client posts it to the request endpoint
- THEN the response MUST be `400` and no email MUST be sent

### Requirement: Password Reset Confirmation

The system MUST let a user set a new password with
`POST /auth/password-reset/confirm`, a public endpoint, with body
`{ token, password }`. The password MUST meet the existing password policy
("Password Strength Policy" in user management); a weak password MUST be
answered `400` before the token is consumed, so the link stays usable.

The token MUST be single use and MUST be consumed atomically: of two
concurrent confirmations with the same token, at most one MUST succeed. An
unknown, expired, already used or replaced token, and the token of a
soft-deleted user, MUST all be answered with the same `400` carrying the
machine-readable `code` `INVALID_RESET_TOKEN`, with identical status and body
for every cause. On success the system MUST replace the user's password hash,
MUST end every session of that user (all refresh families revoked, so the
user's access tokens stop working too) and MUST answer `204`. Sessions of
other users MUST NOT change. Consuming the token, replacing the hash and
ending the sessions MUST happen as one all-or-nothing step: if any of them
fails, the link MUST stay usable and the password hash and the sessions MUST
stay as they were.

#### Scenario: Password changed and sessions ended

- GIVEN a user with two open sessions and a valid reset link
- WHEN a client posts the token and a password that meets the policy
- THEN the response MUST be `204`
- AND logging in with the new password MUST succeed and with the old password MUST fail
- AND both earlier sessions MUST be rejected on their next request, access token and refresh alike
- AND the sessions of other users MUST remain valid

#### Scenario: Invalid, expired or used link

- GIVEN a token that is unknown, one past its 30 minutes, and one already used
- WHEN a client posts each of them with a valid password
- THEN each response MUST be `400` with `code` `INVALID_RESET_TOKEN`, identical in body
- AND no password MUST change

#### Scenario: Weak password keeps the link usable

- GIVEN a valid reset link
- WHEN a client posts the token with a password that fails the policy
- THEN the response MUST be `400`
- AND the same link MUST still work with a password that meets the policy

#### Scenario: A failure during the reset keeps the link usable

- GIVEN a user with an open session and a valid reset link
- WHEN a client posts the token and a valid password, and storing the change fails part-way
- THEN the response MUST be an error
- AND the old password MUST still work, the session MUST still be valid, and the same link MUST still work

#### Scenario: Soft-deleted user

- GIVEN a link issued to a user who was soft-deleted afterwards
- WHEN a client posts the token with a valid password
- THEN the response MUST be `400` with `code` `INVALID_RESET_TOKEN`

### Requirement: Password Reset Rate Limiting

Both password reset endpoints MUST be limited per client key (resolved as in
"Client IP Resolution for Rate Limiting"), counted apart from the login and
refresh limits and apart from each other. The request endpoint MUST NOT be
limited per email: anyone who knows a user's email could spend such a limit
from rotating addresses and keep that user from ever getting a reset link.
The accepted trade-off is that a client with many addresses can send many
reset emails to one inbox; it gains no access to the account. The defaults
MUST be 10 attempts per 15 minutes per client key, and the block duration
MUST equal the window. They MUST be configurable through
`PASSWORD_RESET_RATE_LIMIT_MAX_ATTEMPTS` and
`PASSWORD_RESET_RATE_LIMIT_WINDOW_SECONDS`; a value that is not a positive
integer MUST cause application startup to fail with an error. The former
`PASSWORD_RESET_EMAIL_RATE_LIMIT_MAX_REQUESTS` and
`PASSWORD_RESET_EMAIL_RATE_LIMIT_WINDOW_SECONDS` MUST be ignored, whatever
their value, so a configuration that still sets them keeps starting. A
limited request MUST be answered `429` with a `Retry-After` equal to the
window, in seconds. Responses on both endpoints MUST NOT carry rate-limit
counter headers (`X-RateLimit-*`). The counters MUST use the same storage
and keyed hashing as the login counters.

#### Scenario: No per-email limit

- GIVEN the per-client-key limit is not reached, and `PASSWORD_RESET_EMAIL_RATE_LIMIT_MAX_REQUESTS` is set to `1`
- WHEN a client posts the same email (with different case or padding) four times
- THEN all four MUST be answered `202`

#### Scenario: Former per-email variables are ignored

- GIVEN `PASSWORD_RESET_EMAIL_RATE_LIMIT_MAX_REQUESTS` is set to `0` and `PASSWORD_RESET_EMAIL_RATE_LIMIT_WINDOW_SECONDS` to non-numeric text
- WHEN the application starts
- THEN it MUST start, and a reset request MUST be answered `202`

#### Scenario: Per-client-key 429

- GIVEN a per-client-key limit of 1 attempt in a 600-second window on the request endpoint
- WHEN one client posts a second request
- THEN it MUST be answered `429` with `Retry-After: 600`
- AND neither response MUST carry an `X-RateLimit-*` header

#### Scenario: Per-client-key limit

- GIVEN a per-client-key limit of 2 attempts on the request endpoint
- WHEN one client posts three requests for different emails
- THEN the third MUST be answered `429` with `Retry-After`
- AND the confirmation endpoint's own count MUST be unaffected

### Requirement: Forgot Password Link and Notice (Web)

The login page MUST show a "Forgot your password?" link (EN, ES and CA) to
the public route `/forgot-password`. When the user arrives at `/login` from a
successful password reset, the page MUST show the notice "Your password has
been changed. Sign in with the new one." (EN, ES and CA) and MUST NOT show it
on any other visit. The link and the notice MUST NOT change how signing in
behaves.

#### Scenario: Link to the forgot-password page

- GIVEN a visitor on `/login`
- WHEN the page renders
- THEN it MUST show a "Forgot your password?" link to `/forgot-password`

#### Scenario: Notice after a reset

- GIVEN a user who has just changed the password on `/reset-password`
- WHEN the app lands on `/login`
- THEN the page MUST show "Your password has been changed. Sign in with the new one."
- AND a visit to `/login` that did not come from a successful reset MUST NOT show it

### Requirement: Forgot Password Page (Web)

The web app MUST serve `/forgot-password` without a session, outside the
authenticated layout and without navigation, with the login page's branding
and language selector. The page MUST ask for an email, validated before any
request with the shared request schema (the same one the API enforces), and
on submit MUST post `{ email, locale }` to `POST /auth/password-reset/request`,
where `email` is the schema-normalized value and `locale` is the app's
current language (`en`, `es` or `ca`).

Whenever the API answers `202`, the page MUST replace the form with the same
confirmation, "If an account exists for that email, we have sent a link; it
expires in 30 minutes." (EN, ES and CA), and a link back to `/login`; it MUST
NOT show anything that depends on whether the email belongs to an account.
A `429` MUST show a distinct "too many requests, try again later" message and
keep the form usable. A network failure or any other error MUST show the
generic "Something went wrong. Please try again." message and keep the form
usable.

#### Scenario: Invalid email blocked client-side

- GIVEN the forgot-password page
- WHEN the user submits an email that is not a valid address
- THEN the page MUST show "Enter a valid email address."
- AND no request MUST be sent

#### Scenario: Identical confirmation

- GIVEN the forgot-password page with the language set to Catalan
- WHEN the user submits ` User@Example.COM`
- THEN the page MUST post `{ "email": "user@example.com", "locale": "ca" }`
- AND on `202` it MUST show the confirmation in Catalan and a link to `/login`, whether or not an account exists for that email

#### Scenario: Rate limited

- GIVEN the API answers `429`
- WHEN the user submits a valid email
- THEN the page MUST show the "too many requests" message, not the confirmation
- AND the email field MUST remain available

#### Scenario: Other failure

- GIVEN the API is unreachable or answers a `5xx`
- WHEN the user submits a valid email
- THEN the page MUST show the generic error, not the confirmation

### Requirement: Reset Password Page (Web)

The web app MUST serve `/reset-password` without a session, outside the
authenticated layout and without navigation, with the login page's branding
and language selector. The page MUST read the reset token only from the URL
fragment (`#token=<token>`), never from the query string, and MUST remove the
fragment from the address bar once it has read it, so the token does not stay
visible. Until the token is used, the page MAY keep it in the history entry's
state (never shown, never sent), so a reload or a remount of the page still
has it; once the password is changed or the link is refused, the page MUST
remove it from that state too. When the URL carries no token and the entry
holds none, the page MUST show the invalid-link message instead of the form.

The form MUST state the password rules (at least 10 characters, one letter and
one digit) next to the new-password field and ask for the new password twice.
Before any request it MUST validate the password with the shared password
schema and check that both entries match, showing the failing field's own
message next to that field: the rules message next to the password field,
"The passwords do not match." next to the confirmation field. Editing a
field that shows its message MUST remove that field's message at once, leaving
the other field's message; the next submit MUST validate both fields again
(added by EN-205). On submit it MUST post `{ token, password }` to
`POST /auth/password-reset/confirm`.

On `204` the app MUST navigate to `/login`, where the password-changed notice
shows. On `400` with `code` `INVALID_RESET_TOKEN` the page MUST show "This
link is invalid or has expired." with a link to `/forgot-password`. On any
other `400` it MUST show the password rules message. A `429` MUST show the
"too many requests" message and any other failure the generic error; in those
cases the form MUST stay usable with the token kept in memory.

#### Scenario: Token taken from the fragment and removed

- GIVEN the URL `/reset-password#token=abc123`
- WHEN the page loads
- THEN the address bar MUST no longer contain `abc123`
- AND submitting a valid password MUST post `{ "token": "abc123", "password": ... }`

#### Scenario: Token in the query string is ignored

- GIVEN the URL `/reset-password?token=abc123`
- WHEN the page loads
- THEN it MUST show "This link is invalid or has expired." with a link to `/forgot-password`

#### Scenario: Missing token

- GIVEN the URL `/reset-password` with no fragment
- WHEN the page loads
- THEN it MUST show the invalid-link message, a link to `/forgot-password`, and no form

#### Scenario: Weak password

- GIVEN the reset form with a valid link
- WHEN the user submits `short1` twice
- THEN the rules message MUST show next to the password field
- AND no request MUST be sent

#### Scenario: Passwords differ

- GIVEN the reset form with a valid link
- WHEN the user submits `abcdefghi1` and `abcdefghi2`
- THEN "The passwords do not match." MUST show next to the confirmation field only
- AND no request MUST be sent

#### Scenario: Editing a field clears its own message

- GIVEN the reset form shows the rules message next to the password field and
  "The passwords do not match." next to the confirmation field
- WHEN the user edits the password field
- THEN the rules message MUST no longer show as an error next to the password
  field
- AND "The passwords do not match." MUST still show next to the confirmation
  field
- AND, after either or both fields are edited, submitting the form while it
  is still invalid MUST show each failing field's message again

#### Scenario: Success

- GIVEN the reset form with a valid link
- WHEN the user submits a password that meets the policy twice and the API answers `204`
- THEN the app MUST navigate to `/login` showing the password-changed notice

#### Scenario: Invalid or expired link

- GIVEN the API answers `400` with `code` `INVALID_RESET_TOKEN`
- WHEN the user submits a valid password
- THEN the page MUST show "This link is invalid or has expired." with a link to `/forgot-password`

#### Scenario: Password rejected by the API

- GIVEN the API answers `400` without that code
- WHEN the user submits a password the client accepted
- THEN the page MUST show the password rules message and keep the form

#### Scenario: Rate limited or unavailable

- GIVEN the API answers `429`, or cannot be reached
- WHEN the user submits a valid password
- THEN the page MUST show the "too many requests" message, or the generic error, and keep the form
