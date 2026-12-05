# signer-name

Objective: EN-245 slice 1. Every user has a required full name, and the review document shows the signer's name, frozen on the session when it is completed. Slice 2 of EN-245 (snapshotting the reference labels) is out of scope.
Branches: `signer-name/NN-slug`, one per PR, `stacked-to-main`. Test runners: Jest (API unit and integration), Vitest (web, validation), `npm run format:check`. Spec change: yes (the user engaged with the spec content: "Creo que el nombre deberia ser obligatorio", then "vamos con la A").

## Specs

- **S1** Scope (user, verbatim): "haz EN-245", then "sí, empieza por el nombre del firmante". Only the signer's name; the reference-label snapshot stays in EN-245.
- **S2** The name is required (user, verbatim): "Creo que el nombre deberia ser obligatorio". `POST /users` MUST require a non-empty full name (trimmed); `PATCH /users/:id` MAY change it and MUST reject an empty one. The create and edit forms in `apps/web` ask for it (en/es/ca). Assumption: at most 100 characters.
- **S3** Existing users (user, verbatim): "vamos con la A, en producccion todavia no hay datos valoidos". Option A: the migration fills the name of every existing user with the part of the email before the `@`, and the column is `NOT NULL` from the start.
- **S4** The seeds give every user a name: the system admin seed uses a fixed name (assumption: "System Administrator", editable in the app; no new environment variable), and the dev and demo datasets give their users realistic names.
- **S5** Frozen on signing (agreed proposal: "se congela al firmar"): completing a review session copies the performer's current full name onto the session. A later rename does not change a completed session. The migration fills the copy for sessions completed before this change from the performer's name (after S3).
- **S6** The document shows the name (agreed proposal: "el documento muestra el nombre, y si no hay, el email como ahora"): `GET /review-history/:sessionId/document` returns the frozen name, and the review document page shows it as the signer; when a session has no frozen name it shows the email as today.

## Tasks

