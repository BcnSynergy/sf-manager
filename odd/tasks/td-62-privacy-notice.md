# TD-62 privacy notice

Locator: `odd/tasks/td-62-privacy-notice.md` (Engram mirror: `odd/td-62-privacy-notice/tasks`).
Objective: a privacy notice page inside the app, off until an installation configures it. Branch `td-62-privacy-notice/01-notice-page`, delivery `ask-on-risk`, runners: Jest (`apps/api`), Vitest (`apps/web`).

## Specs

- S1: a public page at `/privacy`, readable without signing in, served by the app itself, in en/es/ca.
- S2: linked from the login page and from the footer of every signed-in page (not the sidebar: `app-navigation` fixes its links).
- S3: the common text lives in the web app; the organization's details (controller, retention periods, legal bases, providers, transfers) come from each installation's configuration, never from the public repository.
- S4: off by default. Without configuration no link shows. A partial or invalid configuration stops the API at startup, naming the variables (assumption, same stance as `DEMO_MODE` and `SMTP_*`).
- S5: the text states only what the app does: deactivating an account does not erase it (TD-63), and session lifetimes are the configured ones.
- S6: TD-62 stays open until the organization validates the text and production publishes it.

## Tasks

| ID  | Specs  | Scope                                                       | Route  | Status |
| --- | ------ | ----------------------------------------------------------- | ------ | ------ |
| T1  | S3, S4 | API: `PRIVACY_*` settings, public `GET /privacy-notice`     | inline | done   |
| T2  | S1-S5  | Web: page, links, texts                                     | inline | done   |
| T3  | S3-S6  | Specs, compose, `prod.env.example`, docs, register, browser | inline | done   |

## Log

- L1 (2026-12-25): "Explicame mas a fondo las tareas a realizar para TD-62"
- L2 (2026-12-25), on who the controller is: "la organizacion que utiliza la aplicacion, pero en estos momentos no dispongo de asesoria legal"
- L3 (2026-12-25): "si", confirming the page inside the app, the spec change (new `privacy-notice`, adjusted `app-navigation`) and a local branch with the notice off by default.
- 2026-12-25, evidence: RED seen for the settings, endpoint, route and links before the code. API 2191 unit and 709 e2e tests, web 2156 tests, lint, types and format green. `App.test.tsx`: its fetch stub answered 401 to the new public route, which ends the session; it now answers `enabled: false`.
- 2026-12-25, browser (Chrome, fictitious settings): notice off (no link, "none published"), notice on from the login link, en/es/ca, 360px wide without overflow, and the footer link with a simulated `/auth/me` (no real login).
- Turbo does not pass `PRIVACY_*` from the shell to `npm run dev`; start the API with `npm run dev -w apps/api` to try the notice.
- Risk: none (new optional settings; without them only a hidden link and one public read are added).
- PR #580. Next: merge and deploys, each with the user's OK. S6 stays open after the merge.
- 2026-12-25, fresh review of `b328d79f`: APPROVE, no blockers. W-1..W-4 and S-1..S-6 fixed (log wording, erase procedure and log retention in the docs, es/ca statements tested, drafts and counters in the retention list). S-7 (loading text without a status role) matches the existing `PageLoading` pattern and is left as is. Web 2156 tests green; these text changes were not looked at again in the browser.
- 2026-12-25, pre-merge review of `b045747b`: APPROVE, no blockers. W-1 (orphan drafts: docs and TD-63), W-2 (`MaxFileSec`) and S-1..S-4 fixed.
- 2026-12-25, browser: the final text read in en, ca and es with fictitious settings.
- 2026-12-26, review of `699978e0`: APPROVE, no blockers. W-1 (tests assert the whole counters sentence), S-1 ("reset the password", the action that is counted) and S-2 (restart and recreate steps for the logs) fixed. Not looked at again in the browser: one verb per language.
