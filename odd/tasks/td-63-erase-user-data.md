# TD-63 erase a deactivated user's personal data (part 1)

Locator: `odd/tasks/td-63-erase-user-data.md` (Engram mirror: `odd/td-63-erase-user-data/tasks`).
Objective: a system admin can erase the personal data of a deactivated user. Branch `td-63-erase-user-data/01-erase-deactivated-user`, delivery `ask-on-risk`, runners: Jest (`apps/api`, unit, e2e and integration), Vitest (`apps/web`).

## Specs

- S1: a minimal view of deactivated users with the deactivation date, system admin only.
- S2: a manual "Erase personal data" action, only for already deactivated users, with a confirmation that says it cannot be undone.
- S3: erasing anonymizes name and email and invalidates the password; deletes the registered signature (row and file), the drafts with their photos (rows and files), the sessions (refresh tokens) and the password reset links. All database changes are one transaction; files are deleted after it commits.
- S4: completed reviews are not touched: the frozen performer name and email, the signature copy and the document stay the same. The `User` row stays, because reviews point to it.
- S5: the email becomes free for a new account.
- S6: erased users leave the deactivated list; the date is kept in a new column `User.erasedAt` (migration).
- S7: docs say how to repeat the erasure after restoring a backup.
- S8: specs `user-management`, `user-admin-ui`, `review-session-management`, `reviewer-signature`; ADR-010 no longer says an erased user is recoverable; the manual's users page in three languages. TD-63 stays open for completed reviews (part 2).

## Tasks

| ID  | Specs      | Scope                                                       | Route  | Status |
| --- | ---------- | ----------------------------------------------------------- | ------ | ------ |
| T1  | S1-S6      | API: migration, deactivated list, erasure, tests            | inline | done   |
| T2  | S1, S2, S6 | Web: deactivated users page, link, texts, tests             | inline | done   |
| T3  | S7, S8     | Specs, ADR-010, deployment guide, manual, register, browser | inline | done   |

## Log

- L1 (2026-12-26), the user confirmed the scope (S1-S5, S7) and the spec changes (S8). Later the same day, to "¿Empiezo TD-63 haciendo que los usuarios borrados desaparezcan de la lista de desactivados y guardando la fecha de borrado en un campo nuevo, `erasedAt`, con su migración?": "bien continua con TD-63" (S6).
- Deferred: erasing completed reviews after a maximum period (needs legal advice and a change of ADR-010 rule 2) and automatic erasure by period.
- Decisions: `DELETE /users/:id/personal-data` with the existing `user:delete` permission; 404 for an unknown, active or already erased user. A new module `user-erasure` composes the auth, review-session and reviewer-signature persistence in one transaction, so `UsersModule` keeps importing nothing. Role, company and dates stay on the row: they identify nobody on their own.
- Finding: the review history resolves `performedByEmail` live from `User`, so after an erasure it carries the placeholder address. The pages show the frozen name first and the document uses only frozen values, so nothing visible changes for a session with a name.
- Test-first: the web page's nine tests failed against an empty page before it was written. The API tests were written after the code, so mutation probes stand in for RED: allowing active users, allowing a second erasure, keeping the signature row and keeping the sessions each fail a test. Dropping the transaction failed none, because the rollback test broke at the first write; it now breaks at the drafts, and that probe fails it. Dropping the `draft` filter fails none and is harmless: `discardDraftInTransaction` refuses any other status.
- Browser (Chrome, a throwaway copy made with the manual's capture tooling, not the dev database): draft with a photo and a registered signature, deactivation, erasure, files gone from disk, completed reviews byte-identical in the database, review and document still showing the name, email reused, 404 for an active and an already erased user, network failure keeps the row, manager gets 403, focus on the heading; Spanish and Catalan.
- Independent review of bef8c81c (2026-12-26): approved, no blockers, four warnings, all fixed. W-1: a request already running could store a signature or a draft after the erasure, for good; both writes now lock the user row first (`lockActiveUser`) and get 401. W-2: the restore guide told to save the list after the restore. W-3: missing row in `web-focus-management`. W-4: a deadlock with a token refresh was a 500, now 409 `TRANSACTION_CONFLICT`. Also added: a test that a review completed first survives, and the privacy notice's drafts line. Not done: naming the cause of a failed list load, because every error it can get has the same text.
- Second independent review, of cfb9e8d3 (2026-12-26): approved, no blockers or warnings; full integration suite 378 of 378. Suggestions applied: two clarifications in the restore guide and a real deadlock in the conflict test. Registered: EN-311.
- Found and registered: TD-68 (pages with a table are wider than a phone screen, so dialogs open partly outside it). It is older than this change.
- Risk: item 1 (irreversible deletion of stored data) and a migration. Needs an independent verification.
