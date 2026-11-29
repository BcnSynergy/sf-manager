# g3-reset-refresh

Objective: work the enhancements group G3 (refresh, password reset and secrets: EN-136, 137, 138, 139, 156, 158, 182, 195, 196, 198, 199, 201) in three PRs, stacked-to-main.
Branches: `g3-reset-refresh/01-reset-robustness`, `g3-reset-refresh/02-refresh-follow-ups`, `g3-reset-refresh/03-hygiene`. Test runner: `npm test -- <path>` in `apps/api` (Jest, ESM), `npm run test:e2e`, `npm run test:integration` (in band).

## Specs

- **S1** (EN-196): a failure in the password reset confirmation after the link is consumed MUST NOT leave the link spent while the password is unchanged. Today the three steps (consume the link, end the sessions, replace the hash) run across three stores with no shared transaction. Design decision pending (see Log). Spec: `openspec/specs/authentication/spec.md`, "Password Reset Confirmation".
- **S2** (EN-199): once shutdown starts, a reset request MUST NOT be accepted with `202` and then have its work abandoned; the drain MUST NOT depend on Prisma reconnecting after its own `onModuleDestroy`. Includes the drain test hygiene listed in EN-199 (`drainTimeoutMs` not a public mutable field, no 20-microtask flush, a test pinning `enableShutdownHooks()`). Spec: `openspec/specs/authentication/spec.md`, "Password Reset Request".
- **S3** (EN-182): `readSecret()` MUST reject obviously weak secrets: a single repeated character, and a value shorter than 32 characters counted as code points (not UTF-16 code units). The error names the variable and the rule, never the value nor its length. Spec: `openspec/specs/deployment/spec.md` ("Secret strength").
- **S4** (EN-137): a refresh refused because a logout committed between lookup and exchange MUST be reported as `revoked`, not `superseded`; the `exchange` port comment covers the revoked case; `REFRESH_TOKEN_REUSE_GRACE` shares the duration-from-env helper with the two TTLs. No user-visible change.
- **S5** (EN-138): a replayed, expired or revoked refresh token SHOULD be refused before the user read and the access-token signing; the two refresh e2e suites share one test helper for the denylist and env save/restore.
- **S6** (EN-139): `RefreshThrottlerGuard` MUST NOT overwrite throttlers other than the one it targets; its unit spec restores the prototype spy in `afterEach`; `RefreshRequest` alias renamed to a neutral name.
- **S7** (EN-136): the in-memory `RefreshTokenStore.exchange` serializes exchanges per token id, or the gap is documented.
- **S8** (EN-156, EN-158, EN-195, EN-198, EN-201): test, comment and docs hygiene as listed in each entry.

## Tasks

| ID  | Specs | Route  | Status  | Commit |
| --- | ----- | ------ | ------- | ------ |
| T1  | S1-S3 | inline | started | —      |
| T2  | S4-S7 | inline | pending | —      |
| T3  | S8    | inline | pending | —      |

Route evidence: no Writer trigger (units depend on each other's branch order and run one after another), so the parent works inline.

## Log

- **L1** (2026-11-29, user): "vamos con G3" — then, on the proposed three-PR split (PR 1 reset and secret robustness EN-196/199/182 with spec change; PR 2 refresh follow-ups EN-137/138/139/136; PR 3 test and docs hygiene EN-156/158/195/198/201): "si".
- L2: verified still true on `main` b00ea70: `confirm-password-reset.use-case.ts:56-77` runs consume, revoke, update hash, revoke with no shared transaction; the reset drain sits in `onModuleDestroy`; `secret.config.ts:16` checks `length` only.
- L3 (2026-11-29, user): on the EN-196 design options (one transaction / release the link / close unchanged): "1".
- L4: EN-196 design: `PasswordResetTokenStore.consume` replaced by `completeReset({ tokenHash, passwordHash, now })`; the Prisma adapter consumes the token, replaces the hash (skipping a soft-deleted user) and revokes the sessions in one transaction, reusing the extracted `revokeAllRefreshTokensForUser` helper; the use case hashes first, then calls it, then revokes again after commit (logins that commit meanwhile). The in-memory fake takes the user and refresh-token fakes. Deadlock found from `odd/tasks/password-reset.md` L19 (R3-001): token-then-user locking deadlocks against `createReplacingUnused` (user-then-token); fixed by locking the user row first with FOR NO KEY UPDATE. Trade-off: an invalid link now costs one hash, bounded by the per-client-key limit.
- L5: EN-196 evidence. RED: auth unit 13 failing (3 suites, `completeReset` missing); new race test failed 3/3 with token-first locking, passed 3/3 after the fix. Mutation: hash update moved out of the transaction made the rollback test fail (1 of 10). GREEN: auth unit 505/505, reset store integration 11/11, password-reset e2e 23/23, lint and tsc clean. Spec edited: `authentication` "Password Reset Confirmation" (all-or-nothing sentence and scenario). The race test's cleanup moved to `afterAll` (one point of EN-198, closed in T3).
- L6: Gentle review of dd1cde3 (lineage review-775022a9c1b0e605, lenses risk, resilience, reliability) consent granted by the user, approved and acknowledged. Four suggestions: R3-soft-deleted-link-spent-unasserted applied (the integration test asserts the link is spent); R1-001 and R4-hash-before-token-check (hash before the link check) and R3-deadlock-race-probabilistic registered as EN-262.
- L7: EN-182 decision: "32 bytes once decoded" was not adopted: hex-decoding would halve the length of today's valid 32-character secrets (a breaking config change); length counts code points instead. All deployment secrets come from `openssl rand -hex 32` (`deploy/smoke-test.sh`, README), and no test or setup used a repeated-character secret except the config specs themselves (updated). RED: secret.config 4 failing (message without length, code points, repeated ASCII and non-ASCII). GREEN: auth config and app.module 102/102. README `JWT_SECRET` row and spec `deployment` "Secret strength" (sentence plus "One repeated character" scenario) updated.
- L8: Gentle review of d32a32f..9d080fc (lineage review-dcaac2435e7d3a0b, lenses risk, reliability) consent granted by the user, approved and acknowledged. Both suggestions applied as tests: 32 distinct emoji accepted (R3-codepoint-accept-boundary-untested) and 63 `a` plus `b` accepted (R3-repeated-char-near-miss-untested).
