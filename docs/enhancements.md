# Enhancements

Register of optional improvements to SF-Manager: things that would make the
system better but that nothing currently requires. Known defects, gaps, and
shortcuts live in [technical-debt.md](technical-debt.md); new product
behavior belongs in `docs/requirements/functional-requirements.md`.

## How to use this file

- Each item has a stable ID (`EN-<n>`). IDs are never reused or renumbered.
- New items go at the end of **Open** with the next free number. Include the
  area, the evidence (file path or source review), and the origin.
- Typical sources: non-blocking suggestions from fresh-context reviews and
  RDD reviews (older items also came from `sdd-verify` and `sdd-archive`
  follow-ups).
- When an item is done, move it to **Done** with the change name and PR
  numbers. If it is dropped, move it to **Done** marked "dropped" with a
  one-line reason.
- If an item turns out to fix a real gap, add it to
  [technical-debt.md](technical-debt.md) with the next free `TD-<n>` and
  "(ex EN-<n>)", and move the EN item to **Done** marked "moved to TD-<n>".

## Open

- **EN-1** (web tests): Assert that no `<caption>` renders in the loading and
  error states of the table pages. Today only the CommunitiesList empty state
  is asserted; the other states are browser-verified only. Origin:
  `table-accessibility` RDD review and `sdd-verify`, 2026-10-09.
- **EN-2** (web tests): Assert that each `<caption>` is the table's first
  child, as `web-table-accessibility` requires. It is browser-verified only.
  Origin: `table-accessibility` RDD review, 2026-10-09.
- **EN-3** (web tests): Test that captions follow the active language on the
  grouped pages (ReviewTemplatesList, ChecklistQuestionsList). Today only
  ReviewSchedule has a non-English caption test. Origin:
  `table-accessibility` RDD review and `sdd-verify`, 2026-10-09.
