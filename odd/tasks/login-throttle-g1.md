# login-throttle-g1

Objective: work the login-throttling enhancements group G1 (EN-5, 9, 12, 21, 25, 27, 31, 36, 37, 40) in two PRs.
Branches: `login-throttle-g1/01-behavior`, `login-throttle-g1/02-cleanup` (stacked-to-main). Test runner: `npm test -- <path>` in `apps/api` (Jest, ESM), `npm run test:e2e`, `npm run test:integration`.

## Specs

- **S1** (EN-12): when the login counter storage fails (per-client-key throttler storage or per-email failure limiter, on the block check or the failure record), the login MUST be refused with 503 and a `Retry-After` header instead of a generic 500, and the failure MUST be logged under a distinct label, so a storage outage can be told apart from a bug. The reset after a valid login keeps its current behavior (login succeeds, warning logged). Spec: `openspec/specs/authentication/spec.md`.
- **S2** (EN-5): the client key MUST treat IPv4-compatible IPv6 (`::a.b.c.d`) and NAT64 well-known-prefix (`64:ff9b::a.b.c.d`, `64:ff9b::/96`) addresses as their embedded IPv4 address, like IPv4-mapped today. `::` and `::1` stay IPv6. Spec: `openspec/specs/authentication/spec.md`.
- **S3** (EN-36, EN-40): the advisory `getBlock` read in `LoginThrottlerGuard.throwThrottlingException` MUST be bounded by a timeout, and its failure warning MUST NOT grow with attack traffic (rate-limited). The response stays the client key's 429.
- **S4** (EN-37): a test MUST fail if the login throttler is renamed away from `'default'` (the guard writes the unsuffixed `Retry-After`).
- **S5** (EN-9, EN-21, EN-25): the two Postgres adapters state each SQL rule once (CTE or single anchor), with no behavior change.
- **S6** (EN-27): the in-memory limiter no longer imports its config type from infrastructure.
- **S7** (EN-31): the silent retry in `PrismaThrottlerStorage.increment()` is logged at `debug`.

Out of scope (stay open): EN-22 (needs rewording: production exists now), EN-23 (conditional), EN-24 (needs retention decision), EN-32 (needs traffic data), EN-39 (accepted design).

## Tasks