| ID  | Specs      | Route     | Status                     | Commit             |
| --- | ---------- | --------- | -------------------------- | ------------------ |
| T1  | S1-S4      | delegated | merged (PR #526, d8ff3477) | b3a53a4b..16e50089 |
| T2  | S1, S5, S6 | delegated | in progress                |                    |

- T1 (PR 1/2): `User.fullName` (migration with S3's backfill), domain entity, mapper, shared Zod schemas, create/update/list use cases and DTOs, Swagger, web create and edit forms, seeds, specs `user-management`, `user-admin-ui`, and the seed specs if they list user fields. Risk: item 1 (migration that fills existing rows).
- T2 (PR 2/2): `ReviewSession.performerName` (migration with S5's backfill), set at completion, document read and page, specs `review-session-management`, `review-document`, `review-document-ui`. Risk: item 1 (migration that fills existing rows).
- Route evidence: each PR is one unit of behavior, and T2 depends on T1, so no parallelism applies. T1 is delegated to one bounded writer under the long-session backstop: the parent context was already long, and a required `fullName` touches about 98 `new User(...)` sites in 52 files. T2 is delegated under the same backstop (the parent context is still long).

## Log

- L1 (2026-12-05, user, verbatim): "haz EN-245"
- L2 (2026-12-05) Exploration: `User` has no name field (`apps/api/prisma/schema.prisma:25-38`); the document reads the performer's email live through `UserDirectory` (`read-review-document.use-case.ts:155-159`). Proposed two slices; the user chose the signer name first ("sí, empieza por el nombre del firmante").
- L3 (2026-12-05, user, verbatim): "Creo que el nombre deberia ser obligatorio". Offered A (backfill from the email's local part, `NOT NULL`) or B (nullable column, required in API and forms); recommended B.
- L4 (2026-12-05, user, verbatim): "vamos con la A, en producccion todavia no hay datos valoidos".
- L5 (2026-12-05) T1 started on `signer-name/01-user-full-name`, delegated to one writer (context backstop).
- L6 (2026-12-05) T1 writer done: all suites green (validation 95, API unit 2116, integration 343, e2e 701, web 2035, lint). The writer had RED only for the validation schemas; the parent ran two mutation probes (create use case, create page), both failed as expected and were reverted. Parent fixed one out-of-surface fixture (`CommunityDetailPage.test.tsx`) and accepted `packages/validation/src/index.ts` (export). Commit db1c62ee.
- L7 (2026-12-05) T1 browser check (dev, admin): blank or spaces-only name blocked on create with the field error and no request; create with a name returns 201; edit prefills the name, blocks an empty one, and a rename returns 200 and is stored. First attempt hit a stale Vite pre-bundle of `@sf-manager/validation` (EN-290). Migration backfill on the dev database gave names like `admin`, `technician`. QA user `qa-fullname@sf-manager.example` left in the dev database.
- L8 (2026-12-05) Native review: the whole T1 diff exceeded the review context budget (`lens_context_budget_exceeded`, twice), so T1 was rewritten into code (b3a53a4b), rule tests (a7008fd0), fixture updates (0ece0c7f) and docs; the tree is identical to the backup branch `backup/signer-name-01`. b3a53a4b reviewed (risk, readability, reliability): approved, findings in EN-291. The test range reviewed (4 lenses): approved; a repository round-trip test for `fullName` was added (mutation probe: fails when `updateById` drops it), the rest is in EN-292.
- L9 (2026-12-05) Native review of the range up to 98827b9b: approved. R3-001 (no test pinned the admin seed's name, S4) fixed with `seed-admin.spec.ts`: two mutation probes (always the fixed name; another fixed name) each fail one test. The other suggestions are in EN-292.
- L10 (2026-12-05) Fresh review (worktree, mutation probes, also the independent verifier for risk item 1): APPROVE, 19 of 20 probes caught; `migrate diff` on a throwaway database shows no `fullName` drift. W-1 (demo users' names unchecked, probe P17 uncaught) fixed with a `createUserSchema` check in `demo-dataset.spec.ts` (P17 now fails one test); W-2 spec sentence no longer claims the document shows the name (T2); S-3 e2e now checks email and role unchanged and that a blank PATCH stores nothing; S-1 and S-2 registered as EN-293; S-4 commit column updated. The leftover review worktree was clean and removed.
- L11 (2026-12-05) T1 pushed as PR #526; CI green; merged as d8ff3477 (main CI green, run 47562631914). Undeployed: deploying runs the backfill on demo and production.
- L12 (2026-12-05) T2 started on `signer-name/02-frozen-signer-name`, delegated to one writer (context backstop).
- L13 (2026-12-05) T2 writer done: all suites green (API unit 2137, integration 351, e2e 702, web 2037, lint, typecheck). The writer had no RED before implementing; it probed the use case and the page afterwards. The parent probed the repository write (dropping `performerName` fails 2 integration tests). Page: the footer reads "Signed by: <name>", the email when there is no name.
- L14 (2026-12-05) T2 browser check (dev, admin): the migration backfilled completed sessions (`technician`, `rep`...); the document shows "Firmado por: technician"; after renaming the user to "Renamed Technician" the signed document still shows "technician" (frozen), then the name was restored. A first rename attempt was silently dropped by a stale browser-cached pre-bundle of `@sf-manager/validation` (EN-290, extended). Completing a new session was not exercised in the browser (it needs a technician login); the use case, integration and e2e tests cover it.
- L15 (2026-12-05) T2 native review (risk, readability, reliability, whole branch): approved. Fixed: a duplicated `describe('performerName')` block in the mapper spec (R2-001, R3-001); the e2e user-directory doubles' comment now sits above `findEmailsByIds` again (R2-002); the unreachable missing-user branch is commented (R2-005); the vacuous unit test 'keeps the recorded name when the user is renamed afterwards' was removed (R2-003, R3-003), since the freeze is proved by the repository integration test, the review-history e2e test and the browser check. R2-004 and R3-002 went to EN-294.
