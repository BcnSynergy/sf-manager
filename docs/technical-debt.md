# Technical Debt

Register of known technical debt in SF-Manager: shortcuts, gaps, and deferred
work that make the system harder to change, operate, or trust. Improvements
that add value without fixing a defect or gap live in
[enhancements.md](enhancements.md).

## How to use this file

- Each item has a stable ID (`TD-<n>`). IDs are never reused or renumbered.
  Commits, PRs, ADRs, feature documents and specs refer to items by this ID.
- New items go at the end of the matching severity section with the next free
  number. Include the evidence (file path, line, or source review) and the
  origin (which change or review found it).
- When an item is resolved, move it to **Resolved** with the change name and PR
  numbers. Do not delete it.
- Severity: **Medium** affects users, security, or correctness; **Low** affects
  maintainability, test quality, or operations.

Inventory first verified 2026-10-06 at `main` `b0276b7`; migrated from the
project's Engram memory on 2026-10-09.

## Open

### Medium

- **TD-53**: Brevo rewrites the password-reset link through its click-tracking
  redirector (`…sendibt3.com/tr/cl/…`), so the single-use reset token (in
  the link's fragment) passes through and may be logged by Brevo before the
  user reaches `sfmanager.bcnsynergy.com`. Found on the first production
  email (password-reset S7, 2026-11-15). Brevo has no per-message SMTP
  header to turn tracking off; account-wide disabling is reportedly on
  request, possibly Enterprise only. Brevo's "anonymous email tracking"
  (help article 11643306229906, checked 2026-11-20) can be turned on for
  transactional mail separately from campaigns, but it only anonymizes data
  that identifies the recipient (for example their email or IP address).
  Clicks are still counted, and confirmed 2026-11-20: with it on for
  transactional mail, a production reset email still linked through the
  click-tracking redirector (`…sendibt2.com/tr/cl/…`; the redirector host
  varies, `sendibt2`/`sendibt3`), so the token still passes through Brevo.
  Accepted for now by the maintainer ("por el momento opcion 3"): the
  token is single use, expires in 30 minutes and is spent only by
  submitting the reset form (visiting the link does not consume it).
  Anonymous tracking stays on for transactional mail: it reduces what
  Brevo can tie to a token, but does not close this item. Fix: ask Brevo
  support to disable click tracking for transactional mail, or move to a
  relay without forced tracking (for example Amazon SES in an EU region)
  by changing the `SMTP_*` values and DNS only (ADR-018). The comment in `apps/web/src/pages/ResetPasswordPage.tsx`
  about the fragment token now names this exception (2026-11-20). Origin:
  `password-reset` T3 production check.

- **TD-62**: the app shows no privacy notice. Neither the login page nor
  the app tells users who the data controller is, what personal data is
  processed (for example the account email, role and company or community
  assignments, the performer's email printed on review documents, the
  registered and per-session signatures, review photos, session tokens,
  pseudonymized throttle keys, the organization profile's contact details
  and logs), for what purpose and on which legal basis, how long it is
  kept, who processes it, and how to exercise their rights. GDPR Article 13
  requires this, and Article 14 too, because an admin creates the accounts
  rather than the users themselves. Fix: a privacy notice page linked from
  the login page and the nav, in en/es/ca; its text is a legal decision,
  not an engineering one. Evidence: no such page in `apps/web/src`.
  Origin: data-protection review, 2026-12-05.
- **TD-63**: a former user's personal data cannot be erased. Deleting a
  user only sets `deletedAt` (ADR-010): the email stays in `User` for good,
  and the user's registered signature image (`ReviewerSignature`) stays in
  storage, since deactivation does not touch it. Completed review sessions,
  with their signature copy, photos and the performer's email, can never be
  deleted (ADR-010; drafts can). That rule has a recorded basis: RIPCI
  obliges the maintenance company to keep the supporting documentation for
  at least five years (ADR-010, `docs/compliance/ripci.txt`). What is
  missing is a maximum period, its GDPR basis, and a way to erase or
  anonymize what no rule requires keeping any longer (GDPR Article 17), for
  example a former user's account and registered signature. Fix: decide,
  with legal advice, the maximum periods, then add an erase or anonymize
  path. Evidence: `apps/api/prisma/schema.prisma` (`User.deletedAt`,
  `ReviewerSignature`, `ReviewSession` without `deletedAt`),
  `docs/adr/ADR-010-soft-delete-strategy.md`. Origin: data-protection
  review, 2026-12-05.
- **TD-64**: no policy covers signatures and review photos. A user's
  handwritten signature (registered once in `ReviewerSignature`, copied per
  completed session in `ReviewSession.signatureStorageKey`) is personal
  data, and review photos (`ReviewPhoto`) can show people, homes or number
  plates. Nothing tells technicians what not to photograph, and nothing
  says who may see these files or how long they are kept. Fix: a short
  usage rule for photos in the app or the manual, and their retention in
  TD-66's schedule. Evidence: `apps/api/prisma/schema.prisma`
  (`ReviewerSignature`, `ReviewSession`, `ReviewPhoto`). Origin:
  data-protection review, 2026-12-05.
- **TD-65**: the processors that receive personal data are not fully
  documented. Oracle Cloud hosts the server and database; Cloudflare R2
  holds the off-site backups (dumps and files archives, encrypted with
  `OFFSITE_ENCRYPTION_PASSWORD` before they leave the server); Brevo sends
  the emails (see TD-53). ADR-018 records Brevo as an EU company with EU
  data, but the repo records no data processing agreement (GDPR Article 28)
  for any of them, and no data location or transfer safeguard for Oracle
  or R2. Fix: record each processor, its agreement, its region and any
  transfer safeguard in an operations document. Evidence: README (stack
  table, "Off-site copies"), ADR-018. Origin: data-protection review,
  2026-12-05.
- **TD-66**: there is no record of processing activities and no retention
  schedule. GDPR Article 30 asks the controller (and processors) for a
  record of what is processed, why, for whom and for how long. Some
  short-lived data is already deleted after it expires (password reset
  tokens, refresh token families, the token denylist, throttle counters),
  though only the next time a login, logout, confirmed reset or throttled
  request runs the cleanup, not on a schedule; and the local dumps and files archives are kept 14 days
  (`BACKUP_RETENTION_DAYS`). No retention rule exists for accounts, review
  records, signatures, photos or logs, and the off-site copy never deletes
  anything in its bucket, so its encrypted backups stay there indefinitely
  unless the bucket has a lifecycle rule. Fix: write the record and a
  retention schedule (accounts, review records with RIPCI's five-year
  minimum, signatures, photos, backups, logs, and EN-24's open question on
  blocked-login identities), then apply it (for example a lifecycle rule
  on the off-site bucket, and TD-63's erase path). Evidence: README
  ("Database backups", "Off-site copies"), the expiry purges in
  `apps/api/src/modules/auth/infrastructure/persistence/`. Origin:
  data-protection review, 2026-12-05.

### Low

- **TD-32**: CI scope deferred by `ci-pipeline` (ADR-006): coverage
  upload, matrix builds, Playwright, extra caching, parallel jobs, and
  SHA-pinned actions. The API typecheck step landed in
  `td-32-api-typecheck` (#219). Dependabot landed for Docker images (EN-95)
  and for npm and GitHub Actions in `td-32-dependabot-npm-actions` (PR #344). Evidence:
  `openspec/changes/archive/2026-10-06-ci-pipeline/archive-report.md`
  ("Follow-ups and deferred items", line 83 onward). Origin: `ci-pipeline`.
  `deployment` added a manual production stack (README "Production
  deployment"), which runs the images CI publishes (EN-91); the `Deploy`
  workflow deploys from CI by hand (EN-185, done in `en-185-ci-deploy`).

- **TD-52**: Nine open Dependabot alerts have no fix inside the ranges
  their parents allow (rechecked 2026-11-20, 2026-12-05, 2026-12-14 and
  2026-12-22).
  Alert #71 (GHSA-g3hv-75wg-m249, medium: denial of service via glob pattern
  expansion) hits `minimatch`; the fix is in 11.0.1. The latest `eslint`,
  `@eslint/config-array` and `@typescript-eslint/typescript-estree` now ask
  for `^11`, but two parents still hold it at 10 in their latest releases:
  `@jest/reporters` (30.5.2) asks for `glob` `^13.0.6`, and every `glob` 13
  it allows asks for `minimatch` `^10.2.2` (only `glob` 14 and later
  moved to `^11`); and
  `babel-plugin-istanbul` (8.0.0) asks for `test-exclude` `^7.0.1`, and
  `test-exclude` 7.0.2 asks for `minimatch` `^10.2.2` (installed: `minimatch`
  10.2.6, plus 9.0.9 under its nested `glob` 10.5.0), as does the latest
  `test-exclude` (8.0.0). Alert #72 (GHSA-7589-6fvf-x4pw, high: ReDoS in
  `Schema.TemplateLiteral`) hits `effect` 3.20.0, which `@prisma/config`
  pins exactly, also in its latest version (7.10.1); the fix is in 3.22.1.
  `minimatch` is dev-only: it processes our own lint, test and coverage
  config, and no image ships it (the web image holds only the built `dist`,
  and since EN-93 the API image installs production dependencies only,
  `apps/api/Dockerfile`). `effect` does ship in the API image, because
  `prisma` is a production dependency (it applies migrations at start), but
  `@prisma/config` uses it only to load our own `prisma.config.ts`, never
  user input, which is why this entry stays Low despite the high advisory.
  Alert #85 (GHSA-f763-mv98-7rv9, high, opened 2026-12-22: SQL injection
  under the server's `NO_BACKSLASH_ESCAPES` SQL mode) hits `mysql2` 3.24.4,
  which `prisma` 7.10.1 (latest stable) pins exactly; the fix is in 3.25.0.
  It ships in the API image for the same reason as `effect`, but SF-Manager
  runs on PostgreSQL and never opens a MySQL connection, so it stays Low too.
  Dependabot's security update for it failed on 2026-12-22 with
  `security_update_not_possible`. Alert #69 (`deepmerge` 4.3.1 via `jest-config`) was marked fixed by
  GitHub on 2026-11-20 with the package unchanged.
  Four more dev-only alerts share the same blockers (rechecked
  2026-12-05, when Dependabot's security updates for `glob` and
  `minimatch` failed with `security_update_not_possible`): #73
  (GHSA-qxr8-q827-836c, medium) and #78 (GHSA-c6wh-w8c3-cv3g, medium) hit
  `glob` 13.0.6, fixed only in 14.0.6, while `@jest/reporters`,
  `jest-config` and `jest-runtime` (30.5.2, latest) ask for `^13.0.6`;
  #78 also hits `glob` 10.5.0 under `test-exclude` 7.0.2, which asks for
  `glob` `^10.4.1` (the latest `test-exclude`, 8.0.0, asks for `^13.0.6`);
  GitHub withdrew #78 by 2026-12-22.
  #76 (GHSA-c859-jr93-m5j4, medium) hits `minimatch` 10.2.6 and 9.0.9,
  fixed in 11.0.8, held by the same `glob` and `test-exclude` ranges. #79
  (GHSA-3924-r96c-gp9w, low) hits two copies of `minimatch` 11.0.9, fixed
  in 11.0.10: the one under `@nestjs/cli` (12.0.15, latest), which pins it
  exactly, and the one under `eslint`, whose range (`^11.0.5`) already
  allows 11.0.10.
  Three more alerts, opened 2026-12-14, hit `css-what` 7.0.0 in the user
  manual (`manual/package-lock.json`), all fixed in 8.1.0: #80
  (GHSA-9j36-46c5-8qff) and #81 (GHSA-2xp8-p559-r942), where deeply nested
  selectors overflow the call stack, and #82 (GHSA-4x64-245j-54h4), CSS
  injection through re-emitted selectors; all medium. It comes from `astro`
  through `svgo`, whose latest version (4.1.0) asks for `css-what` `^7.0.0`
  and `css-select` `^6.0.0` (only `css-select` 7 moved to `css-what` 8).
  GitHub labels them runtime, but the risk is low: the published manual is
  static files, and Astro loads `svgo` only when its optional SVG optimizer
  is configured, which `manual/astro.config.mjs` does not do.
  Until those parents move, Dependabot's security updates for `glob`,
  `minimatch` and `css-what` keep failing; that is expected, not a CI fault.
  Recheck when `@jest/reporters`, `jest-config`, `jest-runtime` and
  `babel-plugin-istanbul` (through `test-exclude`) reach `glob` 14.0.6+
  and `minimatch` 11.0.10+, `@nestjs/cli` unpins `minimatch`, `svgo` moves to
  `css-what` 8.1.0+, or Prisma moves to `effect` 3.22.1+ and `mysql2`
  3.25.0+ or releases a
  stable 8 (8.0.0-rc.43 no longer lists `@prisma/config` as a direct
  dependency), and do not force any of them with `overrides`. Origin:
  `security-dev-alerts` triage, 2026-11-09.

- **TD-67**: CI's `Images` step (`deploy/smoke-test.sh`) sometimes fails
  when it starts the edge proxy, before it builds any image. Binding
  `0.0.0.0:443` is refused with `address already in use`. Three runs failed
  on their first attempt and passed when rerun: 48789645500 (2026-12-11),
  50650144184 (2026-12-20) and 50747174106 (2026-12-21), out of about 180
  since the edge proxy arrived on 2026-11-26. The cause is unknown: no
  earlier CI step was found that publishes port 443, and the logs did not say
  what held it. When that start fails, the script now prints the sockets on
  ports 80 and 443, the TCP sockets `ss` does not show (candidates only), the
  Docker Engine version and the containers. Next: read that output at the
  next failure (the comment on `show_port_owners` says how) and fix the
  cause. Do not add a retry before then, because it would hide the evidence.
  Until then, rerun the failed job. Origin: fresh-context review of PR #560,
  2026-12-21.

## Resolved

- **TD-60**: in CI's `publish` job, a failed `git ls-remote` (network,
  outage, or a private repository) left `head` empty, because the step ran
  without `pipefail`; the job then printed "main moved on" and did not move
  the images' `main` tag, while it still passed. The lookup now runs with
  `pipefail`, and a failed or empty result fails the job without moving
  `main`, as the manual's publish job does (spec `deployment`, "Unreadable
  head of main fails the publish"). Done in `td-60` (PR 1/1, #523). Origin:
  `user-manual` PR 2 native review (R4-lsremote-failure-silent-skip,
  R3-001), 2026-12-02.

- **TD-58**: the built web app served its fonts without their licenses,
  although the OFL and `web-visual-foundation` (_Fonts Load From the App's
  Own Origin_) require them alongside. The `fontLicenses` Vite plugin
  (`apps/web/font-licenses.ts`) now copies every `*-OFL.txt` from
  `apps/web/src/assets/fonts/` into `dist/fonts/` (as the manual does; not
  `dist/assets/`, which the Caddyfile caches as immutable), and fails the
  build when none is found; `font-licenses.test.ts` pins it.
  Done in `td-58` (PR 1/1, #522). Origin: `user-manual` PR 1, 2026-12-01.

- **TD-61**: the dialog that confirms deactivating a community's
  representative or technician said "This cannot be undone." (es "Esta
  acción no se puede deshacer.", ca "Aquesta acció no es pot desfer."),
  although `community-assignments` makes both reversible and the page offers
  Reactivate. Both messages now say the deactivation can be reversed by
  reactivating, in the three languages, following the wording of the
  element decommission dialog; `locales.test.ts` pins it. Done in `td-61`
  (PR 1/1, #520). Origin: `user-manual` PR 6 fresh review (W-4), 2026-12-02.

- **TD-59**: the user manual's build did not include the license notices of
  the third-party code it contains. The build now writes
  `THIRD-PARTY-NOTICES.txt` at the site's root: the license of each npm
  package whose code it ships (Astro, Starlight, Expressive Code, Pagefind
  and its interface), read from `node_modules` with the installed version,
  and `manual/licenses/pagefind-1.6.0.txt` for the code inside Pagefind's
  files: Svelte 4.2.20, mark.js 8.11.1 and the Rust crates compiled into its
  WebAssembly (read from crates.io at the versions in Pagefind's lockfile,
  checksums verified), including minicbor (Blue Oak 1.0.0) and the Snowball
  stemmers (BSD-3-Clause). The npm notices follow each update on their own,
  since the build reads the installed versions; when Pagefind changes
  version, the check fails until a `licenses/pagefind-<version>.txt` exists.
  Expressive Code's CSS also carries Night Owl theme colors (MIT, through
  Starlight); only color values ship, and they are not named. Starlight's
  icons state no origin; they ship inside its MIT package. A package that
  starts shipping code without being added to the list is not detected
  (EN-278). This is not legal advice. Specs: `user-manual`. Done in
  `user-manual` PR 2/7. Origin: `user-manual` PR 1 fresh review (W-2),
  2026-12-01.

- **TD-57**: a `COMMUNITY_REPRESENTATIVE` could open, perform and sign an
  `ANNUAL` review, a tier that RIPCI's Tabla II reserves for the
  manufacturer's or a maintenance company's staff
  (`docs/compliance/ripci-extinguisher-maintenance-program.md`). One domain
  rule, `canPerformReview`
  (`apps/api/src/modules/review-session/domain/review-performer.policy.ts`),
  now allows `ANNUAL` only to a `MAINTENANCE_TECHNICIAN`. Opening and
  completing answer 403 `ANNUAL_REVIEW_NOT_ALLOWED` to any other role that
  can reach them, and `GET /review-scope` does not offer it annual
  templates, so the web app hides the option. An existing draft cannot be
  signed, but it can still be answered or discarded. Decided 2026-12-01:
  no migration and no change to the schedule (`review-schedule`), because
  no such sessions are expected: none were found in the dev database or in
  either seed dataset (the live demo and production databases were not
  checked). Specs: `review-session-management` and `review-session-ui`.
  Done in `td-57-annual-review-role` (PR 1/1, #506). Origin:
  `readme-overview` PR 1 fresh review (N-5), 2026-11-30.

- **TD-55**: in `CompleteReviewSessionUseCase`
  (`apps/api/src/modules/review-session/application/use-cases/complete-review-session.use-case.ts`),
  when `sessionRepository.complete()` threw, the signature copy was deleted,
  but the UPDATE could have committed with only its reply lost, leaving a
  completed session that records a deleted copy (its signed review document
  would lose the signature image for good). A thrown write now keeps the
  copy and rethrows; the orphan signature copy sweep (EN-244) deletes it
  after an hour if no session records it. A write that finds the session no
  longer a draft still deletes the copy. Spec:
  `review-session-management` (completion paragraph, the new scenario "A
  failed write keeps the copy", and the sweep's rationale). Done in
  `td-55-signature-copy` (PR 1/1, #495). Origin: `orphan-signature-sweep`
  PR 1/2 fresh review S-1, 2026-11-26.

- **TD-56** (web tests, flaky): `apps/web/src/pages/ReviewDocumentPage.test.tsx`
  "replaces the loading note with the failure note when the photos cannot be
  loaded" sometimes failed the run with an unhandled rejection
  (`ApiError: API 0`) while every test passed: twice in four CI runs on PR
  #489, never on `main` and never locally. The test rejected the mocked photo
  request as soon as the loading note showed, which can happen before the
  page's effect has called the request and attached its `catch`
  (`ReviewDocumentPage.tsx`), so the rejection had no handler yet. It now
  waits until the request was made. Delaying the effect's call reproduced the
  unhandled rejection with the old test and passes with the new one. Done in
  `td-56-photo-failure-flake` (PR 1/1, #490). Origin: `demo-instance` PR 2/5 CI,
  2026-11-27.

- **TD-54**: Review photos (EN-164) opened in a new tab by a plain browser
  request that sent the access cookie alone, without `apiFetch`'s silent
  refresh, so a page left open past the access token's lifetime showed a raw
  401 JSON body instead of the photo. The photo links on the element page and
  the review history detail now use `PhotoLink`: a plain click opens the tab
  at once, checks the session with `GET /auth/me` through `apiFetch` (which
  refreshes an expired one), then loads the photo there; a refused session
  closes the tab and ends the session as any other request does. Thumbnails
  still load on page load, like the organization logo. Origin:
  `en-164-review-photos` PR 2/3 fresh review W-2 and PR 3/3 S-1, 2026-11-22.
  Resolved by `td-54-photo-session-refresh` (PR #457), 2026-11-23.

- **TD-51**: The root `package.json` (and the lockfile's root entry) now
  declares the Node engine as `^24.15.0 || >=26`, the range the NestJS 12 dev
  tooling (`@nestjs/schematics` 12 and its `@angular-devkit/*` dependencies)
  supports on Node 24 and later (it excludes 25.x).
  `.nvmrc`, CI and the Dockerfiles track the latest Node 24 and needed no
  change (the pinned `node:24-bookworm-slim` digest carries 24.22.2).
  Origin: `nest-12` (PR #370) Gentle AI reliability review, 2026-11-08.
  Resolved by `node-engine-floor` (PR #378), 2026-11-09.

- **TD-50**: The root `package.json` carried a scoped npm override,
  `"@nestjs/platform-express": { "multer": "2.5.0" }`, to close Dependabot
  alert #59 (GHSA-q7qp-rjg7-q26m, high: denial of service via a pending
  asynchronous `fileFilter` after request teardown; fixed in multer 2.5.0).
  `@nestjs/platform-express` 11.2.8, the latest 11.x, pins `multer` to exactly
  2.4.0; the first release that ships 2.5.0 is 12.4.0. An override is a hidden
  version pin: remove it when NestJS moves to 12.x (or a later 11.x ships
  multer 2.5.0 or newer), and check that the installed `multer` is still at
  least 2.5.0. A flat `"multer"` override does not work with npm 11.17 (it
  keeps 2.4.0, or drops `multer` from the tree once its lock entry is
  removed); the scoped form needs the `node_modules/multer` and
  `node_modules/@nestjs/platform-express` lock entries removed before `npm
install`. Exposure before the override was low: the only multer use,
  `LogoFileInterceptor`, sets `limits` (`files: 1`) and no `fileFilter`,
  behind `organizationProfile:update`, whose guard runs before the
  interceptor. Evidence: `package.json` (`overrides`); `npm view
@nestjs/platform-express@11.2.8 dependencies.multer`;
  `apps/api/src/modules/organization-profile/presentation/logo-file.interceptor.ts`.
  Origin: `security-runtime-alerts` (PR #359) fresh review, 2026-11-06.
  Resolved by `nest-12` (PR #370): all `@nestjs/*` packages moved to 12.x
  (`@nestjs/platform-express` 12.4.0 depends on `multer` 2.5.0), and the
  override is gone. Removing the lock entries for `node_modules/multer` alone
  dropped `multer` from the tree, and a partial regeneration left its nested
  `type-is` 1.6.18 resolving the root `media-typer` 1.x and `mime-types` 3.x,
  so no upload was seen as multipart. Regenerating the `multer` and
  `@nestjs/platform-express` entries together fixed it; `npm ls --all`
  reports no invalid or missing package.

- **TD-48**: `@nestjs/throttler` was stuck at 6.4.0. Dependabot's grouped
  npm PR #345 bumped it to 6.7.1 and the API build failed with `TS2415: Class
'LoginThrottlerGuard' incorrectly extends base class 'ThrottlerGuard'`, so
  every throttler update PR failed CI the same way. Evidence:
  `apps/api/src/modules/auth/presentation/guards/login-throttler.guard.ts`;
  `openspec/changes/archive/2026-10-07-login-rate-limit/design.md` (D1).
  Origin: `dependabot-throttler-exclude` (PR #354) fresh review, 2026-11-06.
  Resolved by `throttler-6-7` (PR #365): 6.7.1 added a protected `logger` to
  `ThrottlerGuard`, which clashed with the guard's private `logger` field; the
  field is now `loginLogger`. The exact pin and the Dependabot group exclusion
  stay (design D1), and the login e2e and integration suites pass on 6.7.1
  with the same `Retry-After` and storage behavior.

- **TD-49**: Prisma is stuck at 7.9.x. Dependabot's grouped npm PR #355 bumped
  `prisma`, `@prisma/client` and `@prisma/adapter-pg` to 7.10.1, and two
  integration tests failed: a real unique-constraint violation no longer
  became `ElementCodeAlreadyExistsError` (a raw P2002
  `PrismaClientKnownRequestError` came back) or `AssignmentAlreadyExistsError`
  (a `TransactionConflictError` came back). Cause: for a Postgres unique
  violation (23505), `@prisma/adapter-pg` 7.10 sets
  `meta.driverAdapterError.cause.constraint` to `{ index: <constraint name> }`
  whenever Postgres names the constraint (always, in practice), and sets
  `fields` only as a fallback; 7.9 always set `fields`. Only two repositories
  read `constraint.fields`: `prisma-inspectable-element` (a code collision
  would no longer trigger the create use case's regenerate-and-retry, so the
  request fails with 500) and `prisma-community-representative` (a duplicate
  pair would answer 409 `TRANSACTION_CONFLICT`, telling the caller to retry,
  instead of 409 `ASSIGNMENT_ALREADY_EXISTS`). Evidence: CI run of PR #355
  (Integration step); `@prisma/adapter-pg` 7.9.1 vs 7.10.1 `dist/index.js`
  (23505 mapping); the two repositories' P2002 helpers. Origin:
  `dependabot-prisma-group` (PR #356) fresh review, 2026-11-06. Resolved by
  `td-49-prisma-constraint-index` (PR #363): both repositories now match the
  constraint by name (`constraint.index`), with the exact columns (`fields`)
  as a fallback, through the shared `isUniqueViolationOf` helper. The
  integration suite passes on 7.9.1 and on 7.10.1. The version bump itself
  arrives with the Dependabot Prisma group PR.

- **TD-23**: Several SDD changes lost their "TDD Cycle Evidence" table because
  the Engram `apply-progress` topic-key upsert overwrote it, so RED/GREEN order
  cannot be shown from the artifacts. Evidence: verify-reports of
  `label-printing` (W-1), `review-session`, `review-history` (W-2),
  `review-history-company-scope` (W-2), `review-history-admin-scope` (W-5),
  `organization-profile`, `hermetic-integration-tests` (W1), and
  `review-schedule` (W-1). Closed without a fix by `td-23-close-unrecoverable`
  (PR #338): the evidence cannot be recovered. The topic-key upsert keeps no
  prior versions (Engram's version history for
  `sdd/review-schedule/apply-progress`, 16 revisions, is empty), and the
  commits hold each test with its code (for example `93f962d`, `935d4c9`,
  `b3b6d76`), so git shows no test-first order either. The cause is gone: SDD
  and its `apply-progress` topic were retired on 2026-10-22. The affected
  changes passed their verify, some after remediation, and were archived with
  tests in place; only the order proof is missing.

- **TD-18**: Review-export test-quality gaps from the `review-export`
  verify-report. Resolved by `td-18-test-gaps` in three PRs. W-4 (PR #335):
  the permission-count lock checked only a test-local list, and es/ca dates
  were only checked non-empty; the lock is now tied to the production
  `Permission` union through a `Record<Permission, true>` the typecheck
  enforces, and en/es/ca dates are pinned to exact strings. S-5 (PR #336):
  the "rejected read issues no lookup" unit test covered only the
  nonexistent case; it now also covers a draft session and an out-of-scope
  one, for a technician and for an unassigned representative. S-6 (PR #337):
  the parity e2e compared only statuses; a 404 from the document route must
  now carry the same body as the history detail's.

- **TD-47**: The backup retention test failed depending on the time of
  day. `deploy/test-postgres-backup.sh` checked that the 2020 and 2021
  backups were gone with `grep -e 2020 -e 2021`, which also matched the new
  backup's own stamp when CI ran at a time such as 20:20:33 UTC
  (`sfmanager-20261104T202033Z.dump`), so it reported "retention left" for
  a retention that had worked. Seen on PR #333's first CI run. Resolved by
  `td-47-retention-test-clock` (PR #334): the check matches `sfmanager-2020` and
  `sfmanager-2021`, which still catches a leftover old dump or partial file.

- **TD-46**: Per-module test helpers shipped in the production build.
  Resolved by `td-46-exclude-testing-from-build` (PR #330):
  `apps/api/tsconfig.build.json` now excludes `src/**/testing` instead of
  only `src/shared/testing`. `tsc -p tsconfig.build.json --listFilesOnly`
  listed the 20 non-spec files under `src/modules/**/testing/` before and
  lists none after, and `npm run build` emits none into `dist`. An empty
  listing also proves no production code imports them: an imported file is
  compiled even when excluded. Keeping it that way is EN-149.

- **TD-27**: The public-endpoint "no lookup" behavior was proven at unit level
  only. Resolved by `td-27-public-no-lookup` (PR #327): `auth.e2e-spec.ts`
  "does not look up the user for a session cookie (public)" logs in,
  soft-deletes the user, then calls `GET /health` with that cookie and gets
  200 with no `findById` call; the same agent on `GET /auth/me` then gets 401
  after a `findById` call, proving the cookie was sent. `/health` is the probe
  because `POST /auth/refresh` reads the user by design.

- **TD-15**: The soft-deleted manager case was covered at e2e with fakes
  only. Resolved by `td-15-soft-deleted-manager-integration` (PR #323):
  `user-manager-capability.checker.integration.spec.ts` runs the real
  `UserManagerCapabilityChecker` over `PrismaUserRepository` and shows a
  MANAGER granted `VIEW_ALL_REVIEWS` losing it once soft-deleted, with the
  row and its grant still stored. The original evidence was partly wrong:
  `prisma-user.repository.integration.spec.ts` already had "softDeleteById()
  sets deletedAt so the user is excluded from findById()" with a MANAGER
  (since 9cbe46f, 2026-08-22), and `findById()` is what both
  `AuthenticatedGuard` and the checker use. The granted manager through the
  real checker was the part never covered.

- **TD-5**: No refresh-token rotation (2-hour access tokens, no refresh
  token). Resolved by `td-5-refresh-token-rotation` (#318, #319 and PR
  3/3): 15-minute access tokens renewed silently by the web with a
  rotating refresh token (reuse detection, 8 h idle, 7 days absolute);
  ADR-011 2026-11-01 addendum.
- **TD-1**: No CI. Resolved by `ci-pipeline` (#189, #191, #192; ADR-017).
- **TD-2**: Lint `--fix`. Resolved in #188.
- **TD-3**: Stale token after soft-delete or role change. Resolved by
  `auth-live-user-check` (#193, #194, #195; ADR-011 2026-10-06 addendum).
- **TD-4**: No login rate limiting. Resolved by `login-rate-limit` (#196,
  #197; ADR-011 2026-10-07 addendum).
- **TD-6**: A signer lost access to their own document after being
  unassigned. Resolved by `representative-retained-access` (#200, #201).
- **TD-7**: Web i18n hardcoded to English, with no language selector.
  Resolved by `web-locale-switch` (#198, #199).
- **TD-14**: Web tables had no caption or `scope="col"`. Resolved by
  `table-accessibility` (#203, #204).
- **TD-28**: Production `TRUST_PROXY` depends on topology; only off or one
  hop was supported. Resolved by `login-rate-limit-hardening` (#206):
  `TRUST_PROXY` accepts a hop count N and invalid values fail at startup;
  README and ADR-011 (2026-10-12 addendum) carry the topology table. Which
  value production needs remains an open deployment question in the addendum.
- **TD-29**: IPv6 clients could rotate the low 64 bits to evade the login
  limit. Resolved by `login-rate-limit-hardening` (#206): the client key is the
  `/64` prefix.
- **TD-30**: The in-memory login throttle counters reset on every restart.
  Resolved by `login-rate-limit-hardening` (#207, #208): counters persist in
  Postgres and are shared by all instances.
- **TD-17**: `ReviewDocumentPage` fell back to the raw `questionId` for an
  unknown question. Resolved by 5356761 (#165, 2026-09-24): it now shows the
  localized `reviewDocument.record.questionTextUnknown` label
  (`apps/web/src/pages/ReviewDocumentPage.tsx:205-206`, also
  `ReviewHistoryDetailPage.tsx:162`).
- **TD-19**: Hermetic-integration-tests findings W3, S3, and S6. Resolved in
  #169 (`chore/test-harness-messages`): 77e5f62 names the expected database in
  every global-setup abort message and asserts it (W3, S6; see
  `prepare-test-database.spec.ts:66,83`); 0e1e04c redacts the decoded
  migrate-output password (S3; `apps/api/src/shared/testing/test-database.ts:100-116`).
- **TD-20**: The dev-seed `finish-draft` window (an uncaught domain error when
  QA edits a seeded question while a Dev Seed draft is unfinished). Resolved by
  a1e07df (#176, `chore/dev-seed-leftovers`): the seed catches the expected
  template errors, logs a WARN, and returns `skip-unfinishable-draft`
  (`apps/api/src/shared/seeding/seed-dev-dataset.ts:535-547`).
- **TD-25**: A stale in-flight request that returned 401 after a re-login
  ended the new, valid web session. Resolved by `stale-401-session-guard`
  (PR 1/2, #210): `apiFetch` skips the unauthorized
  handler when the session epoch advanced since the request started
  (`apps/web/src/api/client.ts`), and `AuthProvider` advances it at login,
  logout and session end. Origin: `auth-live-user-check`.
- **TD-26**: No integrated test of the mid-session 401 to `/login` redirect.
  Resolved by `stale-401-session-guard` (PR 1/2, #210):
  `apps/web/src/auth/session-ended-flow.test.tsx` renders the real
  `AuthProvider`, `ProtectedRoute` and `LoginPage` and covers the 401, the
  redirect to `/login` and the session-ended notice in one test. Origin:
  `auth-live-user-check`.
- **TD-35**: Every login attempt, including an already-blocked one, rewrote
  the `ThrottleCounter` row, and the awaited expired-row cleanup could scan
  expired-but-still-blocked rows with no statement timeout. Resolved by
  `td-35-throttle-db-load` (ODD, #213): a blocked attempt only locks the row
  and does not rewrite it, cleanup selects on an indexed, trigger-maintained
  `expiresAt` column, and it runs under a 500 ms `statement_timeout`
  (`apps/api/src/modules/auth/infrastructure/persistence/prisma-throttler-storage.adapter.ts`).
  Origin: `login-rate-limit-hardening` PR 2 and PR 3 RDD reviews, 2026-10-12.
- **TD-31**: Account lockout and per-email rate-limit keying were deferred, so
  a distributed attack on one account was not limited. Resolved by
  `login-account-lockout` (#214, #215, #216, #217): failed logins are now counted
  per normalized email across all client keys, with a hashed key in
  `ThrottleCounter`, block on reaching the limit, reset on success and a
  combined `Retry-After` (ADR-011 addendum 2026-10-14). A persistent account
  lock with an admin unlock (EN-23) and a blocked-login audit table (EN-24)
  stay out of scope. Origin:
  `login-rate-limit` archive-report, open question 5.
- **TD-36**: 36 `tsc` TS2554 errors in the `PrismaThrottlerStorage` specs,
  which called `increment()` with the library's five arguments on a variable
  typed as the four-parameter adapter. Resolved by
  `td-36-throttler-spec-types` (#218): the specs now type the variable as the
  `ThrottlerStorage` port, as `ThrottlerGuard` calls it. The adapter still
  declares four parameters on purpose: the throttler name is already part of
  the key that `ThrottlerGuard.generateKey` hashes, so it is ignored. CI
  type-checks the specs since `td-32-api-typecheck` (#219).
- **TD-33**: Prettier was a dependency but not enforced. Resolved by
  `td-33-prettier-enforced` (#220, #221): root `format` / `format:check`
  scripts, a CI `Format` step, and the whole repo formatted (code in #220,
  docs in #221). Five archived Markdown files that Prettier cannot format
  stably or correctly stay in `.prettierignore`; `openspec/config.yaml` stayed
  there too until TD-37 was resolved.
- **TD-37**: `openspec/config.yaml` was not valid YAML: `rules.apply` mixed a
  list item with the mapping keys `tdd` and `test_command`. Resolved by
  `td-37-openspec-config-yaml` (#222): `rules.apply` is now a list like the other
  list-based phases, and the two keys became one rule. Nothing read them as keys:
  `sdd-apply` takes Strict TDD from the top-level `strict_tdd` and `testing`,
  and reads `rules.apply` as free-text rules. The file is formatted and no
  longer in `.prettierignore`.
- **TD-34**: Stale wording in `docs/adr/INDEX.md` (slices API-only, i18n
  tooling undecided). Resolved by `td-34-adr-index-wording` (#223): the i18n bullet
  names i18next/react-i18next on web and no i18n library on the API, and the
  end-user manual bullet no longer says slices are API-only.
- **TD-11**: The unknown-capability rejection test used `'MANAGE_COMMUNITIES'`,
  one of ADR-011's undeclared capability names, so it would break once that
  capability is declared. Resolved by `td-11-unknown-capability-test` (#224): it now
  uses `'NOT_A_CAPABILITY'`, and no ADR-011 undeclared name remains in
  `apps/**` or `packages/**`.
- **TD-10**: ADR-011 Decision 3 said `PermissionChecker` resolves permissions
  "plus the `managerCapabilities` flags", with no inline pointer to the
  2026-09-15 addendum that supersedes it. Resolved by
  `td-10-adr-011-decision-3-pointer` (#225): Decision 3 now carries an inline
  "superseded 2026-09-15" note, in the same style as the existing
  "corrected 2026-09-08" note in Decision 1.
- **TD-9**: `as any` casts on the mocked `Response` in
  `auth.controller.spec.ts` triggered `@typescript-eslint/no-unsafe-argument`
  warnings (six by 2026-10-15, up from the four first recorded). Resolved by
  `td-9-auth-controller-spec-casts` (#227): the spec casts the mock once to the
  Express `Response` type (`as unknown as Response`, the idiom other specs use),
  and the file lints clean.
- **TD-12**: No compile-time check that `ManagerCapability` has a single
  member, although the review schedule's MANAGER scope assumes
  `VIEW_ALL_REVIEWS` is the only one. Resolved by
  `td-12-single-manager-capability` (#228): `SoleManagerCapability` (next to
  `ManagerCapability`) becomes `never` once the union gains, renames or loses
  a member. The review schedule use case and `ReviewHistoryAccessService`,
  which makes the same assumption, pass constants typed with it, so the build
  fails at both until their MANAGER scope is revisited. `manager-capability.spec.ts`
  pins the collapse with `@ts-expect-error` probe unions.
- **TD-13**: Review schedule rows' `data-testid`s used `communityId` only, so
  two rows for one community would collide once a second `ElementType`
  exists. Resolved by `td-13-schedule-row-test-ids` (#229): the row, reason and
  last-review ids use the same `communityId-elementType` key as the React
  `key`, and a test with a simulated second type pins one id per pair.
- **TD-24**: `review-history-manager-capability` had no e2e for a granted
  MANAGER on an empty installation (W1) or for a live grant/revoke followed by
  `/review-history` on the same session (W3). Resolved by
  `td-24-manager-capability-e2e` (#232): both cases are in
  `apps/api/test/review-history.e2e-spec.ts`; W3 was mutation-checked against
  a checker that caches its answer per user.
- **TD-16**: The e2e guard that scans `apps/web/src` exempted the review
  schedule surface by exact relative path, so each new schedule file had to be
  added by hand. Resolved by `td-16-schedule-guard-exemption` (#233): the guard in
  `apps/api/test/review-session.e2e-spec.ts` skips any file with a directory or
  file name that is `review-schedule` / `ReviewSchedule` or continues with a
  non-lowercase character (so `ReviewScheduler` is still scanned). A
  table-driven test pins the rule, and the guard was checked both ways: a new
  schedule file using a forbidden term passes, and a review-session file using
  one still fails. This also newly exempts `api/review-schedule.ts` and its
  test, which were scanned before (both free of forbidden terms). Evidence:
  `review-schedule` archive-report W-3.
- **TD-8**: The web app shipped as a single ~830 kB JS chunk, over Vite's
  500 kB warning. Resolved by `td-8-route-code-splitting` (#234): every page,
  `LoginPage` included, is loaded with `React.lazy` behind a `<Suspense>`
  fallback, so each page is its own chunk. An error boundary shows a reload
  message if a chunk fails to load (for example after a redeploy). The entry chunk is 339 kB (100 kB
  gzip) and the warning is gone. `@sf-manager/validation` and zod now form a
  shared 358 kB chunk loaded with the login and form pages (EN-49).
  `authenticated-routes.test.ts` fails if a page is imported statically again.
- **TD-22**: No "in progress" marker on a review schedule pair that has an open
  draft; drafts never change status or sort. Resolved by
  `review-schedule-in-progress` (#235): each `GET /review-schedule` row carries
  `inProgress`, true while any user holds an open `QUARTERLY` or `ANNUAL`
  draft for the pair (a seventh reader query), and the page shows "In
  progress" after the status label. Status, reason and order are unchanged
  (Decision 8 still holds); the row names no owner.
- **TD-38**: "shows the page-loading message with the nav still present
  while a page chunk downloads" (TD-8, `apps/web/src/layout/AppLayout.test.tsx`)
  failed now and then in full web suite runs. The cause was not a timeout but
  an order race: the nav renders only once `/auth/me` resolves, while the
  page area shows its Suspense fallback (or chunk error) on the first render,
  so the tests found the page state before the nav and then read the nav
  synchronously. Resolved by `td-38-lazy-page-test-race` (#246): the three lazy-page
  tests delay the `/auth/me` response (which made two of them fail every
  run) and wait for the nav before checking the page area.
- **TD-39**: The review session element page opened an element of a
  completed session with its answer radios, the mark-unreviewed toggle and an
  enabled Save, against `review-session-ui`'s "A completed session still
  offers no mutating control". Resolved by `td-39-completed-session-element`
  (#265): the page also reads the session, and when it is completed it shows
  the completed notice, the recorded answers (or the not-reviewed reason, or
  that nothing was recorded) read-only, and Back to session as the only
  action. The API is unchanged.
- **TD-40**: Swagger UI and the OpenAPI document were public in production at
  `/api/docs`. Resolved by `td-40-api-docs` (#287): the API mounts them only
  when `API_DOCS_ENABLED=true`, or when it is unset and `NODE_ENV` is not
  `production`; any other value fails at startup. The production stack
  passes `API_DOCS_ENABLED` from `prod.env`, default `false`.
- **TD-41**: The production stack had no database backups. Resolved by
  `td-41-db-backups` (#288): a `backup` service runs
  `deploy/postgres-backup.sh`, which dumps the database at start and every
  24 hours into `backups/`, keeps `BACKUP_RETENTION_DAYS` days (default 14),
  and restores a dump with one command; the restore was tested against the
  real schema. Copying the dumps off the server is a documented operator
  step (README "Database backups"); doing it from the stack is EN-104.
- **TD-44**: `PUT /organization-profile/logo` answered 500 for a multipart
  type other than form-data, such as `multipart/mixed`, because busboy
  rejects it with a plain `Error`. Resolved by `td-44-logo-content-type` (#299):
  `LogoFileInterceptor` turns busboy's content-type errors into a 400
  `LOGO_UPLOAD_INVALID` and lets every other error through. A malformed
  content type never reached busboy (multer does not take it as multipart)
  and already answered 400 `LOGO_FILE_MISSING`; the spec now says so.
- **TD-42**: The production `backup` service dumped only the database, not
  the `api-files` volume holding uploaded files (the organization logo).
  Resolved by `td-42-files-backup` (#301): after each dump it writes
  `sfmanager-<same timestamp>.files.tar.gz` with the same temporary-name
  rename and retention, and `restore` replaces the uploaded files with the
  archive of the dump's timestamp (owner kept); a dump without one restores
  the database only, and an unreadable archive stops the restore before
  anything changes.
- **TD-45**: The e2e test "rejects a non-admin upload with 403 before
  reading an oversized file" was flaky: it sent the whole 3 MiB body, and
  the server answering 403 and closing the connection mid-send sometimes
  made the client see `read ECONNRESET`. Resolved by
  `td-45-oversized-upload-flake` (#311): the test now declares a 3 MiB file
  but sends only the headers, without any of its bytes, and waits for the
  reply, so a 403 proves the upload was rejected before its file was read,
  and a server that read the file first gets no reply and fails the test.
- **TD-43**: An empty status region inside a grid container (`.sf-form`,
  `.sf-panel`) added one gap. The entry blamed print only, but measuring in
  the browser showed it on screen too: its negative top margin cancels a gap
  in `main`'s flex column, never a grid's row gap, so the empty region
  doubled the gap (32 px instead of 16) in the organization logo section and
  in ReviewSessionElement's form, breaking `web-alert-announcements` ("MUST
  NOT change the page layout while empty"). Resolved by
  `td-43-status-region-grid-gap` (#315): while empty, a region that is a
  direct child of a form or panel is positioned out of the grid flow (not
  `display: none`, so screen readers keep tracking it) and rejoins it when
  an alert fills it.
- Earlier, before numbering: export S-1 and S-2, manager-cap S4, W2, and the
  hermetic Jest version skew.

TD-21 does not appear in the migrated inventory; the ID stays reserved and is
never reused. TD-32 and TD-34 were
unnumbered in the inventory and got IDs during the migration; TD-33 is new.