- **EN-4** (specs): Reword the two scenarios in
  `openspec/specs/web-table-accessibility/spec.md` that compare against the
  state "before this change" ("Pages with no table are unchanged" and "No new
  strings"). In a living spec they cannot be checked. For example, state that
  each caption uses the same translation key as its heading. Origin:
  `table-accessibility` archive RDD review, 2026-10-09.
- **EN-7** (api tests): Close the client-key and guard test gaps. Add rows for
  `1::`, `1:2:3:4:5:6:7::`, `::2:3:4:5:6:7:8`, uppercase hex, and an IPv4 with
  a zone id (`1.2.3.4%x` is accepted as IPv4). (The IPv4-compatible
  `::a.b.c.d` form is pinned since EN-5.) The guard "shared key" unit test
  also passes on the base `ThrottlerGuard`; pin the sha256 of
  `AuthController-login-default-unresolved` so it fails on the base guard.
  Evidence: `apps/api/src/modules/auth/presentation/guards/client-key.spec.ts`;
  `apps/api/src/modules/auth/presentation/guards/login-throttler.guard.spec.ts`.
  Origin: `login-rate-limit-hardening` reviews and `sdd-verify`, 2026-10-12.
- **EN-8** (docs): Note in the README that a `TRUST_PROXY` larger than the real
  proxy count makes the client-controlled leftmost `X-Forwarded-For` entry the
  key, even with no proxy chain at all. Evidence: `README.md` (`TRUST_PROXY`
  section). Origin: `login-rate-limit-hardening` reviews, 2026-10-12.
- **EN-10** (api tests): Close the adapter and integration test gaps. No case
  uses `ttl != blockDuration` (60 s/1 s and 1 s/60 s); the 1000 ms windows
  could flake on slow CI (widen to about 3000 ms); no app-level
  window-elapsed test runs over Postgres. Evidence:
  `apps/api/src/modules/auth/infrastructure/persistence/prisma-throttler-storage.adapter.integration.spec.ts`;
  `apps/api/test/login-rate-limit.integration.spec.ts`;
  `login-rate-limit-hardening` verify-report S-1. Origin:
  `login-rate-limit-hardening` reviews and `sdd-verify`, 2026-10-12.
- **EN-11** (test harness): Tidy the rate-limit test harness. Extract a shared
  e2e helper for the `ThrottlerStorage` override plus the `PrismaService` mock
  (duplicated in 13 e2e chains and unexplained at the call sites). The
  integration spec keeps its apps open until `afterAll`. The fail-closed test
  should assert the storage spy was called and that the 500 body leaks no
  storage details. The comment in `rate-limit-env.setup.ts` is in future tense.
  Evidence: `apps/api/test/login-rate-limit.integration.spec.ts`;
  `apps/api/test/login-rate-limit.e2e-spec.ts`;
  `apps/api/test/test-database/rate-limit-env.setup.ts`. Origin:
  `login-rate-limit-hardening` PR 3 RDD review, 2026-10-12.
- **EN-13** (api tests): Prove at boot level that an invalid `TRUST_PROXY`
  stops the app before it serves requests. Today only the parser is
  unit-tested (`trust-proxy.spec.ts`); that `main.ts` calls it before
  `listen` is checked by reading the code only, so a reorder would go
  unnoticed. Evidence: `apps/api/src/main.ts`,
  `apps/api/src/shared/infrastructure/env/trust-proxy.spec.ts`. Origin:
  `login-rate-limit-hardening` archive RDD review, 2026-10-12.

- **EN-14** (web tests): Pin the defensive epoch advances. The
  `advanceSessionEpoch()` calls in `logout()` and in the unauthorized handler
  (`apps/web/src/auth/AuthProvider.tsx:117`, `:72`) have no test that fails
  without them, and the logout-only stale test
  (`apps/web/src/auth/AuthProvider.test.tsx:312`) passes even without the
  fix, because the `userRef` null check already covers it. Either find an
  observable case or accept them as documented defensive code. Origin:
  `stale-401-session-guard` tasks C.5/C.6 and `sdd-verify`, 2026-10-13.
- **EN-15** (web tests): Pin the ordering in `login()`: the epoch advance
  must run before `response.json()` and `updateUser`
  (`apps/web/src/auth/AuthProvider.tsx:100`). The re-login stale test
  (`apps/web/src/auth/AuthProvider.test.tsx:287-310`) does not fail if the
  advance moves after them. Origin: `stale-401-session-guard` `sdd-verify`,
  2026-10-13.
- **EN-16** (web tests): Tidy `AuthProvider.test.tsx`. The stale-401 tests
  repeat the same scaffold (`:287-363`; extract a helper), the stale-logout
  test title is ambiguous (`:335`; say it covers logout followed by a new
  login), and the comment "Any data call: the API answers 401" (`:173`)
  sits above the `options.data` branch instead of the default 401 response.
  Origin: `stale-401-session-guard` `sdd-verify`, 2026-10-13.
- **EN-17** (web tests): `apps/web/src/auth/session-ended-flow.test.tsx:15`
  stubs `fetch` with `vi.stubGlobal` but has no
  `afterEach(vi.unstubAllGlobals)`, unlike the repo convention (for example
  `apps/web/src/components/LanguageSelector.test.tsx:9`). Origin:
  `stale-401-session-guard` `sdd-verify`, 2026-10-13.
- **EN-18** (specs): Tidy the authentication spec and the archived design.
  In `openspec/specs/authentication/spec.md`, "Session ends mid-session" and
  "Current-session 401 ends the session and redirects" are near-duplicates,
  as are "Mid-session 401" and "Current-session 401 still shows the notice";
  merge or differentiate them. The Open Questions in
  `openspec/changes/archive/2026-10-13-stale-401-session-guard/design.md:254`
  are stale (both were settled in `sdd-tasks`/`sdd-design`). Origin:
  `stale-401-session-guard` `sdd-verify`, 2026-10-13.
- **EN-19** (web): The mount-time `/auth/me` restore does not advance the
  session epoch. It is unreachable as a problem today because
  `ProtectedRoute` renders no `apiFetch` caller while loading (see the
  ADR-011 2026-10-06 addendum, item 6). Revisit if a caller can run before
  the restore completes. Origin: `stale-401-session-guard` design, 2026-10-13.
- **EN-20** (api tests): Login-throttle cleanup test gaps in
  `apps/api/src/modules/auth/infrastructure/persistence/prisma-throttler-storage.adapter.integration.spec.ts`.
  The statement-timeout test only shows the timeout does not leak onto
  pooled connections; nothing proves the 500 ms bound applies to the cleanup
  `DELETE` or that a timeout is logged and the login still succeeds at
  integration level (the unit spec covers the logging). The "deletes fully
  expired rows even when more than 100 still-blocked rows have an ended
  window" test empties the
  whole table first, which couples it to other tests in the suite. The
  index test runs `EXPLAIN` on a copy of the cleanup SQL rather than the
  adapter's statement, so it would not notice the predicate drifting. The
  no-leak test relies on the pool reusing the cleanup's connection among a
  few parallel queries, which is likely but not guaranteed. The one-retry
  path in `increment()` is covered by unit tests only, and one seed helper
  still writes an explicit `expiresAt` that the trigger overwrites. Origin:
  `td-35-throttle-db-load` native review, 2026-10-13.
- **EN-24** (api, web): Persist blocked logins in a DB audit table, beyond the
  single `warn` log the adapter writes on the block transition (keyed hash
  only, no email). It would let an admin see which accounts are under attack.
  The hashed-email enumeration it used to wait on is solved: EN-6 made the
  stored and logged key an HMAC under `THROTTLE_KEY_SECRET` (#408). That
  also means a row holding only the key cannot list the targeted accounts (it
  can only confirm a guessed email, and only with the secret), so the
  open decision is whether the table stores the account's identity (email
  or user id, which is personal data) and for how long, with an automatic
  purge after that period. It would be a new slice: table and migration,
  purge job, an admin permission, an endpoint and a minimal admin page, and
  a spec change. Nothing requires it yet (2026-11-29: production holds no
  real users); revisit when real users are in production and an admin needs
  to see targeted accounts. Evidence:
  `apps/api/src/modules/auth/infrastructure/persistence/prisma-login-failure-limiter.adapter.ts`.
  Origin: `login-account-lockout` proposal, 2026-10-13.
- **EN-28** (api tests): The in-memory limiter's unit spec does not cover the
  re-block that follows an expired block when `maxFailures` is 1. The adapter
  integration spec covers that path against Postgres; a matching unit case
  in `in-memory-login-failure-limiter.spec.ts` would prove the fake keeps
  matching the SQL adapter that later e2e suites stand in for. Origin:
  `login-account-lockout` native review of PR 1/4 (#214), 2026-10-14.
- **EN-29** (api tests): The in-memory `LOGIN_FAILURE_LIMITER` override (five
  lines plus three imports) is copied into 13 e2e suites under
  `apps/api/test/*.e2e-spec.ts`, next to the `ThrottlerStorage` override. A
  shared test helper that applies both overrides to a `TestingModuleBuilder`
  would keep the wiring in one place and make the next limiter change a
  one-file edit. Related to EN-11. Origin: `login-account-lockout` fresh review
  of PR 2/4 (#215), 2026-10-14.
- **EN-30** (api tests): In
  `apps/api/src/modules/auth/application/use-cases/login.use-case.spec.ts`, the
  parity test's `verifyAgainstDummy` mock records the same `'verify'` label as
  the real `verify`, so the call-sequence comparison treats the two hasher
  calls as one step on purpose. Add a comment saying so, so nobody reads it as
  a gap. Origin: `login-account-lockout` fresh review of PR 2/4 (#215),
  2026-10-14.
- **EN-32** (api): `LoginUseCase` calls `limiter.reset(email)` on every
  successful login, which is a database `DELETE` even when the email has no
  counter row. Skipping it (for example by reading the block state first, or
  by having `reset` report whether a row existed) would save one write per
  login, at the price of an extra read or a wider port. Decide with real
  traffic numbers. Evidence:
  `apps/api/src/modules/auth/application/use-cases/login.use-case.ts`. Origin:
  `login-account-lockout` fresh review of PR 2/4 (#215), 2026-10-14.
- **EN-33** (api tests): The "same 429 as per-client-key" case in
  `apps/api/test/login-email-limit.e2e-spec.ts` compares only the bodies and
  the content type. Assert the headers too, for example that the email 429
  carries no `X-RateLimit-*` header the client-key 429 lacks, so a future
  header cannot reveal which limit fired. Origin: `login-account-lockout` fresh
  review of PR 2/4 (#215), 2026-10-14.
- **EN-34** (api tests): The combined `Retry-After` is proven with the in-memory
  limiter (e2e) and a mocked limiter (guard unit spec) only. An integration case
  against the real `PrismaLoginFailureLimiter` in
  `apps/api/test/login-email-limit.integration.spec.ts` (client key blocked and
  email blocked longer, expect the email's wait) would prove the guard's read
  against Postgres. The design called this check optional. Origin:
  `login-account-lockout` PR 3/4, 2026-10-14.
- **EN-35** (api tests): The both-limits case in
  `apps/api/test/login-email-limit.e2e-spec.ts` (around line 294) does not pin
  that the 4th request was rejected by the client-key guard. If the 10 s window
  expires on a slow CI run, the use case answers 429 with the email's wait and
  the assertions still pass. The guard unit spec covers the branch
  deterministically. Fix by asserting something only the guard path produces,
  or by using a longer window. Origin: `login-account-lockout` PR 3/4 review,
  2026-10-14.
- **EN-38** (api tests): The client-key-only case in
  `apps/api/test/login-email-limit.e2e-spec.ts` (around line 309) needs four
  sequential requests inside one 10 s fixed window. On a very slow runner the
  window can roll over and the 4th request gets 401 instead of 429 (a
  timing-dependent failure, not a false pass). A longer window would make it
  deterministic. Origin: `login-account-lockout` PR 3/4 review, 2026-10-14.
- **EN-39** (api): A client already blocked by its client key can learn, at no
  cost, whether any email is currently blocked: `LoginThrottlerGuard` raises
  `Retry-After` above the client-key value when the email block is longer, and
  the probe records no failure and evaluates no credentials. It does not
  reveal whether an account exists (unknown emails are counted the same way),
  and the email-only 429 already exposes block state to unblocked clients, so
  the extra signal is small and matches the accepted design. Revisit only if
  block state becomes sensitive. Evidence:
  `apps/api/src/modules/auth/presentation/guards/login-throttler.guard.ts`.
  Origin: `login-account-lockout` PR 3/4 review, 2026-10-14.
- **EN-41** (api tests): `login-throttler.guard.spec.ts` has two diverging
  `ExecutionContext` fakes: `rejectWith` builds its own stub (handler, class,
  `switchToHttp`) instead of extending the existing `contextFor` helper with a
  response. A later change to what the guard reads from the context must be
  made in both. Origin: `login-account-lockout` PR 3/4 review, 2026-10-14.
- **EN-42** (api tests): No test boots `AppModule` with an invalid
  `LOGIN_EMAIL_RATE_LIMIT_*` value to prove the factory in
  `apps/api/src/modules/auth/auth.module.ts` (~line 105) throws at startup. The
  "Invalid configuration rejected at startup" scenario is proven only by the
  config unit spec. Origin: `login-account-lockout` sdd-verify, 2026-10-14.
- **EN-43** (tooling): With `endOfLine: "auto"` (needed for CRLF working
  trees on Windows), the CI `Format` step no longer checks line endings, so
  a CRLF file committed from a tree without `core.autocrlf` would pass. Today
  the whole index is LF. A `.gitattributes` with `* text=auto eol=lf` would
  keep line endings enforced. Origin: `td-33-prettier-enforced` PR 1 review,
  2026-10-14.
- **EN-44** (docs): In ADR-011 Decision 3, "The single port keeps a fully
  dynamic, DB-backed permission system..." follows a note that names a second
  port (`ManagerCapabilityChecker`), so a reader may think the text
  contradicts itself about how many authorization ports exist. Say which port
  is meant, e.g. "The single `PermissionChecker` port keeps...". Evidence:
  `docs/adr/ADR-011-expanded-roles-and-auth-architecture.md:81-83`. Origin:
  `td-10-adr-011-decision-3-pointer` (#225) native review, findings
  `R2-single-port-wording` and `R3-001`, 2026-10-15.
- **EN-47** (api tests): The TD-24 live grant/revoke e2e seeds a MANAGER into
  the shared `built.userRepository` of its describe block and does not undo
  the grant in a `finally`, so a failure between the grant and the revoke
  leaves a granted manager behind. No test in that block lists users, and its
  sibling granted-manager tests already seed without cleanup, so nothing fails
  today. Wrap the grant/revoke in `try/finally` or give the test its own app,
  as the W1 test does. Evidence: `apps/api/test/review-history.e2e-spec.ts`
  (test "a live grant and revoke change what the same MANAGER session sees on
  the very next request"). Origin: `td-24-manager-capability-e2e` (#232) native
  review, finding `R3-001`, 2026-10-16.
- **EN-48** (api tests): The TD-16 review schedule exemption accepts any
  non-lowercase character after `review-schedule` / `ReviewSchedule`, so a
  future `review-schedule-reminders.ts` or `ReviewScheduleExport.tsx` would skip
  the forbidden-term scan. That is the accepted cost of a naming convention, but
  the table-driven test does not pin it: add rows for a hyphen continuation,
  mixed case (`reviewSchedule.ts`, `Review-Schedule`), and a schedule directory
  holding a non-matching file name. Evidence:
  `apps/api/test/review-session.e2e-spec.ts` (`isReviewScheduleFile` and its
  `it.each`). Origin: `td-16-schedule-guard-exemption` (#233) native review, findings
  `R3-001` and `R3-002`, 2026-10-16.
- **EN-49** (web build): `@sf-manager/validation` compiles to CommonJS
  (ADR-015), so Vite cannot tree-shake it and any page that imports one schema
  pulls in the whole package plus zod, a shared 358 kB chunk (login and every
  form page). An ESM build of the package (for example a dual CJS/ESM output)
  would let each page take only the schemas it uses. Evidence: `vite build`
  output (`dist-*.js`, 358 kB) on `td-8-route-code-splitting`, 2026-10-16.
  Origin: `td-8-route-code-splitting` (#234).
- **EN-50** (web tests): The TD-8 static-import guards in
  `apps/web/src/routes/authenticated-routes.test.ts` read source files from
  `process.cwd()`, so they only work when Vitest runs with `apps/web` as its
  working directory (the workspace scripts and CI do). Run from elsewhere they
  fail with ENOENT instead of checking the imports.
  `src/styles/check-app-nav-print-suppression.test.ts` (and, since EN-62,
  `src/styles/index-css-dialog.test.ts`) has the same limit and
  documents why `import.meta.url` does not work under jsdom. A shared helper
  resolving from the Vitest config root would fix both. Origin:
  `td-8-route-code-splitting` (#234) native review, finding `R3-002`, 2026-10-16.
- **EN-52** (web): react-router `RouterProvider` (8.5.1; `BrowserRouter` in
  7, before EN-129) wraps each navigation in `startTransition` (unless
  `useTransitions={false}`), so on in-app navigation
  React keeps the current page on screen while a lazy page chunk downloads.
  The TD-8 "Loading page…" fallback only shows on a full load; on a slow
  network a nav click looks idle until the chunk arrives. Add a pending
  indicator (for example from `useNavigation`/transition state) or opt out of
  transitions. Also, a protected deep link downloads the page chunk only after
  `/auth/me` resolves (`ProtectedRoute` renders `null` while loading), two
  requests in sequence. Evidence: `node_modules/react-router` 8.5.1
  `dist/development/lib/components.js` (`RouterProvider` `setState`, the
  `React.startTransition` branch); first seen in 7.18.2 `BrowserRouter`.
  Origin: `td-8-route-code-splitting` (#234) fresh-context review,
  2026-10-16; rechecked against 8.5.1 in Dependabot PR #349 fresh review,
  2026-11-09.
- **EN-53** (api tests): The use-case test "leaves status, reason, deadline,
  last date and order unchanged" for the TD-22 `inProgress` flag compares a
  run where every pair is flagged with one where none is, so a comparator that
  started sorting or tie-breaking on the flag would still pass. Flag exactly
  one pair, as the spec scenario says (the e2e test already does this at the
  HTTP level). Evidence:
  `apps/api/src/modules/review-schedule/application/use-cases/list-review-schedule.use-case.spec.ts`.
  Origin: `review-schedule-in-progress` (#235) native review, finding
  `R3-uniform-flag-order-test`, 2026-10-16.
- **EN-54** (api tests): No reader integration test covers an open
  `QUARTERLY`/`ANNUAL` draft on a template of another element type in the same
  community, so the element-type half of the draft fold is untested against
  Postgres. It cannot be written while `ElementType` has only `EXTINGUISHER`;
  add it with the second element type, next to the existing "Pairs are per
  element type" follow-up of `review-schedule`. Origin:
  `review-schedule-in-progress` (#235) native review, finding
  `R3-other-element-type-draft`, 2026-10-16.
- **EN-55** (api): For TD-22, `ReviewSchedulePrisma.reviewSession.groupBy`
  now accepts `status: 'completed' | 'draft'` (a draft-only overload is not
  assignable from `PrismaService`), so the compiler no longer stops q4 or q5
  from filtering on `'draft'`. Today drafts still cannot cover (their
  `completedAt` is null, and the coverage tests would fail), but the rule is
  no longer documented by the type. Add a comment at q4/q5 that the status
  must stay `'completed'`, and optionally a reader test with a completed
  covering session plus an open draft on the same pair asserting the coverage
  is unchanged. Evidence:
  `apps/api/src/modules/review-schedule/infrastructure/persistence/prisma-review-schedule.reader.ts`.
  Origin: `review-schedule-in-progress` (#235) fresh-context review, 2026-10-16.
- **EN-56** (specs): The `review-schedule-ui` scenario "Marker in the
  browser" relies on the dev seed holding an open draft and passes vacuously
  when that draft is not `QUARTERLY`/`ANNUAL`. On 2026-10-16 the dev database
  held no open draft at all, and the browser pass opened a `QUARTERLY` draft
  in Dev Seed Residences South by hand. Reword the scenario to open a
  `QUARTERLY` draft as a seeded technician, or pin the seed draft's
  frequency. Origin: `review-schedule-in-progress` (#236) archive native review,
  finding `R3-browser-scenario-conditional`, 2026-10-16.
- **EN-58** (web print): The `.label-print` print scope forces black only on
  `dt`/`dd`, while the review document scope also covers `th`, `td`, `code`
  and headings. The redesign's base styles give `th`, `td` and `code` token
  colors and fills that turn light in dark mode. The label page uses none of
  them today, but a future table or code element on it would print light text
  or a dark fill on a dark-mode OS. Extend the label override to the same
  element list. Evidence: `apps/web/src/index.css` print block. Origin:
  `ui-redesign-foundation` PR 1 native review, finding
  `R3-label-print-dark-colors`, 2026-10-16.
- **EN-59** (web tests): Pin the redesign's print rules with source-level
  tests like `apps/web/src/styles/index-css-print-credit.test.ts`. Today only
  a browser print pass covers them. PR 1: `main` back to block flow without
  width cap or padding, and the stacked `dl`/`dd` layout of labels and review
  documents. PR 2: `.sf-shell`/`.sf-main` as blocks and `.sf-main > main` back
  to `overflow: visible`, so a later screen rule placed after the print block
  cannot bring back print clipping. PR 3: `.sf-table-wrap` overflow visible,
  badges black with no fill, and the draft marker still dashed. Origin:
  `ui-redesign-foundation` native reviews, findings
  `R3-print-layout-reset-untested` (PR 1) and `R3-print-badge-untested`
  (PR 3), 2026-10-16.
- **EN-60** (web tests): The print guard
  (`apps/web/src/styles/check-app-nav-print-suppression.ts`) rejects a
  descendant rule after the chrome selector (`.app-nav .x { display: none }`)
  but still accepts an ancestor-qualified one (`.page .app-nav { display:
none }`) as hiding the nav or footer, although that only hides chrome inside
  `.page`. Today's CSS uses bare selectors, so nothing prints wrongly. Anchor
  the hidden-rule match to the start of a selector (start of the rule or after
  a comma) and add a fixture for the ancestor case. Origin:
  `ui-redesign-foundation` PR 2 native review, finding
  `R3-print-guard-left-descendant`, 2026-10-16.
- **EN-61** (web tests): The users list's `users-list-action-error` test id
  (and, since their restyles, the communities list's
  `communities-list-action-error` and the checklist questions list's
  `checklist-question-list-delete-error`) now sits on the `sf-alert` container,
  whose text content also includes the `aria-hidden` "!" icon. The current
  assertion is a substring match, so it passes, but an exact text match
  would fail. Move the message assertion to
  the alert's `<p>`, or assert the accessible text. Evidence:
  `apps/web/src/pages/UsersListPage.tsx` action error block (the communities
  and checklist questions tests already assert the message on the alert's
  `<p>`; no e2e test reads these ids). Origin:
  `ui-restyle-users` PR 1 native review, finding `R3-alert-textcontent`,
  2026-10-17.
- **EN-64** (web tests): The restyled list pages check the loading, empty
  and error states in one test that renders and unmounts the page three
  times (`UsersListPage.test.tsx`, `CommunitiesListPage.test.tsx`,
  `MaintenanceCompaniesListPage.test.tsx`, and since their restyles the
  review templates, checklist questions, review history and review sessions
  lists: "puts the heading in a page header and the loading, empty and error
  messages in empty-state boxes"). A failure in the first state hides the
  other two.
  Split it into one test per state (or `it.each`) on all of these pages
  together, keeping them consistent. Origin:
  `ui-restyle-maintenance-companies` PR 1 fresh review, 2026-10-17.
- **EN-65** (web): The review templates list picks the version cell's class
  with `version === null` but its text with `version ?? noVersion`. The API
  type is `number | null`, so they agree today; an `undefined` version would
  show "no version" in the `sf-data` monospace style. Use one nullish check
  (`version == null`) for both if the contract ever loosens. Evidence:
  `apps/web/src/pages/ReviewTemplatesListPage.tsx` version cell. Origin:
  `ui-restyle-review-templates` PR 1 native review, finding
  `R3-version-null-check-mismatch`, 2026-10-17.
- **EN-66** (web tests): The TD-8 lazy-page tests in
  `apps/web/src/layout/AppLayout.test.tsx` delay `/auth/me` with a 50 ms
  `setTimeout` that is never cleared. Every test awaits the nav, so the timer
  has always fired before a passing test ends, and the file uses no fake
  timers. A test that fails early, or a future one that switches to fake
  timers, could leave the response pending after unmount. Clear the timers in
  `afterEach` (or note that the block needs real timers) if either happens.
  Origin: `td-38-lazy-page-test-race` PR 1 native review, finding
  `R3-pending-timer-teardown`, 2026-10-17.
- **EN-67** (web tests): `ConfirmDialog` puts Cancel before the confirm
  button so the native modal's initial focus lands on Cancel, not on a
  danger action. The tests pin only the DOM order: jsdom's `showModal` is a
  polyfill (`apps/web/src/test/setup.ts`) that does not move focus, so
  `document.activeElement` after opening proves nothing there. It was checked
  by hand in Chrome. Cover it with a real-browser test (Playwright) if the
  web E2E suite grows one. Origin: `en-62-confirm-dialog-restyle` PR 1
  native review, finding `R3-cancel-initial-focus-unproved`, 2026-10-17.
- **EN-214** (delivery tests): the `Deploy` workflow's glue around
  `deploy/resolve-commit.sh` (stderr captured in `resolve.err`, lines
  joined with spaces into one `::error::` annotation, `exit 1`) has no
  automated test; it was checked by hand with an input holding a newline
  and `::warning::`. A test that runs that step body would prove the
  one-line annotation. Origin: `en-185-ci-deploy` Gentle review R3-001,
  2026-11-20.
- **EN-219** (delivery tests): two robustness gaps in
  `deploy/test-deploy.sh`. The closed-output case relies on `true` having
  exited before the slow fake pull fails a second later; on a loaded runner
  the reader may still be open and the case would pass without exercising
  SIGPIPE. A reader closed before the deploy starts (a FIFO, or a fake
  docker that waits for the reader to be gone) would make it deterministic.
  Also, the by-hand and closed-output cases copy `run()`'s environment
  setup inline; a shared helper would keep the three in sync. Origin:
  `en-185-ci-deploy` Gentle review R3-001 and R2-003, 2026-11-20.
- **EN-218** (delivery diagnostics): `deploy/resolve-commit.sh` reports
  any non-zero exit of `git merge-base --is-ancestor` as "is not on main",
  but exit 128 is a git error (for example a missing or shallow
  `origin/main`), so the refusal reason can mislead. The refusal itself is
  right. Tell exit 1 apart from other codes, or let git's stderr through.
  Origin: `en-185-ci-deploy` Gentle review R3-001, 2026-11-20.
- **EN-217** (delivery resilience): when a cancelled run only closes the
  SSH session's pipes (no hangup signal), `deploy/deploy.sh` keeps going.
  The pull runs with SIGPIPE ignored, so it can still succeed; the script
  then edits `prod.env` and runs `up -d` with SIGPIPE back at its default,
  and `up` can die on its next progress write while it recreates
  containers. Routing docker's output to a log file on the server (and
  printing it afterwards with `say`) would let a cancelled deploy either
  finish or stop cleanly. Until then, README "Deploying from CI" says how
  to check the server and redeploy after a cancelled run. Origin:
  `en-185-ci-deploy` Gentle review R3-001, 2026-11-20.
- **EN-216** (delivery tests): no test in `deploy/test-deploy.sh` covers
  the trap reset in `restore` or `trap - HUP INT TERM PIPE` after the pull
  in `deploy/deploy.sh`; deleting both still passes the suite. Without the
  second, a signal during `up -d` would restore the previous checkout while
  `prod.env` and the stack already run the new tag. A fake-docker case that
  sends TERM during `up` and asserts the checkout stays on the new commit
  would pin it. A signal between the checkout and the trap install (a few
  milliseconds) can also still leave the checkout on the new commit.
  Origin: `en-185-ci-deploy` scoped fresh review W-2 and N-4, 2026-11-20.
- **EN-215** (delivery readability): in `deploy/deploy.sh`, the comment on
  why the pull runs before `prod.env` names the new tag sits above the
  `say` and `restore` helpers, about 20 lines before the pull it explains.
  Move it next to the pull. Origin: `en-185-ci-deploy` Gentle review
  R2-001, 2026-11-20.
- **EN-213** (delivery): `publish-platform` rebuilds the images instead of
  pushing the ones `ci` smoke-tested, so the pushed bytes can differ
  (unpinned `apt-get` and npm registry state), and the deploy workflow
  (EN-185) deploys the pushed ones. Origin: split from EN-185 in
  `en-185-ci-deploy`, 2026-11-20 (first noted in EN-185, split from EN-91).
- **EN-186** (delivery): nothing tests that the documented start command
  refuses to run an unpublished image. `deploy/smoke-test.sh` builds the
  images with `up -d --build`, so neither the "Image not published" scenario
  (pull fails, `up -d --no-build` exits non-zero) nor the rule that CI never
  publishes the `local` tag has a check. A CI step could pull an unknown
  `sha-` tag and run `up -d --no-build` against it, expecting both to fail.
  The README's later `run` commands (seed, restore, off-site copy) do not
  pass `--no-build`, so a pruned image would be built on the server; adding
  it there belongs to the same item. Origin: native review advisory R3 in `en-91-registry-deploy`, 2026-11-13.
- **EN-187** (delivery tests): the smoke test's "API that cannot start"
  case matches Compose's wording exactly
  (`container sf-manager-smoke-api-1 is unhealthy` or `... exited`), and it
  fails when `compose ps -a web` errors. Both hold with the Compose on the
  CI runner and on Docker Desktop (v5.7.0), but another Compose release
  could word the error differently (for example
  `container for service "api" ...`) or error on `ps` for a service with no
  containers, which would fail the smoke test falsely. Revisit if CI
  changes its Compose. Smaller points in the same case: it bounds `up -d`
  with the external `timeout`, missing on stock macOS (exit 127 then reads
  as "failed without naming the API"); that call repeats the `compose()`
  helper's arguments, since `timeout` cannot run a shell function; 300 is
  written in both the bound and the message; and its temp file, like the
  others, is created before the cleanup trap. The "Database unreachable"
  scenario of "API health in the stack" has no automated check (verified by
  hand: the probe exits 1 with Postgres stopped); the smoke test could stop
  Postgres and wait for `unhealthy`. Origin: native review advisories and
  the fresh review in `en-92-healthchecks`, 2026-11-13.
- **EN-108** (delivery): every green push to `main` adds a new version of
  `ghcr.io/bcnsynergy/sf-manager-api` (about 950 MB since EN-93) and
  `sf-manager-web` to GitHub Container Registry, and nothing removes old
  ones. Free for public packages, but the list grows without bound. Add a
  retention rule, for example keep the last N `sha-*` versions. Origin:
  `en-91-ci-images`, 2026-10-26.
- **EN-188** (operations): the production check (EN-92) alerts only when a
  scheduled run fails, so monitoring that stops running alerts nobody:
  GitHub disables the schedule after 60 days without repository activity,
  and a disabled or skipped schedule sends no email. The README asks for an
  occasional look at recent runs. A dead-man's switch (the check pings an
  external heartbeat service on success, which alerts when the pings stop)
  or a second alert recipient would close it. Evidence:
  `.github/workflows/production-check.yml`. Origin: `en-92-monitoring`
  native review (R4-silent-monitor-stop), 2026-11-14.
- **EN-189** (operations): `deploy/check-production.sh` runs
  `openssl s_client` without a bound where `timeout` is missing (stock
  macOS), so a manual run against a port that drops packets hangs until
  Ctrl-C instead of failing; a background `kill` watchdog would bound it
  everywhere. No test covers that branch (the Docker client always has
  `timeout`); running the check with a `PATH` that hides `timeout` would.
  The scheduled workflow is unaffected (the runner has `timeout`). The
  probe also reads awkwardly: `! command -v timeout ... || limit=...` is a
  double negative (a plain `if` says it directly), and the unquoted
  `$limit` relies on a shellcheck suppression. Origin: `en-92-monitoring`
  native reviews (R4-001, R3-001, R4-unbounded-s-client,
  R3-untested-no-timeout-branch, R2-negated-or-idiom), 2026-11-14.
- **EN-190** (operations tests): `deploy/test-check-production.sh` matches
  the check's exact messages (`attempt 2/2 failed: HTTP 000`,
  `certificate ok`, ...), so rewording them breaks the test. Its
  untrusted-certificate case trusts the 13-day certificate as a foreign CA
  with no comment saying so; changing the threshold fixtures could change
  what it tests (a dedicated "other CA" fixture would not). Origin:
  `en-92-monitoring` native reviews (R3-002, R2-untrusted-ca-reuse),
  2026-11-14.
- **EN-191** (operations tests): no case pins `failed=1` in the check's
  "could not read the certificate" branch on its own: a site whose
  certificate cannot be read also fails the health check (same host), so
  the site-down case only asserts the message. Origin: `en-92-monitoring`
  fresh review (W-2), 2026-11-14.
- **EN-192** (operations tests): the test's Alpine client image is pinned by
  digest inside `deploy/test-check-production.sh`, where no Dependabot
  ecosystem updates it (like EN-107's CI service image), so it drifts until
  someone bumps it by hand. Origin: `en-92-monitoring` fresh review (S-1),
  2026-11-14.
- **EN-99** (web tests): since `print-check-cascade`, `checkAppNavPrintSuppression`
  parses with `postcss`, which rejects stylesheets the old scan accepted: an
  unclosed non-print rule, comment or string at the end of the file fails
  with "The stylesheet could not be parsed: ...". It errs on the safe side,
  and the message gives no line or column; add `error.line:column`.
  Origin: `print-check-cascade` pre-push verification, 2026-10-25.
- **EN-100** (web tests): the check's specificity tokenizer overcounts in
  rare shapes, on the safe side: an escape followed by an identifier counts
  an extra type (`.sm\:flex` scores [0,1,1]), and arguments nested more
  than one level deep are not matched (`:where(:is(:not(#a))) .app-nav`
  scores [1,1,0]). `:nth-child(... of S)` undercounts, with no reachable
  unsafe shape found. Origin: `print-check-cascade` pre-push verification,
  2026-10-25.
- **EN-101** (web tests): the check does not model cascade layers. A
  layered `!important` show (`@layer a { .app-nav { display: flex !important } }`)
  beats an unlayered `!important` print hide, yet the check passes. True
  before `print-check-cascade` as well; `index.css` has no `@layer`.
  Origin: `print-check-cascade` pre-push verification, 2026-10-25.
- **EN-102** (web tests): the check does not see shows that reach the
  chrome without naming its class as a class: an attribute selector
  (`[class~="app-nav"]`), a universal rule (`* { display: block !important }`),
  or a double negation (`:not(:not(.app-nav))`, since the `:not` stripping
  is not parenthesis-aware). They pass although the chrome may print. True
  before `print-check-cascade` as well. Origin: `print-check-cascade`
  pre-push verification, 2026-10-25.
- **EN-103** (api tests): only `isApiDocsEnabled` is tested; nothing
  automated checks that `apps/api/src/main.ts` mounts Swagger only when it
  returns true, so a regression that mounts it unconditionally would pass CI.
  A bootstrap-level test (`/docs` 404 with `NODE_ENV=production`, 200 with
  `API_DOCS_ENABLED=true`) would cover the deployment spec's scenarios. The
  behaviour behind the real Caddy proxy was also not checked; a one-time
  `curl -i https://<SITE_ADDRESS>/api/docs` and `/api/docs-json` after the
  next deploy would confirm it. Origin: `td-40-api-docs` pre-merge review
  (#287), 2026-10-26.
- **EN-107** (delivery): after EN-95, CI's Postgres service image
  (`.github/workflows/ci.yml`, `image: postgres:18-alpine`) is still a
  floating tag, and no Dependabot ecosystem updates workflow service images,
  so integration tests can run on a different Postgres build than dev and
  production. One follow-up as well: confirm on Dependabot's first run that
  it lists both `docker-compose.yml` and `docker-compose.prod.yml`, opens
  one postgres PR for both, and whether grouped PRs keep the
  `build(deps)` prefix (GitHub's reference says a group's identifier sets
  their branch and title). How Dependabot PRs are reviewed (CLAUDE.md asked
  for a fresh review before every merge, and their titles do not follow
  `PR N/M`) was decided by `dependabot-review-rule` (PR #341): see the
  "Dependabot exception" in CLAUDE.md. Origin: `en-95-pin-base-images`
  pre-push review (#290), 2026-10-26.
- **EN-122** (API): `logoFileMissingError()` lives in
  `logo-file.interceptor.ts` and the controller imports it from there, so
  an error factory sits in the interceptor's file. Fine for two callers; a
  small `logo-errors.ts` in the same folder would be the cleaner home if a
  third one appears. Evidence:
  `apps/api/src/modules/organization-profile/presentation/`. Origin:
  `en-115-logo-interceptor` (PR #304) pre-push review, 2026-10-30.

- **EN-123** (deploy): `restore` copies the owner and mode of the archive's
  `./` entry to `/files`, and excludes `./.restore.partial` from it. Both
  assume the archive was made like the script's own (`tar -C /files .`).
  An archive built by hand without that root entry would set `/files` to
  root, mode 755, so the API could no longer write there, and one without
  the `./` prefix would keep a `.restore.partial` it holds. Checking for the
  root entry first would close it, if hand-made archives ever become a
  documented input. Evidence: `deploy/postgres-backup.sh` (`restore`).
  Origin: `en-117-restore-files` (PR #305) pre-push review recheck,
  2026-10-30.

- **EN-128** (web tests): tighten the TD-43 CSS tests in
  `apps/web/src/styles/index-css-print-status-region.test.ts`. The print
  reset check rejects a re-scope to `main >` but not to a descendant
  selector such as `.sf-main .sf-status-region:empty`; the grid rule check
  `/margin:\s*0/` would also accept `margin: 0 auto`. The grid rule covers
  only direct children of `.sf-form` and `.sf-panel` (noted in its CSS
  comment), so a StatusRegion nested deeper in a grid, or placed in another
  grid container, would double the gap again with no test failing; a
  rendered layout test would need Playwright (TD-32). Origin:
  `td-43-status-region-grid-gap` (PR #315) pre-merge review, 2026-10-31.

- **EN-130** (web tests): walk the EN-127 round trip in one router session.
  The spec scenario "Coming back shows the current logo" is pinned per
  component: each preview gets a fresh URL on mount and after an upload,
  with a mocked clock. No test renders the profile and the logo page under
  one router, uploads, goes back and checks the profile's preview URL
  changed. It was checked in the browser for PR #316. Origin:
  `en-127-logo-page` (PR #316) native review, 2026-11-01.

- **EN-132** (web): `App` creates its data router in a `useState`
  initializer, which `<StrictMode>` runs twice in development; the discarded
  router stays subscribed to `popstate`. Harmless (no loaders, never
  rendered, dev only). React Router's documented pattern is a module-level
  `createBrowserRouter(...)`; that would create a browser router whenever a
  test imports `App.tsx`, which is why it was not moved. Origin:
  `en-129-unsaved-changes-guard` pre-push review, 2026-11-01.

- **EN-133** (web): on the organization profile, a nav link clicked while
  a save is in flight opens the leave dialog; if the save then succeeds,
  the form is clean but the dialog stays open until the admin chooses
  (either choice still works). Polish: call `proceed()` when the form turns
  clean while blocked. Related: for one effect pass after a save resolves,
  `useBlocker` still holds the dirty check (it installs the new one in an
  effect), so a click in that window would still ask; the "after the edits
  were saved" test flushes effects first and no test pins the window.
  Origin: `en-129-unsaved-changes-guard` pre-push review, 2026-11-01; window
  note from the PR #317 native review.

- **EN-135** (web tests): the EN-129 leave guard is pinned for the back
  button but not for forward. Both are POP navigations through the same
  blocker, so the gap is small. Origin: `en-129-unsaved-changes-guard` (PR
  #317) pre-merge review, 2026-11-01.

- **EN-141** (web): two notes on the silent refresh (TD-5 PR 3/3 native
  review). `apiFetch` refreshes and retries on any 401 under the current
  session, auth routes included; today login and logout use raw `fetch`,
  so nothing is affected, but a future call that answers 401 for wrong
  credentials through `apiFetch` would rotate the refresh token and replay
  the request; exclude such paths if one appears. `refreshSession<T>()`
  casts the shared in-flight `Promise<unknown>` to `T` without checking it;
  `AuthProvider` relies on that assertion for `AuthUser`. Origin:
  `td-5-refresh-token-rotation` PR 3/3 native review, 2026-11-02.

- **EN-151** (ci): The "No test or seed helpers in API build" step matches
  `*/seeding/*` anywhere in `apps/api/dist`, not only the emitted
  `shared/seeding`. No production module is named `seeding` today, so it
  has no false positive, and `testing/` is matched the same broad way. If a
  production `seeding` module is ever added, anchor the pattern to
  `apps/api/dist/shared/seeding/*`. Origin: `en-150-build-guard-gaps`
  (PR #332) native review, 2026-11-04.
- **EN-153** (delivery): Dependabot reported "No update needed" for
  `node 24-bookworm-slim` and `caddy 2-alpine` on a manual run (2026-11-05,
  job "docker in /apps/api, /apps/web - Update #1683768849"), while the tags
  pointed to newer digests (`node` `01d566e8…`, `caddy` `f6228111…`) than
  the ones pinned on `main` (`55fb5f5a…`, `eb4d35b7…`), checked with
  `docker buildx imagetools inspect`. The same job warned "Skipping update
  group for 'base-images' as it does not match any allowed dependencies".
  The 2026-11-02 run did open digest PRs (#324, #325), which Dependabot
  closed as "no longer updatable" after a rebase request. Cause unknown.
  Check the next weekly run: if it again skips a digest that changed,
  investigate (for example the `base-images` group warning) or fall back to
  manual digest bumps. Until it is settled, the base images can fall behind
  without notice. Origin: Dependabot PR review (PR #340), 2026-11-05.
- **EN-154** (delivery): The npm entry in `.github/dependabot.yml` has no
  `open-pull-requests-limit`, so the default of 5 open PRs applies. One
  grouped minor/patch PR plus several individual majors can reach it, and
  Dependabot then holds back later updates without notice. If that happens,
  raise the limit or group majors too. Origin: `td-32-dependabot-npm-actions`
  (PR #344) fresh review, 2026-11-06.

- **EN-155** (delivery): The npm version that writes `package-lock.json` is
  not pinned in practice. Root `package.json` declares
  `"packageManager": "npm@10.8.2"`, but nothing enforces it (no corepack in
  CI or the Dockerfiles), Node 24 ships npm 11, and local development uses
  npm 11.17. Each npm version can rewrite some lock flags differently. The
  first example, the `@types/react-dom` entry flipping between `"dev": true`
  (Dependabot) and `"devOptional": true` (local npm 11.17), stopped once
  react-router 8.5 declared it an optional peer (Dependabot PR #349): both
  sides now write `"devOptional"`. The unpinned npm version that caused it
  remains. It has no effect today because CI and both Dockerfiles
  run `npm ci` without `--omit`. Update `packageManager` to the npm actually
  used and decide whether to enforce it (corepack, or an equivalent check).
  Origin: Dependabot PR #360 fresh review (W-1), 2026-11-07. Registered in
  PR #362.

- **EN-157** (api tests): `refresh-rate-limit.e2e-spec.ts` checks the refresh
  limit's `Retry-After` only with `toBeDefined()`. Unlike the login e2e
  (`toBe('1')`, `/^\d+$/`), nothing pins it as a plain number of seconds or
  checks its value, so a throttler upgrade that changed that header would
  pass every refresh test. Add a numeric check and the expected value.
  Pre-existing, not caused by the upgrade. Origin: `throttler-6-7` (PR #365)
  fresh review W-1, 2026-11-08.

- **EN-159** (api): `toLogoUploadSetupError` in
  `apps/api/src/modules/organization-profile/presentation/logo-file.interceptor.ts`
  turns every `UnsupportedMediaTypeException` from multer's interceptor into
  400 `LOGO_UPLOAD_INVALID`, not only the one `@nestjs/platform-express` 12
  raises for a multipart type other than form-data (message `Unsupported
content type`). Today that is the only 415 it raises, but a future one
  would be recoded silently. Match the message too, or say in the comment
  that every 415 is translated on purpose. Origin: `nest-12` (PR #370)
  Gentle AI readability and reliability reviews, 2026-11-08.

- **EN-160** (api tooling): The six Jest scripts in `apps/api/package.json`
  each repeat `node --experimental-vm-modules ../../node_modules/jest/bin/jest.js`,
  which depends on npm hoisting `jest` to the workspace root. Put the flag and
  the path in one place (one shared script, or `NODE_OPTIONS` through
  `cross-env`), so a hoisting change breaks one line, not six. Origin:
  `nest-12` (PR #370) Gentle AI readability review, 2026-11-08.

- **EN-165** (web): two notes on the "Cannot reach the server" retry
  (`session-restore-unavailable`). `AuthProvider`'s session check turns
  every unavailable cause (network error, 429, 5xx, unavailable refresh,
  unreadable 200) into the same flag and drops the error, so a malformed
  `/auth/me` answer cannot be told apart from an outage; log the status or
  error before setting it. And "Try again" reruns the whole check,
  refresh included: when the mount-time refresh consumed the token but
  timed out (the stalled-answer case in EN-142), the retry presents the
  spent cookie outside the grace window, revokes the family and ends on
  `/login`. A reload did the same before this change, so it is not a
  regression, but the retry makes it likelier. EN-142's idempotent replay
  would have fixed this and EN-142's stalled-answer case, and was dropped, so this half is an accepted
  limitation. Origin: `session-restore-unavailable` Gentle AI
  review (resilience lens), 2026-11-09.

- **EN-167** (web tests): the Web Locks fake in `apps/web/src/api/client.test.ts`
  (`installFakeLocks`) reports only the refresh lock as held and an empty
  `pending` list, so it never models a lock handoff between tabs on its own;
  the pending-only path is covered by one `mockResolvedValueOnce`. It also
  grants shared and exclusive requests one at a time and reports every hold
  as exclusive, so the release of all shared waiters together is never
  exercised. Make `query()` report queued `request` callers as pending with
  their mode, and grant shared requests together, so the sibling-call,
  handoff and shared-wait tests run against realistic snapshots. Origin:
  `en-142-wait-other-tab` Gentle AI review (reliability lens), 2026-11-09.

- **EN-168** (deploy tests): `deploy/test-offsite-copy.sh` creates its
  backup fixtures inside the rclone image it tests (`in_volume`, line 82,
  used at lines 96-99), so they
  belong to whatever user that image runs as. If a future rclone image ran
  as a non-root user, the test would still pass while production, whose
  `./backups` files are root-owned with mode 600, could no longer read them.
  Create the fixtures as root (`--user 0`) and run the script as the
  image's default user, or assert that the image runs as uid 0. Today's
  1.76.1 image runs as root, like 1.75.2 and 1.76.0. Origin: Dependabot PR #381
  (rclone 1.76.0) fresh review, 2026-11-09.
- **EN-169** (api tests): since uuid 14 (ESM-only, no `require` export),
  the api Jest runs load it only because every Jest script in
  `apps/api/package.json` (lines 20-27) passes `--experimental-vm-modules`.
  Without the flag, Jest 30 fails with "Must use import to load ES Module"
  on `uuid/dist-node/index.js`. Nothing records that dependency, so the flag
  could be removed as unused. Add a note next to the scripts or a test that
  fails with a clear message when the flag is missing. The built API is not
  affected: Node 24 loads uuid through `require(esm)`. Origin: Dependabot PR
  #385 (uuid 14.0.3) fresh review, 2026-11-10.
- **EN-170** (web tests): `@testing-library/jest-dom` 7.0.1
  (`types/vitest.d.ts`) augments vitest's `Assertion<T>` with one type
  parameter, while vitest 5 declares `Assertion` with two. With
  `--skipLibCheck false`, `tsc -p apps/web/tsconfig.app.json` reports TS2428
  three times (none on vitest 4, per the #386 review). It is masked by
  `skipLibCheck: true` in `apps/web/tsconfig.app.json` (line 9), and matcher
  typing is unaffected: per the #386 review, misspelled matchers and wrong
  arguments still fail the typecheck exactly as on vitest 4. Keep
  `skipLibCheck` on until a jest-dom release supports vitest 5 (upstream PR
  testing-library/jest-dom#742, "feat: support vitest 5"), then bump it and
  recheck. Origin: Dependabot PR #386 (vitest 5.1.0) fresh review,
  2026-11-10.
- **EN-172** (tooling): migrate to TypeScript 7 (the native compiler). Not
  possible as a plain bump today. TypeScript 7.0 "does not ship with an
  API" (TypeScript 7.0 release post), so the tools that import the compiler
  API cannot use it: `ts-jest` (peer `typescript >=4.3 <7` in 29.4.15),
  `ts-node`, `typescript-eslint` (peer `typescript >=4.8.4 <6.1.0` in
  8.72.1) and `@nestjs/cli` (12.0.12 depends on `typescript ~6.0.2`, so it
  would keep a nested TypeScript 6 and not compile with 7). It
  also turns options deprecated in 6.0 into errors: CI failed on
  `packages/validation/tsconfig.json` (`moduleResolution: "node"`, TS5108),
  and the api Jest configs (`apps/api/package.json`,
  `apps/api/test/jest-e2e.json`, `apps/api/test/jest-integration.json`) set
  `moduleResolution: "node"` and `ignoreDeprecations: "6.0"`, as
  `packages/validation/tsconfig.json` does. TypeScript 7 also stops
  `skipLibCheck` from hiding conflicting declarations, so EN-170 must be
  fixed first. The official interim path is npm aliases (`typescript` →
  `@typescript/typescript6`, TypeScript 7 as `@typescript/native`). Revisit
  when those tools support TypeScript 7 or its new 7.1 API. Dependabot was
  told to ignore TypeScript 7.x on PR #387, so it will next propose 8.x.
  Origin: Dependabot PR #387 (typescript 7.0.2), 2026-11-10.

- **EN-183** (delivery): since EN-93 the Prisma CLI is a production
  dependency of the API (migrations run at container start), so its
  transitive packages (Prisma Studio core, the Prisma dev server with
  pglite, `mysql2`, `find-my-way` and others) now count as production in
  `package-lock.json` and show up in `npm audit --omit=dev`. They were
  already in the image before EN-93, so exposure is unchanged, but triage
  should know they never run in the API. They are also most of the
  remaining 947 MB. A migrate-only runtime (for example running
  `migrate deploy` from a separate one-off image) would drop them. Smaller
  item: `dist/seed/src` repeats the compiled app the seed imports (a few
  MB of `dist`'s 6.7 MB). Evidence:
  `apps/api/package.json`, `apps/api/Dockerfile`. Origin:
  `en-93-api-image-size` native review `R1-002`, 2026-11-12.
- **EN-184** (delivery): since `en-91-multi-arch`, `publish-platform` pushes
  each platform image to GitHub Container Registry untagged, by digest,
  before `publish` joins them under a tag. A run that fails between the
  two (a platform check, the join) leaves those untagged versions behind,
  and nothing removes them. Fold into EN-108's retention rule, for example
  also deleting untagged versions older than a few days. Evidence:
  `.github/workflows/ci.yml`. Origin: `en-91-multi-arch` fresh review
  `S-1`, 2026-11-12.

- **EN-194** (dev setup): `docker compose up -d` now also starts Mailpit,
  which publishes host ports 1025 and 8025 (loopback only). On a machine
  where either port is taken, the README's setup step fails where it used
  to start only Postgres. Postgres's 5432 has the same exposure already. An
  env-overridable host port (for example `${MAILPIT_SMTP_PORT:-1025}`) and a
  README note would cover it. Origin: `password-reset` T1 native review
  (R3-mailpit-host-ports), 2026-11-14.
- **EN-202** (web, `password-reset` T3 leftovers): `LoginPage` and
  `PublicCard` repeat the same card markup (logo, credit, language selector);
  moving the login page onto `PublicCard` was left out so the login page's
  behavior stayed untouched. The reset page's weak-password message is the one
  rules sentence, not a per-rule reason (too short, no letter, no digit); the
  schema's messages are English, so a per-rule message needs an i18n mapping
  (see EN-193). Neither page has a show-password toggle. The login test that
  pins sign-in with the link and the notice in place checks only the request
  and the absence of an error, not where the user lands after signing in.
  Origin: `password-reset` T3, 2026-11-15, and its native review
  (R3-login-regression-weak-assert). From the fix review: clearing the reset
  flag replaces the route with the bare `/login` path, so a query string or
  hash on that URL would be dropped (no flow reaches it today); and the
  success-path history assertion relies on `MemoryRouter` not writing to
  `window.history` (true today; the invalid-link test pins the same entry). From the PR 4/4
  fresh review: the forgot page mounts its StatusRegion only on success, so
  the confirmation is not reliably announced and the focused form vanishes
  with it (keep the region mounted and fill it); the login page's
  password-changed notice is a plain paragraph with no live region or focus
  move; the reset page strips the fragment with `window.history` behind the
  data router, which keeps `location.hash` with the token in memory while the
  page is open (nothing reads it today); and an empty `#token=` with a token
  already in the entry's state reuses that token. No test pins that `forgetToken`
  keeps the router's own keys (`usr`, `key`, `idx`) in the history state
  while removing the token (the code spreads them; tests run under
  `MemoryRouter`, which leaves `window.history` alone).

- **EN-206** (web robustness): if `createUserSchema` ever fails on a path the new-user form does not map (anything but `email`, `password`, `maintenanceCompanyId`, for example `role`), the alert says "Fix the fields marked below." but no field is marked. Unreachable today (the role is a `<select>` of valid values); a generic fallback message when the mapped set is empty would cover it. Origin: `user-create-field-errors` Gentle review (R3-empty-field-set-fallback), 2026-11-17.
- **EN-220** (security): the Content Security Policy in `apps/web/Caddyfile`
  has no `report-to`/`report-uri`, so a violation in production (a page the
  policy breaks) is seen only in that user's console. Deferred: an external
  collector would receive users' URLs, and an own endpoint means a public
  unauthenticated route (throttling, size limit, `application/csp-report`
  and `application/reports+json` parsing). Origin: split from EN-106 in
  `en-106-csp-followups`, 2026-11-22.
- **EN-221** (web tests): eight web tests read source files through
  `join(process.cwd(), ...)` (for example `zod-config.test.ts`,
  `index-html.test.ts`), so they only find the files when Vitest runs from
  `apps/web`; `new URL(..., import.meta.url)` is not an option under jsdom
  (http scheme). Also, the `zod-config.test.ts` import-order check compares
  the exact import text, so it relies on Prettier's quotes and semicolons.
  Origin: `en-106-csp-followups` Gentle review (R3 WARNING and
  SUGGESTION), 2026-11-22.
- **EN-235** (web tests): the EN-131 unload guard tests in
  `apps/web/src/pages/OrganizationProfilePage.test.tsx` share one `window`.
  With the listener cleanup removed, the "nothing was edited" and "typed
  back" tests also fail, partly because listeners left by earlier tests
  still cancel the event, so that result depends on test order. The "after
  save" and "after leaving the page" tests are the ones that really pin the
  cleanup. Spying on `window.removeEventListener` would make it explicit.
  Origin: `en-131-beforeunload-guard` fresh review S-1, 2026-11-24.
- **EN-241** (web, licensing): AGPL-3.0 section 13 asks that users who
  interact with a modified version over a network be offered its source code.
  The deployed app has no link to the source yet; a "Source code" link (for
  example in the footer or an about view) to
  https://github.com/BcnSynergy/sf-manager would make that offer explicit. Low
  priority while only the copyright holder runs the code. Origin: `licensing`
  fresh review W-2, 2026-11-25.
- **EN-242** (docs, licensing): `LICENSING.md` says contributions need a
  contributor license agreement, but no CLA text or `CONTRIBUTING.md` exists.
  Write one (or adopt a standard CLA) before accepting the first external
  contribution. Origin: `licensing` fresh review S-3, 2026-11-25.
- **EN-247** (deployment): production's public domain is set twice,
  `SFMANAGER_SITE` in `deploy/edge/edge.env` (the edge proxy's certificate
  and route) and `SITE_ADDRESS` in `prod.env` (the API's CORS origin), and
  only comments say they must match. A mismatch would serve one domain while
  CORS expects the other, and nothing would report it until browsers fail. A
  single source, or a check in the deploy script or
  `deploy/check-production.sh`, would catch it. Phase 2 of `demo-instance`
  (the demo's own env) is the natural place to settle the env layout.
  Origin: `demo-instance` PR 1/4 Gentle review (R2-duplicated-site-config,
  R3-site-mismatch-unchecked), 2026-11-26.
- **EN-249** (deployment tests): spec `deployment` "Single public origin"
  says the edge proxy holds requests for up to 30 seconds while a deploy
  recreates the stack's Caddy (`lb_try_duration 30s` in
  `deploy/edge/Caddyfile`), but no test pins it. A smoke check could send a
  request while `web` is stopped and start `web` within the window,
  expecting 200 (the `demo-instance` PR 1/4 fresh review did this by hand:
  200 after 7 s, and 502 after 33 s with `web` left stopped). Origin:
  `demo-instance` PR 1/4 fresh review S-1, 2026-11-26.
- **EN-246** (api): files under `logos/` can end up referenced by no row:
  an upload stores the new file before it records it (a process that stops
  in between, or two concurrent uploads, leave one behind), and since
  `label-snapshot` uploads and removals keep the previous file on purpose. The
  shared `sweepOrphanFiles` helper (EN-243, EN-244) could sweep `logos/` too;
  left out of `orphan-signature-sweep` by the user's scope decision. Disk
  space only. Origin: `orphan-signature-sweep` scope, 2026-11-26.
  Update (`label-snapshot` PR 3/3, 2026-12-09): uploading or removing the
  logo no longer deletes the previous file at all, because completed review
  sessions keep the key of the logo in force when they were signed (EN-245).
  A sweep must delete only `logos/` files that neither the organization
  profile nor any review session references, with a grace period so a
  completion in progress cannot lose its logo.
- **EN-250** (checklist questions): a checklist question holds one text
  (`ChecklistQuestion.text`, rendered verbatim), so a question cannot carry
  its Spanish and Catalan wording at once, and a template cannot pick one per
  community locale. The demo dataset keeps the user's questions in Spanish
  only. Translated question texts (a text per locale, the admin UI to edit
  them, the review flow and the document picking the community's locale)
  are a domain change and a slice of their own (ADR-006). Origin:
  `demo-instance` T2a dataset review, 2026-11-27.
- **EN-251** (delivery, seeding): dev-seed-data design E8 says dev-only code
  with a public password does not ship in `dist`, yet since EN-93 the API
  image compiles `prisma/seed.ts` and everything it imports
  (`tsconfig.seed.json`), the dev dataset included, into `dist/seed`; the
  demo seed entry joins it (`demo-seed-data`). Before EN-93 the image held
  the sources anyway. What keeps the datasets from running is their exact
  flags (`NODE_ENV=development`, `SEED_DEMO_DATA=true`), and the passwords
  are public in the repository. To meet E8 again: split the admin seed from
  the dev seed so the production image compiles only the admin, and run the
  dev and demo seeds from a separate seed image. Origin: `demo-instance`
  T2a, 2026-11-27 (user decision: document the flags as the control now,
  register the rest).
- **EN-252** (seeding tests): the demo seed entry
  (`apps/api/src/shared/seeding/demo-seed.main.ts`) checks the flag before it
  boots the app, so a closed gate writes nothing (not even the admin), exits
  with status 1 and never seeds the dev dataset (spec `demo-seed-data`
  _Explicit Demo Flag Gate_). Those three claims are backed by reading the
  code and by a manual run, not by a test: `runDemoSeed` is tested, the
  entry around it is not. Extract the entry's flow into a function that takes
  the environment and a boot callback, and test it. Origin: `demo-instance`
  T2a fresh review W-4, 2026-11-27.
- **EN-253** (seeding): two rerun edges of the seed engine that the demo's
  nightly reset (a fresh database every time) never reaches. Completing a
  session and backdating it are two writes, so a run that stops between them
  leaves a session dated today that a rerun skips as already completed. And
  an element with a fixed code renamed between runs is skipped by name and
  then created again with the same code, which fails as
  `ElementCodeGenerationFailedError`, a misleading message. Origin:
  `demo-instance` T2a fresh review S-2 and S-3, 2026-11-27.

- **EN-255** (web, demo): the demo login page lists the demo accounts as
  text; a visitor copies an email and the password by hand. A button per
  account that fills both fields (or signs in directly) would save the
  typing. Left out of `demo-instance` T4 to keep the slice's UI minimal
  (ADR-006). Origin: `demo-instance` T4, 2026-11-27.
- **EN-256** (deploy, demo): redeploying the version the demo already runs
  recreates no container, so the demo does not reset; editing `demo.env`
  and redeploying the same version does recreate the services that read
  the changed values. The README says both; the `deploy/deploy.sh` comment
  (lines 105-107) leaves out the `demo.env` condition, and spec
  `deployment` has no scenario for a same-version redeploy (the "Deploy
  the demo" scenario now covers only a different commit). Align the
  comment and add the scenario, or make a demo deploy always reset
  (`--force-recreate reset`) if that is the behavior wanted. Origin:
  `demo-instance` PR 6/6 Gentle review (R2-redeploy-condition-drift,
  R3-same-commit-redeploy-unspecified), 2026-11-28.
- **EN-257** (api): map a counter-store outage to 503 with `Retry-After` on
  the refresh and password-reset routes too. They share
  `PrismaThrottlerStorage` with the login route, which answers
  `ThrottleStoreUnavailableError` with 503 since EN-12, but their guards do
  not map it, so it stays a generic 500 (pinned by
  `apps/api/test/login-email-limit.e2e-spec.ts` for refresh). Their 500 is also logged by Nest under the
  error's "Login throttle store unavailable" message, a misleading label on
  those routes; a neutral label would fix it with the mapping. Origin:
  `login-throttle-g1` PR 1/2, 2026-11-29.
- **EN-258** (api): tell a store outage apart from a deterministic store
  fault in the login counter adapters. Since EN-12, `fromStore` in
  `PrismaLoginFailureLimiter` and the upsert in `PrismaThrottlerStorage`
  rethrow every rejection as `ThrottleStoreUnavailableError`, so schema drift
  after a bad migration or a SQL bug also answers 503 with `Retry-After`, and
  only the log label separates it from an outage. Classifying the driver
  error (connection, timeout and pool codes as outage, the rest as a 500)
  would close it. Origin: `login-throttle-g1` PR 1/2 Gentle review
  (R4-blanket-store-wrap), 2026-11-29.
- **EN-259** (api): the rate-limited block-read warning in
  `LoginThrottlerGuard` (EN-40) reports its suppressed count only when a
  later failure arrives after the 60 s interval. If the outage ends inside
  the interval, those failures are never logged. A trailing flush or a
  counter metric would show them. Origin: `login-throttle-g1` PR 1/2 Gentle
  review (R3-suppressed-count-lost), 2026-11-29.
- **EN-260** (api): signal a hung counter store on the login throttler's
  rejected path. The cap of 10 advisory block reads in flight
  (`LoginThrottlerGuard`, EN-36) frees a slot only when a query settles, so
  against a store that hangs for good the cap stays full and every later
  skip is logged only at `debug`, once per request and without a rate limit.
  Only the `Retry-After` raise to a longer email block is lost (the email
  limit itself still runs in the login use case), but nothing at the default
  log level shows the hang. A rate-limited warning while skips persist, or a
  metric, would close it. Origin: `login-throttle-g1` PR 1/2 Gentle review
  (R4-hung-store-silent-after-cap, R3-001), 2026-11-29.
- **EN-261** (api tests): pin that the login counter windows stay fixed. If
  the new-window branch in `PrismaThrottlerStorage.increment` or
  `PrismaLoginFailureLimiter.recordFailure` always wrote the fresh window end
  (every hit pushing the window forward), all 51 integration tests of the two
  adapters and the login limit suites still pass, on `main` before
  `login-throttle-g1` PR 2/2 as well. A test that a second hit leaves
  `windowEndsAt` unchanged would catch it. Origin: `login-throttle-g1`
  PR 2/2 fresh review (W-2, mutation probe), 2026-11-29.
- **EN-262** (api): two follow-ups of the EN-196 reset transaction.
  `ConfirmPasswordResetUseCase` now hashes the new password before the store
  checks the link, so an unknown, used or expired link costs one hash; the
  per-client-key limit on the confirm endpoint (10 per 15 minutes by
  default) bounds it, and a read-only check of the link before hashing would
  remove it at the cost of one more query. The integration test that pins
  the lock order (no deadlock between `completeReset` and
  `createReplacingUnused`) is probabilistic: it failed 3 of 3 runs with the
  wrong order on a local Postgres, but a slower or faster machine may not
  interleave the two transactions. Evidence:
  `apps/api/src/modules/auth/application/use-cases/confirm-password-reset.use-case.ts`,
  `apps/api/src/modules/auth/infrastructure/persistence/prisma-password-reset-token-store.adapter.integration.spec.ts`.
  Origin: `g3-reset-refresh` PR 1/3 native review (R1-001,
  R4-hash-before-token-check, R3-deadlock-race-probabilistic), 2026-11-29.
- **EN-263** (api tests): two test follow-ups of `g3-reset-refresh` PR 1/3.
  The secret specs each spell their own valid literal
  (`'0123456789abcdef'.repeat(2)`) instead of sharing one fixture, so a
  future rule could make them diverge silently. The EN-199 ordering (the
  reset drain runs with the database still connected) is pinned only
  structurally (`PrismaService` disconnects in `onApplicationShutdown` and
  has no `onModuleDestroy`); a test that closes a real Nest app with work in
  flight and checks the drain's query succeeds would pin the behavior.
  Evidence:
  `apps/api/src/modules/auth/infrastructure/config/secret.config.spec.ts`,
  `apps/api/src/shared/infrastructure/persistence/prisma.service.spec.ts`.
  Origin: `g3-reset-refresh` PR 1/3 native review
  (R2-valid-secret-literal-decoupled, R3-drain-db-open-ordering-structural-only),
  2026-11-29. From the follow-up review: the "waits for the work in flight"
  drain test assumes the send has started once the fake timers advance (the
  refusal test now awaits it explicitly; this one could too), and
  `main.spec.ts` reads `main.ts` relative to `process.cwd()`, like the
  guards in EN-50 (R3-drain-inflight-test-assumes-sync-send-start,
  R3-main-spec-cwd-dependent).
- **EN-264** (api): when both refresh exchanges fail, `RefreshSessionsService.rotate()`
  now asks `isFamilyEnded` to tell a logout race (`revoked`) from a lost
  race (`superseded`) (EN-137). If that read fails, the refresh answers
  500 instead of the 401 a lost race got before. Falling back to
  `superseded` (401, cookie kept, the client retries) would keep the old
  answer under a database fault, at the cost of hiding the error from the
  response; logging it either way. Evidence:
  `apps/api/src/modules/auth/application/services/refresh-sessions.service.ts`.
  Origin: `g3-reset-refresh` PR 2/3 native review
  (R4-isfamilyended-error-path), 2026-11-29.

- **EN-265** (api): `PasswordResetThrottlerGuard.handleRequest` replaces the
  limit, window and block duration of every named throttler, and turns its
  headers off, as `RefreshThrottlerGuard` did with the limits before EN-139.
  Harmless with the single `default` throttler, but a second module-wide
  throttler would be overwritten on both reset routes. Replace only
  `LOGIN_THROTTLER_NAME` and pass any other throttler through. Evidence:
  `apps/api/src/modules/auth/presentation/guards/password-reset-throttler.guard.ts`.
  Origin: `g3-reset-refresh` PR 2/3 fresh review (W-2), 2026-11-30.

- **EN-266** (api tests): no test covers the cleanup of the in-memory
  `RefreshTokenStore`'s per-token exchange queue (EN-136); skipping it
  fails nothing. It only affects memory in a test fake. Simplify the
  cleanup or pin it. Evidence:
  `apps/api/src/modules/auth/application/services/testing/in-memory-refresh-token-store.ts`.
  Origin: `g3-reset-refresh` PR 2/3 fresh review (S-1), 2026-11-30.

- **EN-267** (api): password reset requests run in the background with no
  cap on how many run at once; only the SMTP socket timeouts bound each one,
  and the per-client-key limit bounds one client. A cap needs a decision on
  what to do with the requests over it (queue, drop or refuse). Refusing
  them changes spec `authentication` "Password Reset Request", which
  requires 202 for every valid body except during shutdown; dropping
  accepted work needs a spec decision too. Evidence:
  `apps/api/src/modules/auth/application/use-cases/request-password-reset.use-case.ts`.
  Origin: EN-201 (from the `password-reset` B-1 fix review), split out in
  `g3-reset-refresh` PR 3/3, 2026-11-30.

- **EN-268** (api, web): track the extinguishers' five-year pressure test
  (RIPCI Tabla II, RD 809/2021). `docs/architecture/domain-model-inspections.md`
  designs `lastHydrostaticTestAt` and `hydrostaticTestCount` on
  `InspectableElement`, plus the interval and three-test limit as constants,
  but none of it is built: spec `inspectable-element-management` defers the
  fields. It also needs a workflow (who records a test, and where) before it
  can be built. Origin: `readme-overview` PR 1 fresh review (W-1),
  2026-11-30.

- **EN-269** (specs): in spec `authorization`, _Technician and
  Representative Become Operational_ explains their equal permissions with
  "both perform sessions through the identical flow". The permission rules
  are still correct, but only technicians can perform `ANNUAL` reviews since
  TD-57. Add a cross-reference to `review-session-management`, _Annual
  Reviews Are Reserved for Maintenance Technicians_. Origin:
  `td-57-annual-review-role` PR 1 fresh review (S-7), 2026-12-01.
- **EN-271** (web tests): no test in `ReviewHistoryDetailPage.test.tsx`
  fails when the `active` guard is removed from the missing-session branch
  or from the photo failure branch. Without the second one, a late photo
  failure for an old session could drop the current session's loaded
  photos, but only if one mounted view changed session. The real page
  cannot do that: it remounts the view for each session (EN-230), and only
  tests change `sessionId` on one view. Both guards are in place today, as
  a second layer of protection. Evidence: `apps/web/src/pages/ReviewHistoryDetailPage.tsx`, the
  two effects. Origin: `review-labels` PR 1/2 fresh review (S-3),
  2026-12-01.
- **EN-273** (web UI): once a mobile application exists, move the
  **Resume** button of the review sessions list back to the last column,
  to keep the app's look consistent: the other lists keep their row
  actions last. EN-272 moved it first only so that a phone browser shows
  it without scrolling the table. Edit the `review-session-ui` requirement
  _Sessions and Recorded Elements Are Named_ in the same PR. Evidence:
  `apps/web/src/pages/ReviewSessionsPage.tsx`. Origin: user request,
  2026-12-01.
- **EN-274** (api performance): each `GET /review-sessions/:sessionId`
  loads every non-deleted element of the community, of every type, to name
  the recorded ones, even when the session has no entries.
  `ReviewSessionElementPage` also makes this read and uses only the
  status. It is one query on an indexed column, so it is fine at the
  current scale. Skipping it when there are no entries, or looking up only
  the recorded ids, would read less. Evidence:
  `apps/api/src/modules/review-session/application/use-cases/read-review-session.use-case.ts`.
  Origin: `review-labels` PR 2/2 fresh review (S-1), 2026-12-01.
- **EN-275** (web accessibility): every link of the review sessions list
  has the same accessible name, "Resume", and since EN-272 it comes before
  the text that identifies its row, under an empty first header. Describe
  each link with its community and template (for example with
  `aria-describedby`) and give the header visually hidden text. Evidence:
  `apps/web/src/pages/ReviewSessionsPage.tsx`. Origin: `review-labels` PR
  2/2 fresh review (S-2), 2026-12-01.
- **EN-276** (web UI, cosmetic): `.sf-table-wrap td:first-child` makes the
  first column bold. In the review sessions list that is now the Resume
  cell, so the community name is regular. On the session page it also
  applies to the element code, because the rule that keeps data regular
  matches only `td.sf-data`, not a `span` inside the cell. Decide the
  weights and adjust the rules. Read in the CSS, not checked by eye.
  Evidence: `apps/web/src/index.css`. Origin: `review-labels` PR 2/2 fresh
  review (S-3), 2026-12-01.
- **EN-277** (api tests): the integration spec of
  `PrismaInspectableElementRepository` never calls `findAllByCommunity`,
  and the seed integration spec, which does, has no decommissioned
  element. The session page now relies on that query keeping
  decommissioned elements (EN-72). If it filtered on `deactivatedAt`, they
  would show as "Unknown element" and no test would fail, because the unit
  and e2e tests use the in-memory repository. The query is correct today.
  Add an integration test with active, decommissioned and soft-deleted
  elements. Evidence:
  `apps/api/src/modules/inspectable-element/infrastructure/persistence/prisma-inspectable-element.repository.ts`.
  Origin: `review-labels` PR 2/2 pre-merge review (S-1), 2026-12-01.
- **EN-278** (manual checks): `manual/test/site.test.mjs` misses some
  faults: single-quoted or unquoted attributes; external resources in
  `iframe`, `video` or SVG `image` elements, in upper case, in `image-set`
  or imported by a script; a missing video poster; a missing local file
  named in an inline style; a real link or image inside a `code` or `pre`
  element; body text in the wrong language, or untranslated interface text
  that no check looks for; a missing language selector; an image whose
  `title` contains ` alt=`; an app color redefined later in its stylesheet;
  and colors or fonts set outside the checked values. It also rejects some
  valid content: a page with its own `slug` in the frontmatter, and a
  `data:` address in `srcset`. It may also reject drafts, pages with
  `pagefind: false` and file names that Starlight changes, such as upper
  case (not tested). The print check reads the stylesheet text, so a later
  print rule that sets a color directly (for example `h1 { color: #fff }`)
  would pass; a PDF printed by headless Chrome could check it once T2 brings
  a browser to CI. The third-party notices check reads a fixed list of
  packages, so a new package whose code the build ships is not detected
  (TD-59). Cover the ones that new pages need. Origin:
  `user-manual` PR 1 independent verification and fresh reviews,
  2026-12-01 and 2026-12-02.
- **EN-279** (CI speed): the npm cache of the `ci` job uses only the root
  lockfile for its key (from how `setup-node` is documented to work; not
  measured), so it may not save the user manual's packages until the root
  lockfile changes. `npm ci` still checks their hashes. Add both lockfiles
  to `cache-dependency-path`. Evidence: `.github/workflows/ci.yml`. Origin:
  `user-manual` PR 1 independent verification, 2026-12-01.
- **EN-280** (manual): the manual publishes everything in
  `apps/web/public` (five SVG marks today), although it only needs the
  favicon from there. A file added there for the app would be published
  with the manual too, and an HTML page would make the manual's check fail
  in the app's PR. Copy only the files the manual needs, or check the list.
  Evidence: `publicDir` in `manual/astro.config.mjs`. Origin: `user-manual`
  PR 1 fresh review (S-4), 2026-12-01.
- **EN-281** (manual printing): Starlight's code-block styles (Expressive
  Code) choose their theme from `data-theme` and have no print rule, so a
  code block printed in dark mode would probably keep its dark colors (not
  checked in a real print). No page has a code block yet. Check it, and add
  a print rule if needed, when the first page with a code block arrives.
  Evidence: `manual/dist/_astro/ec.*.css` (built output). Origin:
  `user-manual` PR 1 pre-merge fresh review (S-2), 2026-12-02.

- **EN-282** (CI): when `main` has moved on, `manual (publish)` still
  starts, waits for the `pages` group and opens a `github-pages` deployment
  without a page, and only a notice says that nothing was published. The
  check has to run in that job, right before deploying, to be correct, so
  the job cannot simply be skipped. If the deployment history gets noisy,
  look for a way to skip the job earlier without losing that check. With
  quick merges, the `pages` group also replaces a waiting publish job with
  the newer one, so an intermediate commit's run ends as cancelled (its
  required `ci` check still passes). And when a commit's `ci` fails after
  main moved on to it, the previous run skips and the broken commit
  publishes nothing, so the site stays behind until the next green push
  (fixed forward, as with a red main). Evidence: `.github/workflows/ci.yml`.
  Origin: `user-manual` PR 2 native review
  (R4-superseded-runs-create-env-deployments,
  R4-superseded-pending-publish-cancelled) and fresh review (S-2),
  2026-12-02.
- **EN-283** (CI): the head-of-main check in `manual (publish)` is a
  hand-written shell branch (publish, notice, or error), and no automated
  test covers it; it was only tried by hand (`user-manual` L29, L31). The job
  has no checkout on purpose (nothing from the repository runs next to its
  Pages token), so the script cannot simply move to a tested file. If it
  changes again, add a test, for example a copy of the step checked against
  the workflow text and run with a fake `git ls-remote`. Evidence:
  `.github/workflows/ci.yml`. Origin: `user-manual` PR 2 native review
  (R3-001), 2026-12-02.

- **EN-284** (manual): on the demo QR page, the "On this page" column lists
  only the overview, because Starlight builds it from the page's Markdown
  headings and the community headings come from a component. A visitor looking
  for one community has to scroll. Write the community headings in the page,
  or pass Starlight the headings, if it gets in the way. Evidence:
  `manual/src/components/DemoQrCodes.astro`. Origin: `user-manual` PR 3
  browser check, 2026-12-02.

- **EN-285** (manual): the demo QR page draws about 5,400 squares per
  language, each with Astro's scoped-style attribute, so each page is about
  540 KB (20 KB compressed). One path per QR, or a global style, would make
  it smaller. Also, the checks that look for e-mail addresses on the pages
  would also match text such as `qrcode@1.5.4` if a page ever showed one.
  Evidence: `manual/src/components/DemoQrCodes.astro`,
  `manual/test/site.test.mjs`. Origin: `user-manual` PR 3 fresh review (S-3,
  S-4), 2026-12-02.

- **EN-286** (manual capture script): a few rough edges of
  `manual/scripts/capture.mjs`. Its free-port check only notices HTTP servers
  (another kind of listener still makes the run fail, through Vite's
  `--strictPort` or the API's EADDRINUSE); a failed run keeps the screenshots
  it had already taken in `--out`; every run prints Node's DEP0190 warning
  because it starts its tools through the Windows shell (all arguments are
  constants); and in mobile screenshots the app's menu still takes most of
  the screen above the page's content, which matters when choosing the
  mobile screens in T5 to T7. Evidence: `manual/scripts/capture.mjs`.
  Origin: `user-manual` PR 4 independent verification, 2026-12-02.
- **EN-287** (web accessibility): in a community's inspectable elements
  list, every row's Edit, Print and History links have the same accessible
  names ("Edit", "Print", "History"), so a screen reader's list of links
  cannot tell the rows apart. Describe each link with its element's name
  (for example with `aria-describedby` pointing at the name cell), as
  EN-275 proposes for the review sessions list. Evidence:
  `apps/web/src/pages/CommunityElementsListPage.tsx`. Origin:
  `element-edit-link` PR 1/1 fresh review (S-1), 2026-12-02.
- **EN-288** (ci tests): no automated test proves that CI's image publish
  job fails when the head of main cannot be read (TD-60), nor that one
  lookup decides both images' `main` tags; both were checked by hand with
  a stubbed `git` and `docker`. Moving the step's lookup into a script under
  `deploy/` (covered by ShellCheck) with a small test, as the deploy
  scripts have, would pin it. Evidence: `.github/workflows/ci.yml`
  (`Create multi-platform images`). Origin: `td-60` PR 1/1 native reviews
  (R3-lsremote-failure-path-unproved, R3-restructure-unproved), 2026-12-05.
- **EN-289** (ci readability): CI's `Create multi-platform images` step
  spells the image name `ghcr.io/bcnsynergy/sf-manager-$app` in both of its
  loops (TD-60 split the step in two). A shared variable such as
  `registry=ghcr.io/bcnsynergy/sf-manager` would keep them in step.
  Evidence: `.github/workflows/ci.yml`. Origin: `td-60` PR 1/1 native
  review (R2-image-name-duplicated), 2026-12-05.
- **EN-290** (dev setup): the web dev server keeps a stale copy of
  `@sf-manager/validation`. Vite pre-bundles it (`optimizeDeps.include` in
  `apps/web/vite.config.ts`, because it compiles to CommonJS) into
  `apps/web/node_modules/.vite/deps`, and rebuilding the package does not
  refresh that copy, so after a schema change the browser runs the old
  rules while the tests and the API run the new ones. Found in
  `signer-name` T1: the create form sent a blank full name to the API until
  the cache was cleared. Fix: document `vite --force` (or deleting
  `node_modules/.vite/deps`) in the README's development section, or make
  the dev script force a fresh pre-bundle when the package's `dist`
  changes. Evidence: `apps/web/vite.config.ts`. Origin: `signer-name` T1
  browser check, 2026-12-05. Seen again in T2: after the cache was rebuilt
  under a new version hash, an open tab kept importing the old pre-bundle
  (`?v=<old hash>`), which the browser caches for a year, so the edit form
  silently dropped `fullName` from its PATCH until a hard reload
  (Ctrl+Shift+R).

- **EN-296** (web i18n): `community/AssignmentSection.tsx` names its hidden
  actions header with its own `community.assignment.columnActions` key, the
  same strings as the shared `common.columnActions` that EN-70 added. Switch
  it to the shared key and drop the duplicate from the three locales and
  the `locales.test.ts` list. Origin: `en-70-action-header-label` fresh
  review S-2, 2026-12-10.

- **EN-303** (web a11y): forms outside the table of the `web-focus-management`
  spec disable their submit button while they save, so when the save fails,
  or succeeds on a page that stays open, a keyboard user who pressed that
  button loses focus to the document body. Found by reading the code, not
  checked in a browser. Use `useActionFocus` there and extend the table.
  Evidence: `disabled={submitting` in `apps/web/src`. Origin:
  `en-301-302-action-focus`, 2026-12-21.

- **EN-304** (web a11y): two rare ways to lose keyboard focus around a dialog
  remain. (1) On a review session, confirm Sign and close and open Discard
  draft while the request still runs: if signing succeeds, the draft's
  buttons go, and cancelling the dialog then leaves focus on the document
  body (reproduced in jsdom; the template page has the same path by reading).
  Disable each button while the other action runs. (2) `ScanCodeDialog` is
  mounted only while open and does not close itself first, as `ConfirmDialog`
  now does, so cancelling a scan probably loses focus too (not tested).
  Origin: `en-301-302-action-focus` fresh review W-1 and N-7, 2026-12-21.

- **EN-305** (tooling): move to TypeScript 7. 7.1.2 is the stable release
  since 2026-12-17, but the repo stays on 6.0.3 because its tools do not
  accept 7 yet (checked 2026-12-22): `typescript-eslint` 8.77.0 asks for
  `>=4.8.4 <6.1.0`, `ts-jest` 29.4.15 for `>=4.3 <7`, `@nestjs/schematics`
  12.0.17 for `^6.0.0`, and `@nestjs/cli` 12.0.15 bundles `typescript`
  `~6.0.2`. Recheck when those releases accept 7. Origin: Dependabot PR #566
  (`ts-loader` 10, which needs TypeScript 7.1.2+), closed 2026-12-22; the
  unused `ts-loader` was removed in `ts-loader-removal` PR 1/1.

## Done

- **EN-302** (web a11y): done (`en-301-302-action-focus` PR 1/1, #564). After a
  deletion, focus no longer leaves a control the user has moved to while the
  request was running. `useActionFocus` replaces `useHeadingFocus` and acts only
  when focus was lost (spec `web-focus-management`).

- **EN-301** (web a11y): done (`en-301-302-action-focus` PR 1/1, #564). An action that
  disables, replaces or removes its own control no longer drops keyboard
  focus to the document body: it goes back to the control, to the one that
  replaced it, or to the heading. Covers the lists, the edit pages, the
  community assignments, signing a session, the template builder and the
  review photos (new spec `web-focus-management`). Cancelling a dialog that is
  mounted only while open now gives focus back too. Form submit buttons are
  EN-303.

- **EN-299** (web a11y): done (`en-298-299-community-polish` PR 1/1, #563). When a
  confirmed action removes a row, keyboard focus now moves to the page heading
  instead of falling back to the document body, without scrolling: communities,
  checklist questions and users. A photo already removed elsewhere now moves it
  to the photos heading too (specs `community-admin-ui`,
  `checklist-question-admin-ui`, `user-admin-ui`, `review-session-ui`).

- **EN-298** (web UI copy): done (`en-298-299-community-polish` PR 1/1, #563). A 400
  when creating or editing a community now says "Enter valid community
  details." (en/es/ca) instead of the assignment wording "Enter a valid user
  ID." (spec `community-admin-ui`, _Create Community_ and _Edit Community_).

- **EN-300** (web): done (`en-300-back-scroll` PR 1/1, #562). Going back,
  going forward or reloading now returns to the previous scroll position on
  pages that load their data after navigating. `LateScrollRestoration` asks
  for the position React Router saved again when the page changes size, until
  the user acts, something else scrolls the page, or it is left (spec
  `app-navigation`, _Going Back Returns to the Previous Scroll Position_). No
  page data is kept across navigations. A page opened by its address now gets
  its own history key, so it no longer takes another page's position.

- **EN-297** (web): done (`en-297-stale-community-row` PR 1/1, #551). When
  deleting a community fails with 404, its row now leaves the list along
  with the "no longer exists" message. The row is dropped locally instead
  of refetching, so a failed refetch cannot replace the message (spec
  `community-admin-ui`, _Soft-Delete Community_).

- **EN-63** (web UI copy): done (`en-63-community-not-found` PR 1/1, #550). A 404
  when deleting a community, or when saving the edit of one deleted
  meanwhile, now says "This community no longer exists." (en/es/ca) instead
  of the assignment wording "This community or user could not be found."
  (spec `community-admin-ui`, _Edit Community_ and _Soft-Delete Community_).

- **EN-134** (web): done (`en-51-134-page-errors` PR 1/1, #545). The data
  router's catch-all route has an `errorElement` that renders the app's own
  localized `PageCrashError` with a Reload button, so an error that escapes
  every page boundary no longer shows React Router's "Unexpected Application
  Error!" screen (spec `app-navigation`, _A Page That Fails Shows a Localized
  Error_).

- **EN-51** (web): done (`en-51-134-page-errors` PR 1/1, #545). Every lazy
  page goes through `lazyWithChunkError`, which rethrows a failed dynamic
  import as `PageChunkLoadError`; the page boundary shows the existing "could
  not be loaded" message for that type only, and "Something went wrong on
  this page." for a render crash. React 19 already reports caught errors to
  `console.error` (`onCaughtError` default), pinned by a test, so no
  `componentDidCatch` was added. The `/login` boundary now has tests for both
  paths (spec `app-navigation`, same requirement).

- **EN-71** (web a11y): done (`en-71-code-input-error-a11y` PR 1/1, #544). While
  the review session's "Enter an element code." alert shows, the code input
  has `aria-invalid="true"` and an `aria-describedby` that points at the
  alert, through a new optional `id` prop on `Alert`. No spec change.

- **EN-70** (web a11y): done (`en-70-action-header-label` PR 1/1, #543). The
  action column header of CommunitiesList, MaintenanceCompaniesList,
  ReviewHistory, ReviewSessions, UsersList and ElementReviewHistory now
  holds the shared `common.columnActions` text ("Actions" / "Acciones" /
  "Accions") in a `visually-hidden` span, so screen readers no longer
  announce a blank header (spec `web-table-accessibility`, _Action Column
  Header Is Named_).

- **EN-295** (api tests): done (`en-295-demo-logo-document` PR 1/1, #542). The
  demo seed integration spec reads every completed demo session's document
  and document logo through `ReadReviewDocumentUseCase` and
  `ReadReviewDocumentLogoUseCase`, as its performer, and asserts `hasLogo`
  true and the demo's own SVG logo. Origin: `demo-seed-logo-spec` fresh
  review S-1, 2026-12-10.

- **EN-291** (web, api docs): done (`en-291-full-name-followups` PR 1/1, #540).
  The edit user form now marks a failing email, full name or required
  maintenance company on its own field, with the create form's messages
  and the same clear-on-edit behavior (spec `user-admin-ui`, _Edit User_);
  both forms share `apps/web/src/users/field-errors.ts`. The users
  controller's Swagger bodies take the limits from `FULL_NAME_MAX_LENGTH`
  and the new `PASSWORD_MIN_LENGTH`, and a test checks them against the
  shared schemas.
- **EN-292** (tests): done (`en-291-full-name-followups` PR 1/1, #540). The
  full-name migration test runs the file as one PL/pgSQL block instead of
  splitting it on `;`, has a descriptive name and no non-null assertion;
  the edit form's blank-name test checks the field error; the prefill test
  name says it checks the full name; `users.e2e-spec.ts` names the shared
  user id and gives the full-name test its own user; and the update use
  case test no longer passes an unneeded full name.
- **EN-293** (api data): done (`en-291-full-name-followups` PR 1/1, #540). The
  admin seed reads the existing name including soft-deleted rows
  (`UserRepository.findByEmailIncludingDeleted`), so an admin it revives
  keeps its name, as `dev-seed-data` says. Not done, deliberately: the
  over-long backfilled name. The migration is already applied in
  production, and editing an applied migration changes its checksum;
  production held no such user, and an admin can shorten such a name in
  the edit form, which marks the field.
- **EN-245** (review document, FR-010 slice 2 remainder): done. The
  signer's full name (`signer-name`, PRs #526 and #527), the reference
  labels frozen at signing (`label-snapshot`, PRs #534, #535 and #536) and
  now a **View document** link on the completed session view of the field
  flow (`en-245-document-link` PR 1/1, #539). The link was kept out on
  2026-09-23 because an unassigned representative lost the document of a
  session they performed; `review-document` has since kept that access, so
  the performer who reads that view can always open it. Specs:
  `review-session-ui`, `review-document-ui`. Origin: `reviewer-signature`
  S6, 2026-11-26.

- **EN-294** (review history): the history views now show the name frozen
  at signing, like the signed document (`history-signer-name` PR 1/1, #532:
  history list, session detail, element history and home recent activity,
  email when a session has none). Left open after #532: `CompleteReviewSessionUseCase` throws a plain
  `Error` when the performer has no user record, which cannot happen today
  and has no test. And the review document's `emailUnknown` key now
  stands for an unknown signer (name, then email), so its name no longer
  says what it holds. Two test gaps in the same use case: nothing pins
  that the performer's name is read before the signature copy is written
  (reading it after would only leave an orphan copy on that unreachable
  path), and the test 'records no name on a session that stays a draft'
  rejects on the signature check before the name matters. The new locale
  placeholder parity test matches only plain `{{name}}` placeholders, so a
  formatted one such as `{{count, number}}` would be skipped (none exist
  today). And the e2e user-directory doubles return no name for a
  soft-deleted user while the real adapter does (harmless: a soft-deleted
  user cannot complete a session). Evidence:
  `apps/api/src/modules/review-session/application/use-cases/list-review-history.use-case.ts`,
  `apps/api/src/modules/review-session/application/use-cases/complete-review-session.use-case.ts`.
  Origin: `signer-name` T2 writer report, native review (R2-004, R2-005,
  R3-002), fresh review (S-1, S-3) and the review of its fixes (R3-001,
  R3-002), 2026-12-05.
  Resolved: the rest is closed in `en-294-followups` (PR 1/1, #533): a typed
  `PerformerNotFoundError` with a test that also pins the name read before
  the signature copy (replacing the draft test that failed on the
  signature), the review document key renamed to `signerUnknown`, the
  placeholder parity test reading formatted placeholders, and the e2e
  user-directory doubles' name lookup made soft-delete-inclusive, plus
  the review document's unknown-signer test now checks the label. No spec
  change.
- **EN-72** (web UI): The review session's recorded elements table shows
  only each entry's result and observations, not which element it is, so
  its rows (on screen and to a screen reader) cannot be told apart. The
  session detail response carries `inspectableElementId` but no code or
  name; showing one needs an API and `review-session-ui` spec change.
  Evidence:
  `apps/web/src/pages/ReviewSessionDetailPage.tsx` entries table. Origin:
  `ui-restyle-review-session-detail` PR 1 fresh review, 2026-10-20.
  Resolved: the session read returns each recorded element's code and
  name, and the table shows them in a new Element column. Specs:
  `review-session-management` and `review-session-ui`. Done in
  `review-labels` (PR 2/2, #508).
- **EN-272** (web UI, mobile): with the columns EN-270 added, each draft's
  **Resume** button in the review sessions list was off screen on a
  phone-width screen (375 px) until the table was scrolled sideways.
  Origin: `review-labels` PR 2/2 browser check, 2026-12-01.
  Resolved: the button is in the first column (EN-273 tracks moving it
  back). Spec: `review-session-ui`. Done in `review-labels` (PR 2/2, #508).
- **EN-270** (api and web UI): The review sessions list showed only each
  draft's start date, and the session page only its status and coverage,
  so drafts for different communities or templates could not be told
  apart. Origin: demo check before the TFM video, 2026-12-01.
  Resolved: both reads return, and both pages show, the community, the
  template and the frequency. Specs: `review-session-management` and
  `review-session-ui`. Done in `review-labels` (PR 2/2, #508).
- **EN-68** (web UI): The review history list and the review history detail
  show `completedAt`, the review sessions list shows `startedAt`, and the
  element review history shows each entry's `recordedAt`, as the raw ISO
  string the API returns (for example `2026-10-08T09:36:36.272Z`), in every
  locale. A localized date and time would read better. Neither the
  `review-history-ui` nor the `review-session-ui` spec says anything about
  the format, so changing it is observable behavior and edits the spec.
  Evidence: `apps/web/src/pages/ReviewHistoryPage.tsx` completed-at cell,
  `apps/web/src/pages/ReviewHistoryDetailPage.tsx` completed-at field,
  `apps/web/src/pages/ReviewSessionsPage.tsx` started-at cell and
  `apps/web/src/pages/ElementReviewHistoryPage.tsx` recorded-at cell.
  Origin: `ui-restyle-review-history` PR 1 browser pass, 2026-10-17; widened
  in `ui-restyle-review-sessions` PR 1, 2026-10-18,
  `ui-restyle-element-history` PR 1, 2026-10-20, and
  `ui-restyle-review-history-detail` PR 1, 2026-10-20.
  Resolved: the four views show a short localized date and time in
  Europe/Madrid (`formatShortDateTime`), and the dates in the tables do
  not wrap. Specs: `review-history-ui` and `review-session-ui`. Done in
  `review-labels` (PR 1/2, #507).

- **EN-201** (api docs and hygiene): leftovers of the `password-reset` T2
  cumulative review. README's `THROTTLE_KEY_SECRET` and `TRUST_PROXY` rows
  still mention only login and refresh, though the reset counters use the
  same HMAC storage and client key. `password-reset-email.ts` puts the link
  in `href` without attribute escaping (safe today: `CORS_ORIGIN` is a
  validated origin and the token is base64url; `escapeHtml` does not escape
  quotes). `ConfirmPasswordResetUseCase`'s class header omits the second
  revocation; the log helper `describe` hides its purpose (dropping
  `error.message`); `PasswordResetEmailLocale` duplicates
  `PasswordResetLocale`. Origin: same review (R2-readme-throttle-rows-stale,
  R1-001, R2-unescaped-href-relies-on-remote-invariant,
  R2-confirm-header-omits-second-revoke, R2-describe-helper-name,
  R2-redundant-locale-alias), 2026-11-15. From the PR 3/4 fresh review:
  `apps/api/test/test-database/rate-limit-env.setup.ts` lacks the
  `PASSWORD_RESET_RATE_LIMIT_MAX_ATTEMPTS` raise its e2e twin has (no
  integration suite calls the endpoints yet). From the B-1 fix review:
  background reset jobs have no cap on how many run at once (only the SMTP
  socket timeouts bound each one). Two findings went away with the
  per-email limit in `reset-email-limit` (EN-200): an invalid `locale`
  counting against that limit, and the two reset guards copying the same
  overrides.
  Resolved: the two README rows name the reset counters; `escapeHtml` also escapes double quotes and the link goes through it; the `ConfirmPasswordResetUseCase` header mentions the second revocation; `describe` is now `errorWithoutMessage`; `PasswordResetEmailLocale` is gone; the integration setup raises `PASSWORD_RESET_RATE_LIMIT_MAX_ATTEMPTS`. The cap on background reset jobs is a behavior decision, moved to EN-267. Done in `g3-reset-refresh` (PR 3/3, #503).

- **EN-198** (api tests): two test-hygiene points in `password-reset` T2a.
  The race test in
  `prisma-password-reset-token-store.adapter.integration.spec.ts` deletes
  its user and tokens only after every round passes, so a failing round
  leaves rows behind in the run's database; move the cleanup to a `finally`
  or `afterEach`. The in-memory user repository spec reads the stored
  record through an `as unknown as` cast to a private field; a typed test
  accessor on the double would keep the compiler checking it. Origin:
  `password-reset` T2a fix native review (R2-race-test-cleanup,
  R3-002, R2-private-field-cast), 2026-11-15. EN-196 and EN-197 are taken
  by T2b. From the PR 2/4 fresh review: the integration test of `deleteExpired`
  does not pin the expiry instant (`lte` changed to `lt` passes; add a token
  with `expiresAt == now`); `createReplacingUnused` could lock the user with
  `FOR NO KEY UPDATE` instead of `FOR UPDATE`, which still serializes resets
  but does not block the FK checks of `RefreshToken` inserts at login; the
  in-memory fakes lack a parity spec for consume, deleteExpired and
  revokeAllForUser.
  Resolved: the race tests' rows are deleted in `afterAll` (since PR 1/3); `InMemoryUserRepository.storedUser()` replaces the cast; the integration test pins the expiry instant; `createReplacingUnused` locks the user with `FOR NO KEY UPDATE`, and a test shows a login is not blocked (it failed with a lock timeout before); both in-memory stores have parity tests for `completeReset` (which replaced `consume` in EN-196), `deleteExpired` and `revokeAllForUser`. Done in `g3-reset-refresh` (PR 3/3, #503).

- **EN-195** (api tests): `SmtpEmailSender.send` logs a failed send as
  `Email send failed (code <code>, SMTP <responseCode>)`, falling back to
  `unknown` and `none`, but only an error carrying both fields is tested. A
  plain `Error`, an error with only a `code` (nodemailer timeouts) and a
  rejection with `undefined` would pin the fallbacks. Origin:
  `password-reset` T1 second native review
  (R3-send-failure-fallback-untested), 2026-11-14.
  Resolved: three cases pin the fallbacks (a plain `Error`, an error with only a `code`, and `undefined`), and that the rejection reaches the caller unchanged. Done in `g3-reset-refresh` (PR 3/3, #503).

- **EN-158** (api docs): A comment in
  `apps/api/src/modules/auth/infrastructure/persistence/prisma-throttler-storage.adapter.ts`
  says "6.4.0 does not re-export `ThrottlerStorageRecord`". It is still true
  in 6.7.1, but the version is stale after the upgrade; reword it to
  "`@nestjs/throttler` 6.x". Origin: `throttler-6-7` (PR #365) fresh review
  S-1, 2026-11-08.
  Resolved: the comment says `@nestjs/throttler` 6.x (still true in 6.8.0, the installed version). Done in `g3-reset-refresh` (PR 3/3, #503).

- **EN-156** (api tests): `prisma-unique-violation.spec.ts` pins the
  `isUniqueViolationOf` contract with two gaps. Name precedence is proved in
  one direction only (a non-matching name with matching columns returns
  false); add the inverse, a matching name with non-matching columns returns
  true, so an implementation that needs both to agree fails. The
  unreadable-shape table also skips type-malformed payloads (`fields` as a
  string, `index` as a non-string, a primitive `constraint`). Origin:
  `td-49-prisma-constraint-index` (PR #363) Gentle AI reliability review,
  2026-11-07.
  Resolved: added a matching name with non-matching columns, plus the three type-malformed payloads. Done in `g3-reset-refresh` (PR 3/3, #503).

- **EN-139** (api): two notes on `RefreshThrottlerGuard` (TD-5). Its
  `handleRequest` replaces the limit, window and block duration of every
  named throttler the module registers; today there is only one (login's),
  but a second module-wide throttler would be silently overwritten for the
  refresh route. Check `requestProps.throttler.name`, or say so in a
  comment. Its unit spec restores the `ThrottlerGuard.prototype` spy at the
  end of the test body, so a failing assertion would leave it mocked for
  later tests in the worker; restore it in `afterEach`. In `auth.controller.spec.ts`, the type alias `RefreshRequest` also casts logout requests; a neutral name such as `ControllerRequest` reads better. Origin:
  `td-5-refresh-token-rotation` PR 2/3 native review, 2026-11-01.
  Resolved: the guard replaces only the login throttler's limits (`LOGIN_THROTTLER_NAME`, shared with `AuthModule`) and passes any other throttler through; its spec restores the prototype spy in `afterEach`; the controller spec alias is now `ControllerRequest`. Done in `g3-reset-refresh` (PR 2/3, #502).

- **EN-138** (api): refresh follow-ups from the TD-5 PR 2/3 native review.
  `RefreshSessionUseCase` looks the token up (`ownerOf`), reads the user and
  signs an access token before `rotate()` decides validity, so a replayed,
  expired or revoked token costs a user read and a JWT sign before its 401
  (bounded by the refresh rate limit); `ownerOf` could return null for a
  token that cannot be exchanged, at the cost of repeating `rotate()`'s
  rules. The two refresh e2e suites (`refresh.e2e-spec.ts`,
  `refresh-rate-limit.e2e-spec.ts`) each carry their own
  `InMemoryTokenDenylist` and env save/restore loop; a shared test helper
  would keep them from drifting. Origin: `td-5-refresh-token-rotation` PR
  2/3 native review, 2026-11-01.
  Resolved: `RefreshSessionsService.check()` replaces `ownerOf` and refuses a token whose session is over (unknown, revoked, or reused with family revocation) through a helper shared with `rotate()`, so the use case no longer reads the user or signs for such a token. An expired or grace-spent token still costs the user read (and the signing, when the user exists): its session may be live, and spec `authentication` "Live user" requires revoking a deleted user's session; two e2e tests pin it. The two refresh e2e suites share `test/helpers/in-memory-token-denylist.ts` and `test/helpers/env-snapshot.ts`. Done in `g3-reset-refresh` (PR 2/3, #502).

- **EN-137** (api): tidy the refresh-token rejection reasons and docs. A
  logout that commits between `findByHash` and `exchange` makes both
  exchanges return false (they require `revokedAt: null`), and
  `RefreshSessionsService.rotate` reports it as `superseded`, not `revoked`;
  the client is refused either way, but reason counts would mislabel it,
  and no service-level test covers that path. The `exchange` port comment
  says false only means "another request got there first", omitting the
  revoked case. `auth.config.ts` inlines the env lookup for
  `REFRESH_TOKEN_REUSE_GRACE` instead of sharing a `durationFromEnv` helper
  with the two TTLs. Origin: `td-5-refresh-token-rotation` (PR #318) native
  review, 2026-11-01.
  Resolved: when both exchanges fail, `rotate()` asks whether the family has ended and reports `revoked` (the controller clears the cookie, as spec `authentication` "Rejections" already requires) instead of `superseded`; a service test covers the logout race. The `exchange` port comment names the revoked case, and `REFRESH_TOKEN_REUSE_GRACE` reads through a shared `durationFromEnv` helper. Done in `g3-reset-refresh` (PR 2/3, #502).

- **EN-136** (api tests): the in-memory `RefreshTokenStore.exchange`
  (`apps/api/src/modules/auth/application/services/testing/`) claims the
  consume before awaiting `create`. If that `create` fails, a concurrent
  exchange may already have won the grace exchange on the briefly consumed
  token, leaving a grace successor on a token that ends up unconsumed. The
  Prisma adapter cannot reach this (the row lock makes the second UPDATE
  wait for the first transaction). No test hits it today. Serialize
  exchanges per token id in the fake, or note the gap. Origin:
  `td-5-refresh-token-rotation` (PR #318) native review, 2026-11-01.
  Resolved: the fake's exchanges of one token now run one after the other, like the adapter's row lock; a parity spec pins that the second of two concurrent rotations wins the rotation when the first fails to store its successor. Done in `g3-reset-refresh` (PR 2/3, #502).

- **EN-199** (api robustness): limits of the reset request's shutdown drain
  (EN-197). Nest runs `RequestPasswordResetUseCase.onModuleDestroy` while
  the HTTP listener is still open, so a request accepted during the drain
  gets `202` and its work can still be abandoned; and `PrismaService` may
  disconnect in its own `onModuleDestroy` first, which works only because
  Prisma reconnects on the next query. Moving the drain to
  `beforeApplicationShutdown` after closing the listener, or refusing new
  requests once shutdown starts, would close both. Test hygiene in the same
  code: `drainTimeoutMs` is a public mutable field only for tests (an
  injection token would keep it fixed in production), and the "waits for
  the work in flight" test proves pending-ness by flushing 20 microtasks
  instead of using fake timers. Also, no test pins `enableShutdownHooks()`
  in `main.ts`, which the drain depends on (the drain tests call
  `onModuleDestroy()` directly). Origin: `password-reset` T2b fix native
  review (R4-drain-accepts-new-requests, R3-drain-accepts-new-work,
  R2-drain-hook-ordering-undocumented, R2-test-only-public-mutable-field,
  R2-magic-microtask-loop, R3-drain-pending-assertion-weak), 2026-11-15.
  Resolved: once shutdown starts, `RequestPasswordResetUseCase` refuses new
  requests (the controller answers 503, the same for every email; the web
  app already shows its "cannot reach the server" message for it) and then
  drains the work already answered 202. `PrismaService` now disconnects in
  `onApplicationShutdown`, after every `onModuleDestroy` and after the HTTP
  server has closed, so the drain no longer relies on Prisma reconnecting.
  The drain timeout comes from `PasswordResetPolicy` (no public mutable
  field), the drain tests use fake timers, and `main.spec.ts` pins
  `enableShutdownHooks()` by reading `main.ts` (it starts the server when
  imported). Spec `authentication` ("Password Reset Request"). Done in
  `g3-reset-refresh` (PR 1/3, #501).

- **EN-182** (api): `readSecret()` (EN-180) checks length, not entropy: a
  32-character predictable value (one repeated character, a phrase) still
  passes, so an operator who ignores `openssl rand -hex 32` can still pick
  a brute-forceable `JWT_SECRET` or `THROTTLE_KEY_SECRET`. The short-length
  error also prints the actual length (never the value), and `length`
  counts UTF-16 code units, not characters, which only matters for
  non-ASCII secrets. Reliable entropy checks are hard, so the realistic
  option is rejecting obvious cases (a single repeated character, a
  value shorter than 32 bytes once decoded). Evidence:
  `apps/api/src/modules/auth/infrastructure/config/secret.config.ts`.
  Origin: `en-180-secret-strength` native review `R1-001` and fresh review
  `S-3`, 2026-11-12.
  Resolved: `readSecret()` also rejects a value that is one character
  repeated, counts the 32-character minimum in Unicode characters (code
  points) instead of UTF-16 code units, and its short-secret error no longer
  prints the actual length. Decoding the value (for example as hex) was left
  out: it would reject today's valid 32-character secrets. Spec `deployment`
  ("Secret strength"). Done in `g3-reset-refresh` (PR 1/3, #501).

- **EN-196** (api robustness): `ConfirmPasswordResetUseCase` is three steps across three stores with no shared transaction: consume the link, end the user's sessions, replace the hash, in that order, so a failure between steps fails safe (never a changed password with live sessions). The remaining gap: a failure after the link is consumed leaves it spent, so the user has to ask for a new one (and may be logged out with the old password). A single Prisma transaction across the token, refresh-token and user tables, or un-using the link on failure, would close it. Origin: `password-reset` T2, 2026-11-15.
  Resolved: the store's `completeReset` consumes the link, replaces the hash
  and revokes the user's sessions in one Prisma transaction, so a failure in
  any step leaves the link usable and nothing changed; the use case keeps a
  second revocation after it for logins that commit meanwhile. The
  transaction locks the user's row before the token row, the same order as a
  new-link request (the opposite order deadlocked against it; a race test
  pins it). The new password is now hashed before the link is checked, so an
  invalid link costs one hash, bounded by the per-client-key limit. Spec
  `authentication` ("Password Reset Confirmation"). Done in
  `g3-reset-refresh` (PR 1/3, #501).

- **EN-23** (api): Admin unlock action for a blocked email. Only relevant if a
  persistent account lock is ever introduced; the current email limit is a
  counter that expires on its own, so there is nothing to unlock. Evidence:
  ADR-011 addendum 2026-10-14, decision 1. Origin: `login-account-lockout`
  proposal, 2026-10-13.
  Closed without change: the precondition does not hold. The authentication
  spec requires the email block to be temporary, ending when the window
  elapses, with no persistent lock stored on the user, and the window is
  capped at 24 hours (15 minutes by default). If a persistent lock is ever
  introduced, its unlock action gets a new entry. Done in `en-23-close`
  (PR 1/1, #499).

- **EN-22** (api): Login-throttle follow-ups from the `td-35-throttle-db-load`
  native review, 2026-10-13. The cleanup's interactive `$transaction` costs
  extra round trips (`BEGIN`, `set_config`, `DELETE`, `COMMIT`); a single
  statement or a batched transaction would be cheaper. Migration
  `20261013120000_throttle_counter_expires_at` rewrites every row and builds
  the index without `CONCURRENTLY`, so it locks the table for its duration
  (small today; revisit if the table grows). It also drops
  `ThrottleCounter_windowEndsAt_idx`, so after a code-only rollback the
  previous adapter's cleanup (which filters on `windowEndsAt`) falls back to a
  sequential scan; accepted while there is no production deployment
  (TD-32). `ThrottleCounter.expiresAt` is a
  required field in the Prisma client although the trigger owns it, so a
  future Prisma `create` would have to pass a value the trigger then
  overwrites. The cleanup's `$transaction` uses Prisma's default `maxWait`
  to acquire a connection, so under pool exhaustion the wait before the
  500 ms statement timeout applies is longer than that timeout suggests.
  Resolved in part, the rest closed: the cleanup's `$transaction` now waits
  at most 500 ms for a connection (`maxWait`) and runs at most 1 s once
  started (`timeout`; Prisma's defaults are 2 s and 5 s). Closed without
  change: the round-trip cost (the cleanup runs only when a counter opens a
  new window, and a batched transaction would likely send the same
  statements; no measured gain), the migration's lock and the pre-TD-35
  rollback scan (both no longer apply: the migration is applied everywhere
  and production runs far newer code), and the required `expiresAt` in the
  Prisma client (no application code creates these rows through Prisma, only
  raw SQL, and the schema already says the application never writes it; the
  test helpers that do are EN-20). Done in `en-22-cleanup-maxwait` (#498).

- **EN-9** (api): Improve the adapter SQL readability. The three `CASE`
  ladders repeat the same predicates without state labels; the expiry boundary
  uses `<=` in the upsert and `<` in the cleanup; the `totalHits === 1`
  cleanup trigger relies on the `CASE` layout. Also, with a limit below 1 the
  first hit of a window is never blocked (unreachable today: the config rejects
  non-positive values). Evidence:
  `apps/api/src/modules/auth/infrastructure/persistence/prisma-throttler-storage.adapter.ts`.
  Origin: `login-rate-limit-hardening` PR 2 RDD review, 2026-10-12.
  Resolved: the upsert names the shared new-window predicate once, so the
  only branch that sets hits = 1 (what the `totalHits === 1` cleanup trigger
  relies on) is now explicit, and a comment states the `<=`/`<` boundary and
  the limit-below-1 case. Done in `login-throttle-g1` (PR 2/2, #497).

- **EN-21** (api): The window-end expression
  `date_trunc('milliseconds', now()) + ttl * interval '1 millisecond'` is
  repeated in the throttle upsert in
  `apps/api/src/modules/auth/infrastructure/persistence/prisma-throttler-storage.adapter.ts`;
  computing it once (for example in a CTE) would make the SQL easier to read
  and change. Related to EN-9. Origin: `td-35-throttle-db-load` native
  review, 2026-10-13.
  Resolved: the window and block ends are computed once in an `anchor` CTE.
  Done in `login-throttle-g1` (PR 2/2, #497).

- **EN-25** (api): Tidy the SQL in
  `apps/api/src/modules/auth/infrastructure/persistence/prisma-login-failure-limiter.adapter.ts`.
  The upsert repeats the "new window" condition (`blockedUntil IS NOT NULL OR
windowEndsAt <= now()`) four times and the window-end expression five
  times; computing each once (for example in a CTE or a single anchor) would
  state every rule once. Related to EN-9 and EN-21. Origin:
  `login-account-lockout` native review of PR 1/4 (#214), 2026-10-14.
  Resolved: the upsert computes the window end once in an `anchor` CTE and
  names the new-window predicate once. Done in `login-throttle-g1` (PR 2/2,
  #497).

- **EN-27** (api): The in-memory login failure limiter
  (`apps/api/src/modules/auth/application/use-cases/testing/in-memory-login-failure-limiter.ts`)
  lives in the application layer but imports its config type from
  `infrastructure/config/login-rate-limit.config.ts`, reversing the port's
  dependency direction (design Decision 9 accepted this as a type-only
  import). Defining the config shape next to the port, or passing plain
  `maxFailures` and `windowMs`, would keep the layering clean. Origin:
  `login-account-lockout` native review of PR 1/4 (#214), 2026-10-14.
  Resolved: `LoginEmailRateLimitConfig` is declared next to the port and
  re-exported by the infrastructure config. Done in `login-throttle-g1` (PR
  2/2, #497).

- **EN-31** (api): `PrismaThrottlerStorage.increment()` retries one empty
  result silently (`(await run())[0] ?? (await run())[0]`) and only throws when
  the second statement is also empty. The retry is legitimate (a snapshot
  that predates a concurrent first insert), but nothing records that it
  happened, so a rise in retries, which would point at a driver or contention
  change, cannot be seen. A `debug` log or a counter on the retry path would
  add that. Related to TD-35 (#213). Evidence:
  `apps/api/src/modules/auth/infrastructure/persistence/prisma-throttler-storage.adapter.ts`.
  Origin: `login-account-lockout` fresh review of PR 2/4 (#215), 2026-10-14.
  Resolved: the retry is logged at `debug`. Done in `login-throttle-g1` (PR
  2/2, #497).

- **EN-5** (api): Unmap the other IPv6 forms that embed an IPv4 address in
  the login throttle key. Today only IPv4-mapped (`::ffff:a.b.c.d`) becomes
  IPv4. IPv4-compatible (`::a.b.c.d`) and NAT64 (`64:ff9b::/96`) addresses
  collapse into one `/64` bucket each, so behind a NAT64 translator one client
  could throttle all translated clients. No documented topology does this.
  Evidence: `apps/api/src/modules/auth/presentation/guards/client-key.ts`.
  Origin: `login-rate-limit-hardening` PR 1 RDD review (R1-001), 2026-10-12.
  Resolved: the client key now treats IPv4-compatible (`::a.b.c.d`, except
  `::` and `::1`) and NAT64 (`64:ff9b::/96`) addresses as their IPv4
  address; the authentication spec states it. Done in `login-throttle-g1`
  (PR 1/2, #496).

- **EN-12** (api): Map counter-storage failures to `503` with `Retry-After` and
  a distinct log label instead of a generic `500`, so a storage outage can be
  told apart from a bug. Evidence:
  `apps/api/src/modules/auth/infrastructure/persistence/prisma-throttler-storage.adapter.ts`
  (fails closed with a generic error today); spec "Counters ... fail closed"
  behavior in `docs/adr/ADR-011-expanded-roles-and-auth-architecture.md`
  (2026-10-12 addendum). Origin: `login-rate-limit-hardening` reviews,
  2026-10-12.
  Resolved: both counter adapters rethrow a store failure as
  `ThrottleStoreUnavailableError`; the login route answers it with 503,
  `Retry-After: 30` and an error log labelled "Login throttle store
  unavailable", while any other error stays 500. The refresh and
  password-reset routes, which share the storage, keep their 500 (EN-257).
  Done in `login-throttle-g1` (PR 1/2, #496).

- **EN-36** (api): Every client-key-rejected request with a valid email now
  costs one extra database read (`getBlock`) in
  `LoginThrottlerGuard.throwThrottlingException`, on the cheap blocked path
  from TD-35. The read is also awaited with no timeout, so a hanging (not
  failing) store delays every rejected login and holds a pool connection.
  Consider skipping or caching the read, or bounding it with a timeout, if
  pool pressure appears under attack. Evidence:
  `apps/api/src/modules/auth/presentation/guards/login-throttler.guard.ts`.
  Origin: `login-account-lockout` PR 3/4 review, 2026-10-14.
  Resolved: the read gives up after 500 ms and the client key's 429 stands.
  The timeout frees the response, not the query, so at most 10 reads may be
  in flight; past that the read is skipped. Done in `login-throttle-g1`
  (PR 1/2, #496).

- **EN-37** (api): `LoginThrottlerGuard.throwThrottlingException` always
  writes the literal `Retry-After` header. `@nestjs/throttler` suffixes the
  header with the throttler name unless it is `'default'`
  (`Retry-After-<name>`), so renaming the login throttler or adding a second
  one would leave the library's header untouched and add an unsuffixed one,
  silently breaking the combined `Retry-After`. Today the only throttler is
  `'default'` (`apps/api/src/modules/auth/auth.module.ts`). Derive the suffix
  the same way the library does, or pin the name with a test. Origin:
  `login-account-lockout` PR 3/4 review, 2026-10-14.
  Resolved by a pin: the login 429 e2e test asserts that no suffixed
  `Retry-After-<name>` header is sent. A rename already failed the older
  plain `Retry-After` assertions implicitly; the new one names the reason
  (checked by renaming the throttler to `login`). Done in
  `login-throttle-g1` (PR 1/2, #496).

- **EN-40** (api): When the advisory `getBlock` read fails in
  `LoginThrottlerGuard.throwThrottlingException`, one `warn` line is written
  per rejected login. During a store outage under attack, log volume grows
  with attack traffic. Rate-limit or sample the warn, or count failures as a
  metric. Origin: `login-account-lockout` PR 3/4 review, 2026-10-14.
  Resolved: the warning is written at most once a minute and carries the
  count of the ones it stood for. Done in `login-throttle-g1` (PR 1/2,
  #496).

- **EN-254** (deployment): the demo's `reset` service runs
  `deploy/demo-reset.sh` bind-mounted from its checkout, while the code it
  calls (the migrations and the compiled demo seed) comes from the demo's
  `IMAGE_TAG`; sharing production's checkout, the two could drift (production
  deployed, the demo left on an older tag). Resolved by giving the demo its
  own checkout, `~/sf-manager-demo`, which `deploy/deploy.sh demo` moves
  together with `IMAGE_TAG` in `demo.env`, so the script always matches the
  demo's images (README "Demo stack"). Done in `demo-instance` (PR 4/5).
  Origin: `demo-instance` T2b Gentle review (R4-script-bind-from-checkout),
  2026-11-27.

- **EN-248** (deployment, security): the stack's Caddy
  (`apps/web/Caddyfile`) trusts `X-Forwarded-For` from every private
  address, so a container sharing the production web's edge network could
  set the client address the production API keys its login limit on
  (`TRUST_PROXY=2`). Resolved by isolation instead of a fixed subnet (which
  would have needed another production cutover): the demo stack joins its
  own edge network, `sf-edge-demo`, which the edge proxy also joins, so the
  production web shares `sf-edge` with the edge proxy only. The smoke test
  checks that a container on `sf-edge-demo` cannot reach the production web
  and can reach the demo web; spec `deployment` "Proxy trust" requires the
  separate networks. Done in `demo-instance` (PR 3/5). Origin:
  `demo-instance` PR 1/4 Gentle review (R1-001), 2026-11-26.

- **EN-243** (reviewer signature): the orphan file sweep now also covers `signatures/`, where an upload stores the new file before it records it and then deletes the previous one (two concurrent uploads by one user, a stop between the writes or a failed delete left a file no row references). A file there that no `ReviewerSignature.storageKey` references and that is more than an hour old is deleted; a referenced one never is. `SweepOrphanSignatureFilesUseCase` lives in `reviewer-signature` with its two reads on that module's repository (`findReferencedStorageKeys`, `hasAnySignature`), uses the shared `sweepOrphanFiles` helper (same age, interrupted-write cleanup, logging and no-row guard), and is exported through the `ORPHAN_SIGNATURE_FILE_SWEEP` port token to review-session's `ReviewFileSweepScheduler`, which runs it after the photo and signature copy sweeps; a failure in one sweep never stops the others. The organization logo's same leftover is EN-246. Done in `orphan-signature-sweep` (PR 2/2, #484; spec `reviewer-signature`). Origin: `reviewer-signature` PR 1/3 fresh review S-3, 2026-11-26.
- **EN-244** (review sessions): the orphan file sweep now also covers `review-signatures/`, where signing stores the session-owned signature copy before the write that completes the session. A file there that no `ReviewSession.signatureStorageKey` records and that is more than an hour old is deleted; a recorded copy never is. The sweep logic moved into a shared `sweepOrphanFiles` helper (`apps/api/src/shared/application/orphan-file-sweep.ts`), so the new directory gets the same one-hour age, interrupted-write cleanup, logging and no-row guard (nothing is deleted when no session records a copy). The photo sweep keeps its log lines. The scheduler (renamed `ReviewFileSweepScheduler`) runs the photo sweep, then the signature copy sweep; a failure in one is logged and does not stop the other. The two new repository reads are unscoped, so they join the port-surface guard and get a call-site guard (only the sweep may call them). Done in `orphan-signature-sweep` (PR 1/2, #483; specs `review-session-management`, requirement renamed _Orphan Photo and Signature Files Are Swept_, and `review-history`). Origin: `reviewer-signature` PR 2/3 fresh review W-2, 2026-11-26.
- **EN-236** (api tests): the per-file catch in `LocalFileStorage.deleteUnfinishedWrites` that skips `ENOENT` (a put renamed its temporary file, or something deleted it, between the `stat` and the `rm`) now has tests. The spec replaces `node:fs/promises` with a partial mock that calls the real `rm` unless a test overrides it, as `test-database.spec.ts` does for `node:crypto`, so no seam was added to the adapter. One test makes the sweep's first `rm` (whichever file `readdir` lists first) delete its file for real and then fail with `ENOENT`: the sweep skips it, still deletes the other old temporary file (`rm` is called twice) and resolves 1. Another fails the first `rm` with `EACCES`, which is rethrown. Making the catch always rethrow, swallow every error, or stop the loop on `ENOENT` now fails one test each, in any listing order. Test-only, no spec change. Done in `en-236-unfinished-write-race` (PR 1/1). Origin: `en-234-sweep-tmp-files` fresh review W-1c, 2026-11-24.
- **EN-239** (api tests): the review-session e2e web scope guard (`apps/api/test/review-session.e2e-spec.ts`) no longer skips the home page alerts whole. `HomeAlerts` files are recognized by their own predicate (`isHomeAlertsFile`, same naming rule as the schedule) and scanned for every forbidden term except `overdue`/`Overdue`; the review schedule files are still skipped. The per-file rules moved into one helper (`webOffendingTerms`) with cases of its own, so a `dueDate` or `jspdf` in a `HomeAlerts` file is now reported (restoring the old skip fails 3 tests). Test-only, no spec change. Done in `en-239-home-alerts-scope-guard` (PR 1/1). Origin: PR #470 (EN-237) scoped fresh review S-2, 2026-11-25.
- **EN-226** (web), dropped: no failure was seen and the reduced-size decode brought no measurable gain. The photo input has `capture="environment"` (`ReviewPhotosSection.tsx`); on the tested Android phone in Chrome it opened only the browser camera, with no resolution setting and no gallery, so photos arrive at that camera's default resolution there (`capture` is only a hint, so other browsers or systems may still pass a larger file). Measured on 2026-11-25 on a Xiaomi Mi 10 (8 GB, mid/high-end; no low-end device was tested) in Chrome, with a gallery photo of 6768 x 9024 px (8.6 MB) on a standalone test page: the current `compressPhoto` and a variant that reads the upright size from an `<img>` and decodes with `resizeWidth`/`resizeHeight` both succeeded and both took about 5.2 s (the current one's first run took 14.4 s), so Chrome most likely still decodes the full image before scaling. Only time was measured, not peak memory. Orientation stayed correct in both. Reopen only with a failure seen on a real device, ideally a low-end one. Origin: `en-164-review-photos` PR 2/3 fresh review S-3, 2026-11-22.
- **EN-223** (review photos): the two race tests in `prisma-review-photo.repository.integration.spec.ts` (add against discard, add against complete) no longer repeat random rounds. A third connection locks the session row, each racing operation must queue behind it (checked with `pg_blocking_pids`), and Postgres grants the row to its waiters in arrival order, so both orders of each pair run deterministically as four tests. Dropping the `FOR UPDATE` from `addToDraft` now fails them every time (an add queued behind a discard hits the foreign key, one queued behind a complete lands on the completed session). Test-only, no spec change. Done in `en-223-photo-race-determinism` (PR 1/1). Origin: `en-164-review-photos` fresh review, 2026-11-22.
- **EN-225** (api tests): the same-performer cross-session case in `apps/api/test/review-photos.e2e-spec.ts` now opens its second draft in a community of its own (created in the test, used by no other test) and discards it in a `finally`, so a failed assertion no longer leaves a draft open or an extra assignment on the completion community. The fresh review found two more cases in the same file that left a draft open on failure (tech2's other-session case, which made both discard tests fail, and tech3's completed-session case, which the review history `beforeAll` reuses); both now discard in a `finally` too. The cleanups do not assert, so the original failure is the one reported. Forcing any of the three to fail now fails only that test. Test-only, no spec change. Done in `en-225-photo-e2e-isolation` (PR 1/1). Origin: `en-164-review-photos` Gentle review (R3-001), 2026-11-22.
- **EN-240** (api performance): `GET /review-history` accepts an optional `limit` (a whole number from 1 to 100; anything else is a 400) that keeps the newest N sessions of the caller's own scoped list, and the home page's recent activity asks for `limit=5`. The use case cuts the list before resolving community names and emails, so a limited request only looks those up for what it returns; the scoped query still reads every session (pushing the limit into the four repository queries is a later option with the same contract). The history pages still ask for the whole list. Contract change: `review-history` gains _The Session History List Can Be Limited to Its Newest Sessions_ and its List controls row and scenario are narrowed for `limit`; `review-history-ui` and `app-navigation` say who passes it. Done in `review-history-limit` (PR 1/1, #472). Origin: `home-page` slice 3 (EN-238), 2026-11-25.
- **EN-238** (home page, slice 3): the home page shows a Recent activity section, after the alerts, with the five most recently completed reviews the user can see (from the role-scoped `GET /review-history`, sorted newest first on the client), each linking to its read-only view and describing when (Europe/Madrid long date) and by whom it was completed (a soft-deleted community or user gets the history page's "Unknown community" / "Unknown performer" labels, shared keys), plus a link to the whole history. Every role gets it; with nothing to show it says so. No API change; the missing endpoint limit is EN-240. Done in `home-page` (PR 3; spec `app-navigation`). Origin: `home-page` slice 1, 2026-11-25.
- **EN-237** (home page, slice 2): the home page shows an Alerts section with counts of overdue, never-reviewed and upcoming schedule obligations (from `GET /review-schedule`) and of the user's unfinished drafts (from `GET /review-sessions`), each linking to its page; zero counts are left out, and a role gets an alert only if its navigation offers the page it links to (the company manager gets none). No API change. The review-session e2e scope guard now also skips `HomeAlerts` files and the `home.alerts` catalog keys, as it does the review schedule's (TD-16), since the alerts say "overdue" (see EN-239). Done in `home-page` (PR 2, #470; spec `app-navigation`). Origin: `home-page` slice 1, 2026-11-25.
- **EN-224** (api readability): `ReviewSessionRepository.discardDraft()` had no production caller since EN-164 (the discard use case goes through `ReviewPhotoRepository.discardDraftWithPhotoKeys`, which locks the session and returns the photo keys), so two discard paths could drift apart. It is gone from the port and the Prisma adapter; the in-memory session fake keeps a `deleteSession` test helper outside the port for the photo fake. The attribution write-path integration test now discards through `discardDraftWithPhotoKeys`, and the photo integration case that only re-checked the cascade was dropped, since the next case checks it too. Comments now name the remaining method. No behavior change. Done in `en-224-remove-discard-draft` (PR #467). Origin: `en-164-review-photos` scoped fresh review S-1, 2026-11-22.
- **EN-234** (review photos): the EN-222 sweep listed only complete files, so the temporary file a `LocalFileStorage.put` interrupted by a crash leaves (`review-photos/<key>.<uuid>.tmp`) was never deleted. `FileStorage` gains `deleteUnfinishedWrites(directory, startedBefore)`: the local adapter deletes, directly under the directory, only files named like a put's temporary file and older than the cutoff (complete files never), and resolves the count; the in-memory fake keeps its own unfinished writes for tests. Each sweep now calls it for `review-photos/` with the same one-hour cutoff and logs the count, before and independently of the no-row guard (a leftover is never a photo); a failure is logged and the orphan file sweep still runs. Temporary files under `logos/` are out of scope. Done in `en-234-sweep-tmp-files` (PR #466; spec `review-session-management`). Origin: `en-222-photo-file-sweep` (PR #459), 2026-11-23.
- **EN-205** (web UX): on the new-user form and the reset-password page a field stayed marked as failed until the next submit, even after the user corrected it. Editing a marked field now clears its own mark and message at once (the password field shows its rules hint again), leaving the other fields' marks; on the new-user form, a role change that hides the maintenance company field also drops its mark, and the "Fix the fields marked below." alert goes once no field is marked. The next submit validates every field again. Both pages changed together, as the entry asked. Done in `en-205-field-error-clear` (PR #465; specs `user-admin-ui`, `authentication`). Origin: `user-create-field-errors` fresh review S-1, 2026-11-17.
- **EN-131** (web): EN-129's leave guard on the organization profile only caught in-app navigation, so reloading or closing the tab dropped unsaved edits without a word. While the form holds unsaved edits, the page now cancels `beforeunload`, so the browser shows its own confirmation prompt (its text is not ours to set); with no unsaved edits, or once the admin has left the page, the tab unloads without asking. Five page tests dispatch `beforeunload` with unsaved edits, with nothing edited, with edits typed back, after a save and after leaving the page. Done in `en-131-beforeunload-guard` (PR #464; spec `organization-profile-admin-ui`). Origin: `en-129-unsaved-changes-guard` (PR #317), 2026-11-01.
- **EN-222** (review photos): a photo file left with no row (the process stopped between storing the file and inserting the row, or a file delete after a photo delete or a discard failed and was only logged) is now deleted by a sweep in the API. A few minutes after start-up and then every 24 hours, it lists `review-photos/`, keeps every file a `ReviewPhoto` row references (any session, any age) and every file stored less than an hour ago (an upload in progress), deletes the rest and logs the count; a failed delete or sweep is logged and never stops the next one. `FileStorage` gains `list(directory)` (complete files only, with their modification time). The maintainer chose an automatic sweep over a manual command. Done in `en-222-photo-file-sweep` (PR #459; spec `review-session-management`). Origin: `en-164-review-photos` fresh review and Gentle review, 2026-11-22.
- **EN-163** (web, FR-007): a technician can now scan an element's QR label with the device camera during a review session. A Scan control next to the code field (shown only where the browser can open a camera, which needs HTTPS) opens the rear camera in a dialog; the code read opens that element exactly like a typed code (the maintainer chose opening the element over only filling the field), and typed entry stays the fallback. The browser's native `BarcodeDetector` is used where it reads QR codes; elsewhere (Firefox, Safari, every iOS browser) `jsqr` loads on demand in its own chunk. The maintainer chose jsQR (plain JavaScript, unmaintained since 2021, no dependencies) over a ZXing WebAssembly reader, which the production CSP (`deployment` spec) would block without adding `'wasm-unsafe-eval'`. No API or data model change. Done in `en-163-qr-scan` (PR #458; specs `review-session-ui`, `review-session-management`). Origin: product discussion, 2026-11-09.
- **EN-233** (web): `ReviewHistoryDetailView` guarded its detail read's failure branch with `active` (EN-229), but no test pinned that guard: with it removed, a late failure for session A, arriving after B had loaded on one mounted view, would replace B's record with A's error, and every test still passed. A view rerender test now rejects A late and checks that B's record stays with no error (it fails when the guard is removed). Test-only. Done in `en-233-history-failure-guard` (PR #456). Origin: `en-232-document-reset` fresh review W-1, 2026-11-23.
- **EN-232** (web): `ReviewDocumentPage` did not go back to its loading state when the route moved to another session, and its document read had no guard against a stale response. While B loaded, A's document (or an earlier error or unreachable message) stayed on screen under B's URL, with print enabled for A, and A's response arriving last could replace B. The page now renders its view keyed on the session id, so a session change mounts a fresh view that starts loading, and the document read runs in an effect with an `active` guard. Two page tests navigate A to B with B pending and check the loading state, with no document, print control or unreachable message of A (both failed before the change). The view is exported, and three tests change `sessionId` on one mounted view to pin the document guard on success and on failure and the EN-227 photo session tag (each fails when its guard is removed). Same fix as EN-229/EN-230 on the review history detail. Done in `en-232-document-reset` (PR #455). Origin: `en-231-photos-loading-note` fresh review N-8, 2026-11-23.
- **EN-231** (web): the review document disabled its print control until the photo list arrived (EN-227), but the browser's own print shortcut (Ctrl+P) still worked while the list was pending and printed the document with no photos and no note. While the list is pending, the record region now shows a printed note saying the photos are loading; it goes once the list is answered or fails. The maintainer chose the note over accepting the gap. Two page tests pin the note while pending and its removal on success and on failure (both failed before the change), and the existing route-change test now checks the note returns for the new document. Done in `en-231-photos-loading-note` (PR #454; spec `review-document-ui`). Origin: `en-227-document-photos` fresh review S-4, 2026-11-22.
- **EN-230** (web): `ReviewHistoryDetailPage` did not go back to its loading state when the route moved to another session, so while B loaded, A's record and photos (or an earlier error) stayed on screen under B's URL. The page now renders its view keyed on the session id, so a session change mounts a fresh view that starts loading. Two page tests navigate A to B with B pending and check the loading state, with no record, photo or error of A (both failed before the change). Because the remount alone now keeps an old response off screen, the view is exported and two tests change `sessionId` on one mounted view, so the EN-229 detail guard and the photo session tag stay pinned (each fails when its guard is removed). Done in `en-230-history-detail-reset` (PR #453). Origin: `en-229-stale-history-detail` fresh review S-1, 2026-11-22.
- **EN-228** (web): a photo whose element has no entry in the review (the element was deactivated or deleted between the upload and the completion) was listed by `GET /review-history/:sessionId/photos` but shown nowhere. The review history detail and the printable document now show such photos in one "Other photos" group after the entries ("Other photo N"; thumbnails with links on the history detail, plain images in the document), also when the review has no entry. The maintainer chose this over blocking completion. Done in `en-228-other-photos` (PR #452; specs `review-history-ui`, `review-document-ui`). Origin: `en-164-review-photos` PR 3/3 fresh review W-1 and `en-227-document-photos` fresh review W-2, 2026-11-22.
- **EN-227** (feature): the printable review document now shows the photos of the review. Each entry prints its element's photos after its answers or reason, oldest first, about 5 cm wide, whole (`object-fit: contain`) and never split across pages, with the alternative text "Photo N of <code>". The page loads them from `GET /review-history/:sessionId/photos` once the document has loaded (same scope as the document read; no API change), keeps the print control disabled until the list is answered, and prints one note when the photos cannot be loaded. Done in `en-227-document-photos` (PR #451; spec `review-document-ui`). Origin: `en-164-review-photos` decision S4, 2026-11-22.
- **EN-229** (web): `ReviewHistoryDetailPage` had no guard against a stale detail response, so moving from session A to B to C with B's response arriving after C's showed B's record under C's URL. The detail read now runs in an effect with an `active` guard, so a response for a session the route has left is dropped. A page test navigates A to B to C, resolves B last and checks that C stays on screen (it fails without the guard). Done in `en-229-stale-history-detail` (PR #450). Origin: `en-164-review-photos` PR 3/3 pre-merge fresh review S-3, 2026-11-22.
- **EN-164** (feature): photos of a review. The technician attaches up to 3 photos to each element reviewed in a draft session, taken with the phone camera (`capture="environment"`) or chosen from files; the web app resizes each to at most 1600 px and re-encodes it as JPEG 0.8 (dropping EXIF), and the API accepts only JPEG by content, at most 2 MiB, 3 per element under concurrent uploads (session row lock). A photo belongs to the element within the session, lives as long as the review, and is deleted with a discarded draft, file included. The performer adds and removes photos while the session is a draft; whoever may read a completed review in the history sees its photos next to each element. Photos in the printable document moved to EN-227. Done in `en-164-review-photos` (PRs #447, #448 and PR 3/3; specs `review-session-management`, `review-session-ui`, `review-history`, `review-history-ui`). Origin: product discussion, 2026-11-09.
- **EN-106** (security): two leftovers from the CSP in `apps/web/Caddyfile`. `zod-config.test.ts` now checks that `./zod-config` is the first import of `main.tsx` (it fails when the import moves below `react`). The element label page (QR) and the review document page, screen and print rules, were exercised in a browser on the production build served with the production CSP: no violations (an injected inline script was blocked, so the policy was active). Violation reporting moved to EN-220. Done in `en-106-csp-followups` (PR #446). Origin: `en-94-security-headers` pre-push review (#289), 2026-10-26.
- **EN-185** (delivery): deploying was manual: the operator checked out a commit on the server, set `IMAGE_TAG` and pulled. The `Deploy` workflow (`.github/workflows/deploy.yml`) now does it when started by hand, after the maintainer approves the `production` environment, which alone holds the deploy secrets. It refuses a commit that is not on `main` or has no published images, deploys over SSH with a key whose `authorized_keys` entry forces `deploy/deploy.sh` (only a full commit SHA of `main` is accepted), and runs the production check. Manual trigger chosen over deploying every green `main`; switching is a trigger change. The rebuilt-images note moved to EN-213. Done in `en-185-ci-deploy` (PR #444, spec `deployment`); first real deploy 2026-11-22 (run 45003297293, `sha-98ca626`). Origin: split from EN-91 in `en-91-registry-deploy`, 2026-11-13; covers the deploy part of TD-32.
- **EN-204** (web test coverage): no `UserCreatePage` component test submitted with the email, the password and the company all invalid at once. A new test does, and checks that all three fields are marked and no request is sent. It fails if the page marks only the first issues the schema reports. In this case the company issue comes from the base field (`maintenanceCompanyId` rejects the empty string the page sends), not from the `superRefine`, which for a maintenance role only reports a missing (`undefined`) company. Done in `user-create-field-errors` (PR #438). Origin: `user-create-field-errors` fresh review S-2, 2026-11-17.

- **EN-212** (web readability): `useAlertMessage` returned the stored key as `message`, although since EN-210 it is a `MessageKey`, not text. It now returns it as `messageKey`, and every caller (24 pages and components, plus the hook's own tests) reads that name. The EN-76 test in `components/Alert.test.tsx` now renders `t(messageKey)` like a real page and checks the translated text instead of the raw key. Done in `alert-message-keys` (PR #437). Origin: `alert-message-keys` Gentle review (R2-001) and fresh review S-2, 2026-11-19.
- **EN-211** (web tests): four `useAlertMessage` alerts outside the EN-203 pages had no language-switch test. `AssignmentSection` (assign error), `CommunitiesListPage` (deletion error), `UsersListPage` (deactivation error) and `ChecklistQuestionsListPage` (deletion error) now each have one, using `expectAlertFollowsLanguage`. Each fails when the alert stores translated text again. Done in `alert-message-keys` (PR #436). Origin: `alert-message-keys` fresh review W-1, 2026-11-19.
- **EN-210** (web robustness): `useAlertMessage` took and returned a plain `string`, so nothing stopped a caller from passing already translated text again and bringing back the stale-language bug. A new `MessageKey` type (`apps/web/src/i18n/message-key.ts`) is the union of every key in `en.json`. `show` only accepts a `MessageKey`, and the feature `mapApiErrorToMessageKey` mappers, `loginErrorKey`, `passwordResetErrorKey`, the logo upload mapper and `AssignmentSectionKeys.ineligible` return or hold one, so `show(t(...))` and misspelled keys no longer compile. Done in `alert-message-keys` (PR #435). Origin: `alert-message-keys` Gentle review (R2-error-state-holds-key-not-message), 2026-11-19.
- **EN-209** (web tests): the EN-203 language-switch tests covered one alert per page. 22 more tests now switch language after every other reachable alert of the EN-203 pages: API rejections of the main forms, delete, decommission, save, complete and discard errors, the logo upload and removal failures, and the missing-observations save error. Each fails when the alert stores translated text again. `ReviewSessionNewPage`'s client-side validation alert has no test because the UI cannot reach it (both selects preselect a value and the form only renders when both lists are non-empty). Done in `alert-message-keys` (PR #434). Origin: `alert-message-keys` Gentle review (R3-uncovered-api-delete-decommission-paths), 2026-11-19.
- **EN-203** (web i18n): several forms stored their alert as already translated text, so after a language switch the alert stayed in the old language while the rest of the page changed. `OrganizationLogoSection` and the checklist question, community, inspectable element and maintenance company create and edit pages, `OrganizationProfilePage`, `ReviewTemplateCreatePage` and `UserEditPage`, plus `ReviewSessionDetailPage`, `ReviewSessionElementPage`, `ReviewSessionNewPage` and `ReviewTemplateDetailPage` (found by the fresh review), now store the i18n key and translate it when they render the alert. No page in `apps/web` passes translated text to an alert any more. Done in `alert-message-keys` (PR #433). Origin: `user-create-field-errors` browser pass, 2026-11-17.
- **EN-208** (web, community details): when a refresh dropped the selected user from an assignment picker, `AssignmentSection` only hid the stale selection and kept the old id in state, so offering that user again would have reselected them without the admin choosing it. The section now forgets a selection as soon as the picker stops offering it. Done in `community-shared-user-list` (PR #432). Origin: `community-assignee-picker` Gentle review (R3-stale-selection-state), 2026-11-18.
- **EN-207** (web, community details): each assignment section loaded `GET /users` for its picker, so the page sent two full user-list requests on load and one more after every assignment action, and a failure of that request turned its section to the error state even when the assignment rows loaded. `CommunityDetailPage` now loads the users once and hands each section its eligible users; an assignment action refetches only the rows. When only the user list fails, the rows and their actions stay (shown by user id) and the picker is replaced by an error. A page-level test now covers `listUsers` rejecting. Done in `community-shared-user-list` (PR #431, spec `community-admin-ui`). Origin: `community-assignee-picker` Gentle review (R3-002), 2026-11-18.
- **EN-57** (web UX): the community details page listed representatives and technicians by raw user id and assigned one by typing a user id. Each row now shows the user's email (falling back to the id when the user is not in `GET /users`), and each section assigns by picking from a list of users with its eligible role, leaving out users who already have a row. Web only: the page reuses `GET /users`, which only `SYSTEM_ADMIN` reaches, like the page itself. Done in `community-assignee-picker` (PR #430, spec `community-admin-ui`). Origin: `ui-redesign-foundation` screens canvas, 2026-10-16.
- **EN-200** (security): the password reset request was also limited per email (3 per hour from any client), so anyone who knew a user's email could spend that limit from rotating IPs and keep the user from ever getting a reset link. The per-email limit is gone; only the per-client-key limit remains (10 per 15 minutes), and its 429 carries `Retry-After` equal to its own window. `PASSWORD_RESET_EMAIL_RATE_LIMIT_*` are no longer read, so a leftover value cannot stop startup. Accepted trade-off: a client with many addresses can send many reset emails to one inbox, with no access to the account. Done in `reset-email-limit` (PR #429, spec `authentication`). Origin: `password-reset` cumulative T2 native review (R4-email-limit-targeted-lockout), 2026-11-15.
- **EN-193** (web UX): the new-user form showed one generic message on any client-side validation failure, so a 9-character password (`Admin123!`) read as the email being rejected. Each failing field (email, password, maintenance company) now shows its own i18n message next to it, mapped from the schema issue path rather than the schema's English message, and the password rules are stated under the field before submission (the reset page's pattern). The alert above the form now reads "Fix the fields marked below." The edit form's email-only message is unchanged. Done in `user-create-field-errors` (PR #428, spec `user-admin-ui`). Origin: production use, 2026-11-14.
- **EN-197** (api robustness): the reset request does its lookup, token and send in the background, so a deploy that stopped the API right after a request could drop an email already answered `202`. `RequestPasswordResetUseCase` now implements `onModuleDestroy` and waits for that work for up to 8 s, below Docker's 10 s stop grace (a fixed warning is logged if the timeout wins), and `main.ts` calls `enableShutdownHooks()`. Done in `password-reset` (PR #420). Origin: `password-reset` T2, 2026-11-15.
- **EN-92** (operations): the production site is monitored from outside.
  `.github/workflows/production-check.yml` runs `deploy/check-production.sh`
  every 15 minutes (and by hand): it fails when `/api/health` does not answer
  200 with `"status":"ok"` and `"db":"ok"` over trusted HTTPS after three
  tries, or when the certificate expires within 14 days, and GitHub's
  failed-run email is the alert (spec `deployment`, "Production
  monitoring"). CI tests the script against a fake site
  (`deploy/test-check-production.sh`). The API's Compose healthcheck, with
  Caddy waiting for it, came first (`en-92-healthchecks`, PR #415). Done in
  `en-92-monitoring` (PR #416).
  Original entry: the production stack has no monitoring or alerting:
  nothing reports a down API, a restart loop after a failed migration, or an
  expiring certificate. Origin: `deployment` (S11) and its pre-push review,
  2026-10-25.

- **EN-91** (delivery): the server runs the images CI publishes instead of
  building them. `docker-compose.prod.yml` names
  `ghcr.io/bcnsynergy/sf-manager-<app>:${IMAGE_TAG:-local}` for the API and
  web services and keeps their `build:`, so `up -d --build` (smoke test,
  developer machine) still works; `prod.env` sets `IMAGE_TAG` to
  `sha-<commit>` of the checkout, and the README deploy and upgrade steps pull
  that tag (spec `deployment`). Each tag is one `linux/amd64` + `linux/arm64`
  image since `en-91-multi-arch` (PR #413), confirmed by its first green
  `main` run (`imagetools inspect` lists both platforms) for the Oracle Cloud
  Ampere (arm64) host. Deploying from CI moved to EN-185. Done in
  `en-91-registry-deploy` (PR #414).
  Original entry: CI builds both images, smoke-tests the stack and publishes
  the images to GitHub Container Registry (`en-91-ci-images`, #291), but
  nothing deploys them: the operator still builds on the server with
  `docker compose ... up -d --build`. Origin: `deployment` (S11),
  2026-10-25. Arm64 requirement added 2026-11-05 (`en-91-arm64-note`, PR
  #339).

- **EN-93** (delivery): the API image is now a two-stage build. `build`
  compiles the API, the validation package and the admin seed
  (`apps/api/tsconfig.seed.json`, run through `PRISMA_SEED_COMMAND`);
  `runtime` installs production dependencies only, with the Prisma CLI moved
  to them. 1.63 GB to 947 MB; the Prisma CLI and its engines are most of
  what is left (EN-183). `deploy/smoke-test.sh` now runs the documented
  admin seed command, since no build step executes the compiled seed
  (spec `deployment`). Done in `en-93-api-image-size` (PR #412).
  Original entry: The API image is about 1.7 GB because it ships dev
  dependencies, sources and tests: the Prisma CLI (`migrate deploy`) and
  ts-node (admin seed) are dev dependencies. A multi-stage build with a
  pruned runtime (Prisma CLI kept, seed compiled to JavaScript) would shrink
  it. Evidence: `apps/api/Dockerfile`. Origin: `deployment` pre-push review,
  2026-10-25.

- **EN-73** (web UI): Activate on a draft template is now disabled while
  the question selection has unsaved changes, with a localized "save the
  question selection before activating" message (spec
  `review-template-admin-ui`). Done in `en-73-activate-unsaved` (PR #411).
  Original entry: On a draft template, Activate activates the last
  saved question selection. Picker changes not yet saved are silently
  dropped, with no warning or prompt to save first. Options: disable
  Activate while the selection is unsaved, or warn in the confirmation.
  Either changes observable behavior, so it edits the spec. Evidence:
  `apps/web/src/pages/ReviewTemplateDetailPage.tsx` (`confirmActivate`).
  Origin: `ui-restyle-review-template-detail` PR 1 analysis, 2026-10-20.

- **EN-181** (api): the throttle key hasher is now built once, by
  `ThrottleKeyModule` as the `THROTTLE_KEY_HASHER` provider, and injected
  into both the `ThrottlerModule` storage and `LOGIN_FAILURE_LIMITER`;
  `app.module.spec.ts` checks both share that instance. Done in
  `en-181-throttle-key-hasher` (PR #410).
  Original entry: `auth.module.ts` builds the throttle key hasher twice,
  `createThrottleKeyHasher(getThrottleKeySecret())` in the
  `ThrottlerModule.forRootAsync` factory and in the `LOGIN_FAILURE_LIMITER`
  factory. Both counters must use the same secret, but nothing ties the two
  calls together; a later change to one (for example key rotation) could
  drift silently. Build it once, for example as a `THROTTLE_KEY_HASHER`
  provider that the limiter factory injects and that the throttler factory
  reaches through `forRootAsync` `imports`/`inject`. This also closes a
  test gap: `app.module.spec.ts` "refuses to boot without
  THROTTLE_KEY_SECRET" still passes if only one factory stops reading the
  secret (the integration test "keys both counters" catches it). Origin:
  `en-6-throttle-key-hmac` native review, finding `R2-001`, and fresh
  review `S-2`, 2026-11-12.

- **EN-180** (api): `JWT_SECRET` and `THROTTLE_KEY_SECRET` now need at
  least 32 characters and no surrounding whitespace, and
  `THROTTLE_KEY_SECRET` must differ from `JWT_SECRET`; otherwise the API
  refuses to start (shared `readSecret`, deployment spec "Secret
  strength"). Done in `en-180-secret-strength` (PR #409). Original entry:
  `getThrottleKeySecret()` refuses only a missing or empty
  `THROTTLE_KEY_SECRET`. A short or whitespace-only secret, or one equal to
  `JWT_SECRET`, is accepted, although the docs ask for 32 random bytes kept
  apart from `JWT_SECRET`. With table or log access and one known email or
  IP, a weak secret can be brute-forced offline, which undoes EN-6. Enforce
  a minimum length (and reject a value equal to `JWT_SECRET`) at boot; this
  changes the deployment spec. `JWT_SECRET` has no minimum either, so
  consider both together. Evidence:
  `apps/api/src/modules/auth/infrastructure/config/throttle-key.config.ts`.
  Origin: `en-6-throttle-key-hmac` native review, findings `R1-001` and
  `R3-002`, 2026-11-12.

- **EN-6** (api): throttle counter keys are now HMAC-SHA-256 under the new
  required `THROTTLE_KEY_SECRET` (per client key and per email, stored and
  logged), and the API refuses to boot without it. Old unkeyed rows expire
  on their own. Done in `en-6-throttle-key-hmac` (PR #408). Original entry:
  Hash the throttle key with an HMAC (secret-keyed) instead of
  the library's unsalted SHA-256. An IPv4 key has only 2^32 values, so the
  stored hash can be enumerated: today the key is pseudonymized, not
  anonymized, at rest. Evidence:
  `apps/api/src/modules/auth/infrastructure/persistence/prisma-throttler-storage.adapter.ts`
  (key stored as received from the library). Origin:
  `login-rate-limit-hardening` reviews and `sdd-verify`, 2026-10-12.
  Extended by `login-account-lockout` (#214, 2026-10-14): the per-email
  limiter stores `sha256("login-email:" + email)` and logs the same hash on
  the block transition, so anyone who can read the table or the application
  logs can hash candidate emails and learn which accounts were targeted. An
  HMAC should cover both the stored key and the logged value. Evidence:
  `apps/api/src/modules/auth/infrastructure/persistence/prisma-login-failure-limiter.adapter.ts`.

- **EN-179** (web): edge cases of the lock-holder check added by EN-177
  (`requestLockWithin`, `lockHolder` in `apps/web/src/api/client.ts`). (A
  lock held only in shared mode is followed by the lowest shared holder's
  `clientId`, like a moving queue; tests now pin that changing shared
  holders keep the refresh waiting, that the same shared holder at two
  checks, listed in any order, gives up, and that the lowest id decides.) (A `query()` that hangs adds up
  to `LOCK_QUERY_TIMEOUT_MS`, 1 s, to each check, and the next check is
  due 9 s after it decides; the spec now says each check can decide up to
  1 second late and that the delay carries over, rather than starting each
  query early, which would make a normal check decide before 9 s.)
  Done in `en-179-lock-edges`, PR #407. Origin: `en-177-lock-progress`
  (PR #405) Gentle AI review, 2026-11-11.

- **EN-178** (web): two defensive branches no test could reach.
  (`withRefreshLock` mapped an `AbortError` to `ApiError(0)` only while the
  lock was still queued, through a `granted` flag; `postRefresh` turns every
  error of a granted refresh into `ApiError`, so the flag guarded an
  impossible case and is gone.) (`LoginPage` had stopped treating an
  `ApiError` with status 0 as unavailable, because `AuthProvider.login`
  never throws one; it does again, so such an error can never read as wrong
  credentials, and the mapping now lives in `pages/login-error-key.ts` with
  a unit test covering status 0, 4xx, 429, 5xx, a network failure and an
  unreadable answer.) Done in `en-178-defensive-branches`, PR #406. Origin:
  `en-174-lock-deadline` (PR #402) and `login-unavailable` (PR #403)
  Gentle AI reviews, 2026-11-11.

- **EN-177** (web): several tabs loading at once could show "Cannot
  reach the server" instead of signing in. The load-time session check
  (`AuthProvider`) calls `refreshSession()` directly after a 401 from
  `/auth/me`, without first waiting for another tab's refresh, so each tab
  queues its own exclusive refresh. Since `en-174-lock-deadline` (PR #402)
  a refresh not granted the lock within 9 s is abandoned as unavailable,
  and that 9 s covers every refresh queued ahead of it: with five tabs
  restored together and an API taking about 2.5 s per refresh, the fourth
  and fifth show the unavailable page and need "Try again". The wait
  cannot tell a frozen tab from a long legitimate queue. Fixed in
  `en-177-lock-progress`, PR #405: every 9 s the waiting refresh checks
  which tab (Web Locks `clientId`) holds the lock and keeps waiting while
  it changes, giving up only when the same tab has held it for 9 s, or
  when the browser does not report the holder. A call waiting for another
  tab's refresh keeps its fixed 9 s cap and then refreshes itself. Two
  refreshes in a row from the same other tab would look like one holder,
  but a tab has at most one refresh in flight and the queue is first in,
  first out, so its next refresh queues behind this one. Origin: `en-174-lock-deadline` (PR #402) fresh review,
  2026-11-11.

- **EN-176** (api): costs and partial failures of the session check added
  by EN-174. (`AuthenticatedGuard` made three database round trips in a
  row on every authenticated request; the jti and session checks now run
  together. And a logout whose server-side revocation failed answered 500
  without clearing the cookies, so the browser kept the session; it now
  clears them and still answers 500.) (`PrismaRefreshTokenStore.isFamilyEnded`
  sorts the family's rows by `revokedAt`, up to about 700 consumed tokens
  per family. Measured on the dev database with `EXPLAIN ANALYZE` in a
  rolled-back transaction, a 701-row family among about 100 000 rows: the
  current query uses the `familyId` index and a top-N heapsort (25 kB) in
  0.40 ms; two `EXISTS` checks instead took 0.89 ms. No change. The guard's
  two checks at once take two pooled connections for under a millisecond
  each; reopen if pool saturation shows up.) All done or closed in
  `en-176-guard-logout`, PR #404. Origin: `en-174-session-revocation`
  (PR #401) Gentle AI review, 2026-11-11.

- **EN-175** (web): the login page showed "Invalid email or password." when
  the API could not be reached: `LoginPage.tsx` mapped every login error
  other than 429 to `auth.loginFailed`, including a network failure (the
  login `fetch` rejects) and a 5xx, so a user with the right password was
  told it was wrong while the API was down or restarting. The
  authentication spec's scenarios named only the 401 and 429 cases, and
  its requirement text ("one generic error on server rejection") could be
  read to cover a 5xx. The login page now shows "Cannot reach the server.
  Please try again in a moment." (EN, ES and CA) for a network failure, a
  5xx or an unreadable answer, and the spec names that case; done in
  `login-unavailable`, PR #403. Origin: `en-142-login-waits-refresh`
  (PR #398) browser check, 2026-11-11, with the dev API down.

- **EN-174** (web/api): leftovers of EN-142's logout and login waits.
  (A refresh that another tab started after `settleRefresh` checked the
  lock, or one still running when the 9 s cap ended the wait, could land
  after the logout with a new access token, a jti the logout never saw,
  and keep the session usable for up to `JWT_EXPIRES_IN`. Done in
  `en-174-session-revocation`, PR #401: every access token names its
  refresh session (`sid` claim), logout ends that session, and
  `AuthenticatedGuard` rejects any access token of an ended session.)
  (`settleRefresh` waited for this tab's own refresh without a cap,
  including its time queued for the cross-tab Web Lock, so a tab frozen
  while holding the lock could block login and logout. Capping that wait
  was not safe for login: the late refresh would belong to the previous
  session, which the login does not revoke, and could overwrite the new
  session's cookies. Instead the refresh itself is bounded: a refresh not
  granted the lock within 9 s is abandoned before it sends anything and
  counts as unavailable, and a call waiting for another tab's refresh
  stops after 9 s too. Done in `en-174-lock-deadline`, PR #402.) Origin:
  `en-142-login-waits-refresh` (PR #398) fresh review and
  `en-142-logout-other-tabs` (PR #399), 2026-11-11.

- **EN-142** (web): silent-refresh follow-ups from the TD-5 PR 3/3
  pre-push review. (A tab that waited on the `sf-manager.refresh` Web Lock
  no longer rotates once more: it retries with the other tab's cookies
  first, done in `en-142-wait-other-tab`, PR #388.) (The idempotent
  replay on the API for a refresh whose answer stalls past 10 s after the
  token was consumed was dropped on 2026-11-09, `en-142-replay-decision`,
  PR #380: the API stores only token hashes, so a replay would have to
  honour the spent token while its successor is unused, which lets a thief
  holding it keep the session until the real client next refreshes and
  delays ADR-011's reuse detection. The case is rare and costs one login;
  reopen with production evidence.) (The load-time case, where a 5xx or network error from the
  restore showed the login page even with a valid refresh cookie, was fixed
  by `session-restore-unavailable`.) (A refresh that the load-time session
  check started before a login is shared single-flight, so it could finish
  after the login and its `Set-Cookie` overwrite the login's cookies;
  `session-check-tidy` (EN-166) only stopped a superseded check from
  starting one. Login now cancels the check and waits for a refresh in
  flight (`settleRefresh`) before calling the login endpoint, done in
  `en-142-login-waits-refresh`, PR #398. Accepted trade-off from its fresh review: a
  signed-in user who opens `/login` while the check is pending and then
  fails a login is treated as signed out (protected pages redirect to
  `/login`, or show it instead of "Cannot reach the server") until a
  reload.) (The test-quality and duplicated-constant follow-ups were done in
  `en-142-web-hygiene`, PR #379.) (Logout waited only for this tab's refresh in flight and for other tabs' refreshes a call here was waiting for; a refresh committed in another tab just before the logout could still set its cookies after it, and its new access token, whose jti the logout never saw, kept the session usable for up to `JWT_EXPIRES_IN`. `settleRefresh` now also waits, up to 9 s, for any tab's refresh it sees on the `sf-manager.refresh` Web Lock, done in `en-142-logout-other-tabs`, PR #399.) (When the session changes during a refresh that turns out unavailable, the caller now gets the 401 the spec names instead of the refresh's `ApiError` (0 or 5xx), done in `en-142-stale-unavailable`, PR #396.) (In a browser without Web Locks (Safari < 15.4) a third tab refreshing at once gets 401 `superseded`, which the web treats as a refusal although the cookie is still valid; a reload restores the session. Closed as outside the supported browsers on 2026-11-11, `en-142-safari-no-locks`, PR #397: the web declares no browser support policy apart from its build target, and `apps/web/vite.config.ts` sets no `build.target`, so Vite compiles for its default `baseline-widely-available` (Chrome 111+, Edge 111+, Firefox 114+, Safari 16.4+), all of which have Web Locks. That target sets the syntax the code is compiled for, not a gate: an older browser may still load the app, but it is unsupported; and Web Locks exist only in a secure context, which production always is (Caddy serves HTTPS) and localhost is too. Fixing it would mean exposing the `superseded` reason in the refresh 401, which is the same bare 401 for every reason on purpose, or retrying after every refusal. Reopen if `build.target` is lowered below Safari 15.4 or the web is served over plain HTTP on another host.) (The client-deadline finding was done in `en-142-refresh-deadline`, PR #394: the refresh deadline, which counts from the first send while the API grace starts at `rotatedAt`, is now 9 seconds instead of 10, leaving a second of margin.) Origin:
  `td-5-refresh-token-rotation` PR 3/3 pre-push review, 2026-11-02. All items done or closed
  by 2026-11-11; what was left became EN-174, done in
  `en-174-lock-deadline` (PR #402).

- **EN-173** (web/api config): the web refresh deadline
  (`REFRESH_TIMEOUT_MS`, 9 s, `apps/web/src/api/client.ts`) is a fixed
  number, while the API's `REFRESH_TOKEN_REUSE_GRACE` is configurable (10 s
  by default; values such as `5s` are accepted, and `0s` turns the grace
  off). An operator who sets the grace below about 10 s brings back the
  late-retry revoke that `en-142-refresh-deadline` (PR #394) fixed. The
  README row for `REFRESH_TOKEN_REUSE_GRACE` now says that the web gives up
  on a refresh after a fixed 9 s and assumes a grace of at least 10 s.
  Deriving the web deadline from the configured grace was not done: the API
  would have to expose its configuration to the web for one rarely changed
  value. Done in `en-173-grace-note`
  (PR #395), 2026-11-11.

- **EN-171** (validation tooling): `packages/validation` now declares
  `vite` (`^8.3.6`, the version `apps/web` uses) as a devDependency, since
  vitest 5 lists it only as a peer; before, its tests ran only because the
  `vite` of `apps/web` was hoisted to the root `node_modules`. The lockfile
  keeps vite 8.3.6 and only drops the `"peer": true` marks on the optional
  rolldown and lightningcss platform packages. Done in `validation-vite`
  (PR #393), 2026-11-10.

- **EN-166** (web): the load-time session check in `AuthProvider` is
  cancelled when superseded: a login, a newer check ("Try again") or an
  unmount aborts its `/auth/me` request, and a superseded check that still
  gets a 401 no longer calls `refreshSession` with the pre-login cookie. The
  mount effect returns that cancel as its cleanup (unmount, StrictMode's
  discarded first run). `HTTP_SERVER_ERROR` is now `HTTP_SERVER_ERROR_MIN`
  in `AuthProvider` and `api/client`; the `SESSION_CHECK_TIMEOUT_MS` comment
  says it covers "Try again" and is restated in the authentication spec. An
  `App` test pins "another 4xx signs the visitor out" through the real
  `ProtectedRoute`. A refresh the check had already started before a login
  is shared single-flight and still finishes; that case belongs to EN-142.
  Done in `session-check-tidy` (PR #377), 2026-11-09.

- **EN-162** (web tests): `App.test.tsx` now renders the shipped default
  `App` (data router: `createBrowserRouter` and `RouterProvider` from
  `react-router/dom`) against the jsdom URL, for `/login` and for an unknown
  path with and without a session, which pins the router wiring. Both entry
  points render the same in jsdom, so the `react-router/dom` import is pinned
  by a `no-restricted-imports` rule in `apps/web/eslint.config.mjs` instead.
  Done in `not-found-route` (PR #374), 2026-11-09.

- **EN-161** (web): an unknown path renders a "page not found" view inside
  the authenticated layout (nav, localized message, link home) for any
  signed-in role, and redirects a visitor without a session to `/login`. A
  catch-all `*` route under `ProtectedRoute` in `AppRoutes`; spec
  `app-navigation` "An Unknown Path Shows a Not-Found Page". Done in
  `not-found-route` (PR #374), 2026-11-09.

- **EN-152** (api tests): The document/history-detail parity e2e in
  `apps/api/test/review-history.e2e-spec.ts` has a direct draft row,
  "document and history detail agree for technician, own draft session". It
  creates a draft, checks that both routes return 404 with the identical
  `REVIEW_SESSION_NOT_FOUND` body, and discards the draft in a `finally`.
  Done in `en-152-draft-parity-row` (PR #343), 2026-11-06.

- **EN-146** (api tests): `apps/api/test/auth.e2e-spec.ts` now hashes
  `ADMIN_PASSWORD` once in `beforeAll` and seeds users through file-level
  `seedUser(id, email)` and `seedAndLogin(id, email)` helpers, used by the
  admin seed, the TD-27 public no-lookup test and the live user check block.
  The file keeps its 12 tests, all passing. Done in
  `en-146-auth-e2e-seed-helper` (PR #333), 2026-11-04.

- **EN-150** (ci): The EN-149 build check, now "No test or seed helpers in
  API build", fails with an `::error::` annotation when `apps/api/dist` is
  missing, and also fails when the output contains a `seeding/` path, so a
  production import of `src/shared/seeding` is caught like one of
  `src/**/testing`. Verified by running the step's script on a missing,
  clean and leaking `dist`, and by importing a seeding file from `main.ts`:
  the build still passed and the check failed. Done in
  `en-150-build-guard-gaps` (PR #332), 2026-11-04.

- **EN-149** (api build): CI step "No test helpers in API build" runs after
  the build and fails, listing the files, when `apps/api/dist` contains a
  `testing/` path. It checks the emitted output, so it also catches a
  production import that pulls an excluded `src/**/testing` file back in.
  Verified by importing a testing helper from `main.ts`: the build still
  passed and the check failed. Done in `en-149-build-testing-guard` (PR #331),
  2026-11-04. EN-150 renamed the step to "No test or seed helpers in API
  build".

- **EN-148** (api tests): `withConflictRetry` now waits `baseDelayMs * n`
  (25 ms by default) before retry n, so a still-running concurrent
  transaction can finish instead of hitting the same cycle again, and its
  comment says that a transaction timeout (`P2028`), a dropped connection or
  any other error is not mapped to `TransactionConflictError` and is
  rethrown at once. Done in `en-147-conflict-retry-unit` (PR #329),
  2026-11-04.

- **EN-147** (api tests): `withConflictRetry` moved out of
  `prisma-user.repository.integration.spec.ts` into
  `users/infrastructure/persistence/testing/with-conflict-retry.ts`, with a
  unit spec that pins the retry branch CI never reaches: success on the
  first call, two conflicts then success (three calls, delays 25 and 50),
  the last conflict rethrown with no final wait, custom `attempts` and
  `baseDelayMs` honoured, and a non-conflict error rethrown without a
  retry. `sleep` is injectable, so the spec is instant.
  Mutating the bound, the rethrow or the delay fails it. Done in
  `en-147-conflict-retry-unit` (PR #329), 2026-11-04.

- **EN-145** (api tests): the `countActiveByRole()` soft-delete test now
  wraps its SERIALIZABLE `transactional()` call in a local
  `withConflictRetry` helper (three attempts). It retries only on
  `TransactionConflictError` and rethrows anything else and the last
  conflict; Postgres rolls the aborted transaction back, soft-delete
  included, so a retry starts clean. Checked by throwing a conflict after
  the soft-delete on the first attempt: the test passes with the retry and
  fails with one attempt. Done in `en-145-count-conflict-retry` (PR #328), 2026-11-04.

- **EN-144** (api tests): the `countActiveByRole() excludes soft-deleted
users` case now runs both counts and the soft-delete inside one
  `repository.transactional()` call (SERIALIZABLE), so both reads see the
  same snapshot and a MANAGER committed by another worker cannot shift the
  delta; it no longer depends on `--runInBand`. After the transaction it
  also checks through the root client that the soft-deleted row is gone
  from `findById`. Checked with a probe that
  inserts a MANAGER from a second connection between the reads: the old
  test failed (`Expected: 0, Received: 1`), the new one passes. Done in
  `en-144-scoped-manager-count` (PR #326), 2026-11-04.

- **EN-143** (api tests): `auth.config.spec.ts` now pins the two remaining
  branches of `assertIsOrigin`: an explicit default port
  (`https://app.example:443`, `http://app.example:80`) is rejected with a
  suggestion that omits the port, and a URL with an opaque origin
  (`file:///x`) is rejected without a suggestion. The no-suggestion cases
  compare the whole message, so a stray "did you mean" fails them. A
  wildcard or comma-separated `CORS_ORIGIN` booted before EN-140 and is now
  rejected; that is not a regression, because `cors` sends a string origin
  verbatim and browsers compare it exactly, so it never worked. Done in
  `en-143-assert-origin-tests` (PR #322), 2026-11-02.

- **EN-140** (api, docs): `apps/api/.env.example` lists the six refresh
  variables and `JWT_EXPIRES_IN` with their defaults (edited by the user;
  the agent cannot edit that file). `CORS_ORIGIN` must now be a serialized
  origin: a trailing slash, a path, upper-case letters or a non-URL stop the
  API at boot with an error naming the value and, when it can be derived,
  the expected origin (`authentication` spec, CORS Configuration). The
  refresh e2e suite now covers over HTTP the grace exchange and
  `superseded` (a second app booted with a 10 s grace), logout with both
  cookies, the revoked family of a deleted user and the refreshed JWT's
  `role` claim. Done in `en-140-refresh-leftovers` (PR #321), 2026-11-02.

- **EN-129** (web): the organization profile asks before any in-app
  navigation ("Change logo", a nav link, back/forward) while the form holds
  unsaved edits; cancelling keeps them, confirming leaves without saving.
  The app now runs on a data router (`createBrowserRouter`, one catch-all
  route rendering `AppRoutes`, no loaders or actions) so the page can use
  `useBlocker`. Reload and tab close are EN-131. Done in
  `en-129-unsaved-changes-guard` (PR #317), 2026-11-01.

- **EN-121** (deploy tests): the `BACKUP_RETENTION_DAYS=x` service case in
  `deploy/test-postgres-backup.sh` no longer waits out its 30-second
  `timeout` when the script wrongly starts its loop. A `sleep` placed first
  on `PATH` exits 99, so the loop fails right after its first cycle with
  "started its loop"; the timeout stays as a backstop against a hang. Done
  in `en-121-retention-loop-fast-fail` (PR #313), 2026-10-31.

- **EN-127** (web): the logo has a page of its own,
  `/organization-profile/logo`, which uploads and removes it. The profile
  page shows the logo, or says there is none, with a "Change logo" button
  (a button-styled link, like the page's other actions) to that page, and
  keeps to its data and its save button. Done in `en-127-logo-page` (PR
  #316), 2026-11-01.

- **EN-118** (deploy): closed without a change, by decision.
  `offsite-copy.sh pull` keeps overwriting a local backup of the same name
  with the bucket's copy. When restoring, the local file may be the damaged
  one and the bucket's copy should win, and the README's pull step is for
  restoring on a new server, whose `backups/` is empty. Backup names carry
  their timestamp and an upload never replaces a copy, so the same name is
  always the same backup. Revisit only if pulling into a populated directory
  becomes a normal step. Decided in `en-118-offsite-pull-overwrite` (PR
  #312), 2026-10-31.

- **EN-126** (API tests): the e2e rejection table now has one row for an
  SVG preceded by a no-break space (EN-124) and one for an SVG whose
  attribute is glued to the previous value (EN-125), so both rules are
  proven to return 400 `LOGO_UNSUPPORTED_FORMAT` over HTTP. Done in
  `en-126-svg-e2e-rejections` (PR #310), 2026-10-31.

- **EN-125** (API): SVG logo detection now requires each attribute of the
  `<svg>` root to be followed by XML whitespace, `>` or `/>`, as XML does,
  so `<svg width="10"xmlns="http://www.w3.org/2000/svg"/>` is rejected.
  Done in `en-125-svg-attribute-separator` (PR #309), 2026-10-31.

- **EN-124** (API): SVG logo detection now counts only XML whitespace
  (space, tab, CR and LF) before and inside the `<svg>` root tag, and
  accepts one byte order mark only at the very start; a no-break space, a
  line separator or a second byte order mark rejects the file, also inside
  an attribute name. Done in `en-124-svg-xml-whitespace` (PR #308), 2026-10-31.

- **EN-109** (feature): SVG organization logos are accepted. A file counts
  as SVG when it is UTF-8 text with an `<svg>` root in the SVG namespace
  and no DOCTYPE or entity declaration. It is stored as uploaded, and both
  logo reads serve every logo with
  `Content-Security-Policy: default-src 'none'; sandbox` and
  `X-Content-Type-Options: nosniff`, so a script in it never runs; pages
  show it through `<img>`. The file picker offers SVG. Done in
  `en-109-svg-logos` (PR #307), 2026-10-30.

- **EN-113** (tests): `organization-profile.module.spec.ts` now proves
  that `ORGANIZATION_LOGO_READER` resolves to the same
  `GetOrganizationLogoUseCase` instance, as it does for
  `ORGANIZATION_PROFILE_READER`. Done in `en-113-logo-reader-wiring`
  (PR #306), 2026-10-30.

- **EN-117** (deploy): `restore` extracts the files archive into
  `/files/.restore.partial` first and only then swaps it in by renames, so
  an archive that cannot be extracted, such as on a full disk, leaves the
  uploaded files as they were and says so. Backups exclude that directory
  and a restore removes a leftover one. Done in
  `en-117-restore-files` (PR #305), 2026-10-30.

- **EN-119** (deploy tests): `deploy/smoke-test.sh` adds a Compose
  override that mounts a volume at `/backups` for the backup and offsite
  services, so a local run no longer leaves dumps in the checkout's
  `backups/`. Done in `en-117-restore-files` (PR #305), 2026-10-30.

- **EN-120** (deploy tests): the smoke test's restore check also writes
  an uploaded file as the API's user before the dump, changes it, and
  checks that the restore brings it back with that owner. Done in
  `en-117-restore-files` (PR #305), 2026-10-30.

- **EN-115** (API): `LogoFileInterceptor` now answers busboy's
  `Malformed content type` with `LOGO_FILE_MISSING`, the code the spec gives an
  unparseable content type, instead of `LOGO_UPLOAD_INVALID`. The branch
  stays defensive, since multer normally drops those requests first. The
  controller and the interceptor share `logoFileMissingError()`. Done in
  `en-115-logo-interceptor` (PR #304), 2026-10-30.

- **EN-116** (tests): unit tests now cover `LogoFileInterceptor.intercept`
  with the base class's `intercept` (multer) stubbed: the accepted request
  passes through, both busboy content-type errors are translated, and any
  other error is rethrown unchanged. Done in
  `en-115-logo-interceptor` (PR #304), 2026-10-30.

- **EN-105** (deployment tests): CI runs ShellCheck on `deploy/*.sh`, and
  `deploy/test-postgres-backup.sh` and `deploy/test-offsite-copy.sh` test
  the backup and off-site copy scripts against throwaway containers (a
  Postgres, and `rclone serve s3` as the bucket), covering the scenarios of
  "Database backups" and "Off-site backup copies". `deploy/smoke-test.sh`
  now also restores a dump taken before the newest migration and checks
  that the API applies it. Done in `en-105-deploy-tests` (PR #303),
  2026-10-30.
- **EN-104** (deployment): an `offsite` service (rclone) copies the dumps
  and files archives in `backups/` every hour to an S3-compatible bucket at
  another provider, encrypted with `OFFSITE_ENCRYPTION_PASSWORD` before they
  leave the server. It is off until every `OFFSITE_*` value is set, only
  adds files (expiry is the bucket's lifecycle rule), and `pull` downloads
  and decrypts the copies for a restore. Done in `en-104-offsite-backups`
  (PR #302), 2026-10-29.
- **EN-114** (API): a logo removal clears the key only if it is still the
  one it read, with one conditional write (`updateManyAndReturn` on the expected
  key). An upload that recorded a new logo in between wins: the removal
  writes and deletes nothing and answers 200 with `hasLogo: true`, so the
  upload is no longer silently undone and its file no longer orphaned. Done
  in `en-114-logo-removal-race` (PR #300), 2026-10-29.
- **EN-112** (API): a logo read that finds its file deleted by a replacing
  upload reads the key once more and serves the new logo, instead of
  answering 404. One retry only. Covers the document logo read too, which
  uses the same use case. Done in `en-112-logo-read-race` (PR #298), 2026-10-27.
- **EN-111** (API): the logo upload's edges are hardened. A file counts as
  PNG, JPEG or WebP only with its image header and a size above zero (read
  by hand, no new dependency), and a form with the file in another field, a
  second file or any text field gets 400 `LOGO_UPLOAD_INVALID`. Decoding
  the whole image on upload was deliberately left out: a file with a valid
  header but broken pixel data is still accepted, and the web hides an
  image that fails to load. Done in `en-111-logo-upload-edges` (PR #297), 2026-10-27.
- **EN-110** (feature): the organization logo can be removed without
  uploading a new one: `DELETE /organization-profile/logo`
  (`organizationProfile:update`) and a confirmed Remove control on the
  profile page. Done in `en-110-remove-logo` (PR #296), 2026-10-27.
- **EN-95** (delivery): `node:24-bookworm-slim`, `caddy:2-alpine` and
  `postgres:18-alpine` are pinned as `tag@sha256:digest` in both Dockerfiles
  and both compose files, and `.github/dependabot.yml` checks weekly and
  opens one PR per image when a pinned tag gets a new digest (majors
  ignored: a Postgres major needs a dump and restore). Done in
  `en-95-pin-base-images`, PR #290.
- **EN-94** (security): Caddy now sends `X-Content-Type-Options: nosniff`
  and `Referrer-Policy: strict-origin-when-cross-origin` on every HTTPS response,
  HSTS (`max-age=31536000`) unless the site is `localhost`, and a strict
  Content Security Policy outside `/api/*`. The web app sets Zod's
  `jitless` mode so its `new Function` probe is not reported as a CSP
  violation. Done in `en-94-security-headers`, PR #289.
- **EN-96, EN-97, EN-98** (web tests): `checkAppNavPrintSuppression` failed,
  on the safe side, for rules that cannot show the chrome in print (a
  descendant rule after the hide, a hiding rule that nests CSS, an
  `!important` show in `@media screen` or on a descendant, an `!important`
  hide followed by a plain hide) (EN-96); ignored specificity, so a more
  specific show such as `.shell .app-nav { display: flex !important }`
  passed (EN-97); and missed an `!important` show in a later conditional
  print block (EN-98). It now parses the stylesheet with `postcss` and
  models the cascade in print: each rule is read with its media context,
  resolved nesting, the subject of its selector, its specificity and its
  own `display` declaration, and the hide must outrank every show that may
  apply in print by `!important`, specificity, then order. Nested `&`, and
  declarations directly in a group rule nested in a style rule, take the
  `:is()` specificity of the whole parent selector list. A hide on a
  compound selector (`nav.app-nav`) still fails on purpose: the check
  cannot know which element carries the class. Done in
  `print-check-cascade`, PR #286.

- **EN-90** (web tests): `checkAppNavPrintSuppression` misread a few
  selector and declaration shapes and passed them: a descendant hiding rule
  (`.foo .app-nav { display: none }`), a rule that overrides its own hide
  (`display: none; display: block`), a custom property
  (`--nav-display: none`), and an earlier `display: block !important` show.
  It now reads each rule's declarations: only `display` itself counts, the
  last `!important` one wins (else the last one), a hiding rule must name
  the selector itself in its list, and an earlier `!important` show fails
  the check unless the print hide is `!important` too. A custom property no
  longer counts as the screen rule either. Done in
  `en-90-print-check-declarations`, PR #285.

- **EN-80** (web UI): On a long form at phone width, the review session
  element page's save confirmation sat above the form, out of view of the
  Save button just pressed, and stayed up (with Continue as the primary
  action) when the user then edited the answers. The confirmation now sits
  between the questions and Save, and any edit (an answer, the unreviewed
  toggle, the observations) withdraws it and makes Save primary again; the
  `review-session-ui` spec says so. Done in `en-80-save-confirmation`,
  PR #284.

- **EN-89** (web tests): `checkAppNavPrintSuppression` counts only a
  top-level `display: none` rule of a print block as hiding the chrome
  (`topLevelStyleRules`), so a hiding rule nested in `@media` or `@supports`
  inside a plain block no longer counts. The search for a later rule starts
  after the block's last hiding rule, so a block that hides and then shows
  the chrome fails, and of a later hiding block only the part up to its own
  last hiding rule is cut. Done in `en-89-print-check-rule-order`, PR #282.

- **EN-88** (web tests): `checkAppNavPrintSuppression` reports an unclosed
  block with the `printBlocks` message, which names its query (for
  `@media screen, print`, "The @media screen, print block is not properly
  closed."). Done in `en-87-print-check-conditions`, PR #281.
- **EN-87** (web tests): `printBlocks` tells whether a block applies whenever
  the page prints (`alwaysApplies`: a plain `print`/`only print` query, not
  nested in another rule). `checkAppNavPrintSuppression` takes the last such
  block hiding the chrome as the one that wins in print, fails when the chrome
  is hidden only in conditional blocks, and ignores later blocks that hide it
  again when looking for a rule after it. Done in
  `en-87-print-check-conditions`, PR #281.
- **EN-84** (web tests): `printBlocks` skips `@media` inside strings, ends an
  unterminated string at the newline as CSS does, resumes after each print
  block so a nested one is not returned twice, and names the media query of
  an unclosed block. `checkAppNavPrintSuppression` asks for the screen rule
  before the last block hiding the chrome, which wins the tie in print, so a
  screen rule between two hiding blocks passes. Done in
  `en-84-print-check-edges`, PR #280.
- **EN-86** (docs): ADR-006's addendum now says per-slice design happens in
  the slice's feature document and spec edits (ODD), naming the
  `sdd-spec`/`sdd-design` phases only as what it was until 2026-10-22. Done
  in `en-85-sdd-docs-followups`, PR #279.
- **EN-85** (docs): `CLAUDE.md` ("Keeping `openspec/specs/` Current") now
  asks for RFC 2119 keywords (MUST, SHALL, SHOULD, MAY) in spec
  requirements, next to the Given/When/Then rule, so the rule no longer
  lives only in the unread `openspec/config.yaml`. Done in
  `en-85-sdd-docs-followups`, PR #279.
- **EN-79** (docs): ADR-016 (strict TDD in `sdd-apply` / `sdd-verify`) is
  marked superseded by the ODD test-first policy, in the ADR and in
  `docs/adr/INDEX.md`. `openspec/config.yaml` opens with a comment that the
  SDD tooling is gone and nothing reads it, and its context no longer says
  only the health-check slice exists. Done in `en-79-sdd-docs`, PR #278.
- **EN-83** (web tests): `printBlocks` now reads every `@media` whose query
  list has a `print` media type (`print and (...)`, `only print`,
  `screen, print`), and leaves comment markers and braces inside strings
  alone. `checkAppNavPrintSuppression` reads every print block through it:
  the chrome must be hidden in one, its screen rule must come before the first
  block hiding it, and no rule for it may follow the last. Done in
  `en-83-print-block-detection`, PR #277.
- **EN-81** (web tests): The print CSS tests read the stylesheet through one
  shared helper, `printBlocks` (`apps/web/src/styles/print-blocks.ts`), which
  strips comments first and returns every `@media print` block, so a second
  print block or a brace in a comment no longer makes them pass or fail
  wrongly. Done in `en-81-print-css-blocks`, PR #276.
- **EN-82** (web a11y): The login page's errors (required fields, invalid
  email, failed or rate-limited login) now render as a danger `Alert` keyed
  by `useAlertMessage`, so a repeated error is a new `role="alert"` element
  that screen readers announce again; the page stores the message's i18n key,
  so a shown error follows a language switch. The `web-alert-announcements`
  spec no longer excludes the login page. Done in `en-82-login-alerts`, PR #275.
- **EN-76** (web a11y): Every action error on the design-system pages now
  renders through one `Alert` component with a key from `useAlertMessage`, so
  the same error shown again is a new `role="alert"` element and screen
  readers announce it again; the organization profile and review session
  element save confirmations appear inside a `StatusRegion`, a `role="status"`
  region that is on the page before them. Specified in the new main spec
  `web-alert-announcements`. The phone-width placement of the element page's
  confirmation was split out to EN-80, and the login page's errors to EN-82.
  Done in `alert-announcements`, PRs #271, #272, #273 and #274.
- **EN-78** (web a11y): The read-only element type term on the checklist
  question and inspectable element edit forms (EN-75) now ends with a colon in
  a `visually-hidden` span, so a screen reader no longer reads the term and
  the value as one run. Done in `en-75-read-only-type-field`, PR #269.
- **EN-75** (web): The checklist question and inspectable element edit forms
  now show the read-only element type as a field group like the other fields:
  an `sf-field` with a bold term (new `.sf-label` class, the global label
  weight) above its value, instead of a plain `Type: …` paragraph. Done in
  `en-75-read-only-type-field`, PR #269.
- **EN-74** (web a11y): On the maintenance company, checklist question and
  inspectable element edit forms, the page actions (Delete, and Decommission
  or Reactivate) no longer sit in the page header, where they came before the
  form fields in keyboard tab order. They now follow the form in their own
  `sf-actions` group, after its Save, with their failure alerts just above
  them; the header holds only the title. Done in `page-header`, PR #268.
- **EN-69** (web): The `sf-page-header` block with its `h1` that every page
  repeated (80 copies in 28 pages) is now one `PageHeader` component
  (`apps/web/src/components/PageHeader.tsx`): a title plus optional actions,
  passed through unchanged after the `h1`, so the rendered markup is the same.
  Done in `page-header`, PR #267.
- **EN-77** (web UI): The review session element page's read-only view of a
  completed session (TD-39) is now headed "Recorded element"
  (`reviewSession.element.readOnlyTitle`) instead of "Answer element"; the
  draft answer form keeps its heading. Done in
  `en-77-completed-element-heading`, PR #266.
- **EN-62** (web UI): `ConfirmDialog` now has the design system dialog: the
  `sf-dialog` surface, shadow and backdrop, a muted message, right-aligned
  actions with Cancel first, and a required `tone` prop (`danger` for
  removals, `primary` otherwise) passed by every caller. It is also named by
  its title for assistive technology. Done in `en-62-confirm-dialog-restyle`,
  PR #247.
- **EN-45** (api docs): The Swagger metadata for `managerCapabilities` (the
  `PATCH /users/:id` body and `UserResponseDto`) now lists
  `MANAGER_CAPABILITIES`, derived from a `Record<ManagerCapability, true>` in
  the domain, so a new capability fails to compile until it is listed and the
  OpenAPI enum follows. A spec checks both schemas against it. Done in
  `en-45-swagger-capability-enum`, PR #231.
- **EN-46** (api tests): `manager-capability.spec.ts` now also pins the
  lost-member case (`SoleCapability<never>`) with a fourth `@ts-expect-error`.
  Done in `en-46-lost-member-probe`, PR #230.
- **EN-26** (api tests): Widened the 1000 ms windows in the login-failure
  limiter integration spec to 3 s so the window-expiry tests no longer race a
  slow CI runner. Done in `login-account-lockout`, PR #214.
