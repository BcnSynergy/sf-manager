# label-snapshot

Objective: EN-245 slice 2. A signed review document no longer changes when a reference label changes later: the labels it shows are frozen on the session when it is completed.
Branches: `label-snapshot/NN-slug`, one per PR, `stacked-to-main`. Test runners: Jest (API unit, integration, e2e), Vitest (web), `npm run format:check`. Spec change: yes (`review-document` _Reference Labels Are Read Live in This Slice_ is replaced; `review-session-management` and `organization-logo` gain the snapshot and logo-retention rules).

## Specs

- **S1** Scope (user, verbatim): "vamos con EN-245, seguramente habra que dividirlo en varios pr para poder hacer las verificaciones". Several PRs, each verifiable on its own.
- **S2** What is frozen (user choice, verbatim: "Todo, logo incluido (Recommended)"): completing a review session copies onto it the letterhead (`name`, `legalName`, `taxId`, `address`, `phone`, `email` and the logo), the community name, the maintenance company name (when the session has a company), the performer's email, and, for every recorded entry, the element's `code`, name and location. The values are read in the same completion, never updated afterwards, and a later rename, soft-delete or logo change does not alter them.
- **S3** Existing completed sessions (user choice, verbatim: "Rellenar con valores actuales (Recommended)"): the migration fills every already completed session (and its entries) with the current values, which are the ones its document shows today. After that, every completed session reads only its frozen values: no live fallback path remains.
- **S4** Logo (user choice, verbatim: "Clave compartida (Recommended)"): the session stores the key of the logo in force when it was completed; the file is not copied. Uploading or removing the organization logo MUST NOT delete a logo file that any completed session still references. The migration fills the key of existing completed sessions with the current `logoAssetId`.
- **S5** The document reads the frozen values: `GET /review-history/:sessionId/document` and its logo endpoint return the session's frozen labels and logo, not the live ones. The response shape does not change.
- Assumption: a draft carries none of these values (all nullable until completion), like `performerName`.

## Tasks

| ID  | Specs          | Route     | Status                  | Commit |
| --- | -------------- | --------- | ----------------------- | ------ |
| T1  | S1, S2, S3, S4 | delegated | written, pending review | see L7 |
| T2  | S1, S5         | pending   | pending                 |        |
| T3  | S1, S4, S5     | pending   | pending                 |        |

- T1 (PR 1/3): migration adding the snapshot columns to `ReviewSession` (letterhead text fields, logo key, community name, company name, performer email) and `ElementReviewEntry` (element code, name, location), with S3's and S4's backfill in SQL; `complete()` writes them in the same write that completes the session. The document still reads live values. Specs: `review-session-management`. Risk: item 1 (migration that changes existing stored rows).
- T2 (PR 2/3): the document read uses the frozen text labels (S5); spec `review-document` replaces _Reference Labels Are Read Live in This Slice_. Risk: none expected (read-only change), to be confirmed on the diff.
- T3 (PR 3/3): the document logo endpoint reads the session's logo key; logo upload and removal keep a file that any completed session references (S4). Specs: `review-document`, `organization-logo`. Risk: item 1 (deletion of stored files).
- Route evidence: each PR is one unit of behavior and T2/T3 depend on T1, so no parallelism applies. T1 is delegated to one bounded writer under the long-session backstop (the parent context is already long after EN-294).

## Log

- L1 (2026-12-09, user, verbatim): "vamos con EN-245, seguramente habra que dividirlo en varios pr para poder hacer las verificaciones"
- L2 (2026-12-09) Exploration: `read-review-document.use-case.ts:117-215` reads live the letterhead (`OrganizationProfileReader`), the community and company names and the element identities (`ReviewDocumentNameDirectory`, soft-delete-inclusive) and the performer email (`UserDirectory`). Already frozen: answers, question wording, template version, `performerName`, signature copy. The organization logo upload and removal delete the previous file (`upload-organization-logo.use-case.ts:70`, `remove-organization-logo.use-case.ts:39`).
- L3 (2026-12-09, user, verbatim, scope): "Todo, logo incluido (Recommended)".
- L4 (2026-12-09, user, verbatim, existing sessions): "Rellenar con valores actuales (Recommended)".
- L5 (2026-12-09, user, verbatim, logo): "Clave compartida (Recommended)".
- L6 (2026-12-09) T1 delegated to one writer (context backstop). Writer done: migration `20261209100000_add_review_session_label_snapshot` (10 nullable columns on `ReviewSession`, 3 on `ElementReviewEntry`, backfill of completed sessions only, soft-delete-inclusive, `''` fallback for a missing row like the document, company NULL without a company); `complete()` writes session and entry labels in one `$transaction` (session `updateMany WHERE status='draft'` first, `false` writes nothing); `CompleteReviewSessionUseCase` reads all labels before the signature copy. Seeds unchanged (they complete through the use case). RED: 6 use-case tests observed failing first; the adapter tests had no separate RED; backfill test RED proxy (filter mutated to `true` fails). Results: API unit 2142, integration 358, e2e 703 (two e2e suites needed name-directory and profile overrides), tsc, lint, format clean. Dev DB migrated with `migrate deploy`: 7/7 completed sessions and 14/14 entries labelled, no draft labelled.
- L7 (2026-12-09) Parent checks: diff inside the declared surface (19 files, +905/-13: 246 code, 583 tests, 89 specs/docs). Mutation probes on the adapter: skipping the entry-label loop and dropping `letterheadLogoKey` each fail one integration test. Spot check: API unit 2142 and the migration test (3) pass. Open point from the writer: an entry whose element has no row stores NULL labels; T2 must keep the neutral "unknown element" fallback. Risk: item 1 (migration rewriting stored rows).