| ID  | Specs | Route  | Status                 | Commit                 |
| --- | ----- | ------ | ---------------------- | ---------------------- |
| T1  | S1-S4 | inline | done (merged)          | PR #496, merge fbe591a |
| T2  | S5-S7 | inline | done (PR #497 planned) | see L12                |

## Log

- **L1** (2026-11-29, user): "vamos entonces con el G1 de mejoras" — then, on the proposed two-PR scope (PR 1 behavior EN-12/5/36/40/37 with spec edit; PR 2 cleanup EN-9/21/25/27/31; EN-22/23/24/32/39 out): "adelante".
- L2: decision: S1 covers both counter families (the email limiter's 500 is already specified; leaving it at 500 while the client-key storage returns 503 would be inconsistent). Retry-After for 503 is a fixed 30 s. Refresh and password-reset throttlers share the storage but keep their 500 (out of scope). Web needs no change: LoginPage already shows "server cannot be reached" for any 5xx (EN-175).
- L3: decision: S3 timeout bounds the request latency only; the pending query keeps its pool connection until it returns (a statement timeout would be needed to release it).
- L4: T1 evidence. RED observed before each fix: client-key (6 failing), storage adapter (2), email-limit e2e 503 cases (3), guard timeout/warn (2); EN-37 pin checked by renaming the throttler to `login` (test failed, reverted). GREEN: API unit 2038/2038, e2e 691/691, integration 336/336, tsc and lint clean. Spec edited: `openspec/specs/authentication/spec.md` (client key forms, 503 on store outage for both limits). Also ADR-011 item 9 note and README. Registers: EN-5/12/36/37/40 to Done (#496); new EN-257 (503 on refresh/password-reset routes).
- L5: shared-code note: `toClientKey` also keys the refresh and password-reset limits; the spec defines one client key for all of them, so the NAT64/IPv4-compatible change applies there too (intended). The storage error type changed for those routes but their answer stays 500 (pinned for refresh).
- L6: T1 commit f0d3b01. Gentle review (lineage review-ccb88e082d25da88, lenses risk, resilience, reliability) consent granted by the user, approved and acknowledged (authority burned); 6 advisory findings. Fixed in a follow-up commit: cap of 10 advisory block reads in flight (R1/R4 pool amplification), "no row" back to a plain 500 (R4-no-row-as-outage), lazy promises in the limiter error test (R3). Registered: EN-258 (classify outage vs deterministic store fault, R4-blanket-store-wrap), EN-259 (suppressed warn count lost, R3).
- L7: second Gentle review (lineage review-a1cac0e3b3c3754c, commit 445def7, four lenses) consent granted by the user, approved and acknowledged. Advisory findings fixed in a third commit: a synchronous `getBlock` throw no longer leaks a cap slot; a skip past the cap is an early return logged at debug, not a failed-read warning; the cap test covers the reject path and uses the exported `MAX_BLOCK_READS_IN_FLIGHT`. Sizing the cap against the pool (per process) is addressed by the separate skip label; no register entry.
- L8: third Gentle review (lineage review-9fa86255afc45456, commit 699ced9, lenses risk, resilience, reliability) consent granted by the user, approved and acknowledged. Its findings (hung store silent once the cap is full; unthrottled debug line) registered as EN-260 instead of another correction round. Next: fresh-reviewer before push, with the user's OK.
- L9: fourth Gentle review over the combined follow-ups (f0d3b01..93e507a, lineage review-894917cc61fb4171) consent granted by the user, approved and acknowledged; one suggestion (keep the cap check and increment together), left for the fresh review rather than another round.
- L10: fresh-reviewer (Opus, worktree, head 93e507a): APPROVE, no blockers, 13/13 mutation probes caught. Applied: W-1 spec wording for the IPv4-compatible exception (embedded address starting with 0.0), W-2 spec exception to the larger Retry-After when the email block read fails, times out or is capped, W-3 stale EN-7 clause; S-1 added to EN-257 (misleading log label on refresh/password-reset); S-2 EN-37 resolution wording. Docs only, no code change.
- L11: fifth Gentle review over f0d3b01..2f18de1 (lineage review-33144ffa4225dc38) consent granted by the user, approved and acknowledged; it repeated two known suggestions (EN-260; cap check and increment in one helper, taken into T2). Scoped pre-merge fresh review of 2f18de1: APPROVE; W-1 was this missing log entry, S-1 ("per API instance" in the spec) applied in T2. PR #496 merged as fbe591a on 2026-11-29 with the user's OK.
- L12: T2 on `login-throttle-g1/02-cleanup`. EN-9/EN-21: `PrismaThrottlerStorage.increment` computes the window and block ends once in an `anchor` CTE and names the shared `new_window` predicate in one row sub-select; comment states the `<=` vs `<` boundary and the limit-below-1 case. EN-25: same shape in `PrismaLoginFailureLimiter.recordFailure`. EN-27: `LoginEmailRateLimitConfig` declared next to the port, re-exported by the config. EN-31: the retry in `increment()` logs at debug (RED seen: 1 failing). Plus the guard's `startBlockRead` keeps the cap check and increment together. Behavior unchanged: storage, limiter, login-rate-limit and login-email-limit integration suites pass in band (24 + 27).
- L13: T2 Gentle review (lineage review-8b64f2a8a1101950, risk and reliability) consent granted by the user, approved and acknowledged. Fresh review (Opus, worktree, head dafe2dc, real Postgres): APPROVE; SQL probes caught except boundary/unreachable ones and the sliding-window mutation, which survive on `main` too. Applied: W-1 EN-9 resolution wording; W-2 registered as EN-261 (fixed window not pinned); S-1 config import moved to the top.
