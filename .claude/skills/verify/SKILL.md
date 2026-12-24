---
name: verify
description: Check an SF-Manager change in the running app before reporting it complete. Use for every change that touches apps/web/**, and whenever a change needs the dev server, the seeded dev data, a dev database reset, or a browser check (golden path, spec edge cases, print layout, ES/CA translations).
---

# Verify a change in the running app

Passing tests show that the code is correct, not that the feature works in
the app. In `review-export` PR 12 the browser pass found headings that
printed near-white: they set their own color, which the print wrapper's forced
black did not reach. Neither the tests nor the fresh review had caught it.

## 1. Start the app

From the repository root:

```
docker compose up -d
npm run dev
```

- `docker compose up -d` starts Postgres and Mailpit (dev email:
  http://localhost:8025).
- `npm run dev` runs the API (http://localhost:3000, health at `/health`)
  and the web app (http://localhost:5173). Run it in the background. For
  the web app alone, use `npm run dev --workspace=apps/web`.
- First run on a machine: follow "Setup" in `docs/development.md`.
- After `npm ci`, run `npm run prisma:generate -w apps/api`. Without it the
  API fails to start, and the symptom in the browser is a broken login.
- Do not read `apps/api/.env`: it holds secrets. Ask the user about its
  values.

## 2. Log in

Claude cannot type passwords: ask the user to log in, then drive the page.
"Setup" step 4 in `docs/development.md` lists the seeded accounts and their roles.
Say which account the check needs.

## 3. Exercise the change

Use the `claude-in-chrome` skill.

1. Go through the golden path.
2. Go through the edge cases that the slice's spec names, including at
   least one action that must be refused or must fail.
3. Take a screenshot of each result that supports the report.

Some checks need more:

- **Finding a record**: the user and community lists have no search. Get
  the id with `psql` through `docker compose exec -T postgres` and open the
  URL directly.
- **Translations**: the language selector is in the nav and on the login
  page. The choice persists in `localStorage['sf-manager.locale']`; without
  it the browser language applies, else `en`.
- **Printing**: the native print dialog blocks the Chrome extension. Copy
  the `@media print` rules into a screen `<style>` with `javascript_tool`
  and take a screenshot. When a spec asks for real print-preview evidence,
  ask the user to open the preview.

## Dev data

"Setup" step 4 in `docs/development.md` describes the seeded dataset.

- Seeded rows are named `Dev Seed ...` and seeded users have
  `@sf-manager.example` emails (the admin is `SEED_ADMIN_EMAIL`,
  by convention `admin@sfmanager.local`). Anything else is QA data.
- Only the admin and the default organization profile row exist unless
  `apps/api/.env` sets `NODE_ENV` to exactly `development`.
- The seed never repairs a row that was edited by hand, and every run
  overwrites the organization profile.
- Change rows directly only with the user's OK, and restore them
  afterwards. If hand edits cannot be restored, reset (see below).

### Resetting the dev database

This deletes all the data in `sfmanager`, so get the user's explicit OK
before trying it. The commands are in `docs/development.md`, "One-time dev database
reset".

Prisma refuses `migrate reset` when an AI agent runs it. Show the user its
warning and ask again. Only if they agree, rerun it with
`PRISMA_USER_CONSENT_FOR_DANGEROUS_AI_ACTION` set to the exact text of
their reply. A consent given before the warning does not count.

## 4. Stop and report

- Stop the dev server if you started it. Stopping the `npm run dev` task
  can leave its `nest` and `vite` child processes running, so check that
  ports 3000 and 5173 are free.
- Report what you exercised, with which account, and what you saw.
- If part of the change was verified only by tests, say so explicitly.
