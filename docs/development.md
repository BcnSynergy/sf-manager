# Development

How to set up SF-Manager for development, the commands it offers, its
development and demo data, and what CI checks. For a short version, see
[Quick start](../README.md#quick-start) in the README. To run it on a server,
see [Deployment and operations](deployment.md).

Contents: [Setup](#setup) ·
[Other commands](#other-commands) ·
[One-time dev database reset](#one-time-dev-database-reset) ·
[Demo dataset](#demo-dataset) ·
[Continuous integration](#continuous-integration) ·
[Dependency updates](#dependency-updates)

## Setup

1. Install dependencies:
   ```
   npm install
   ```
2. Create `apps/api/.env` (git-ignored, not committed) with:

   ```
   DATABASE_URL="postgresql://sfmanager:sfmanager@localhost:5432/sfmanager?schema=public"
   JWT_SECRET="<32+ random characters, e.g. openssl rand -hex 32>"
   THROTTLE_KEY_SECRET="<a different 32+ character random string>"
   CORS_ORIGIN="http://localhost:5173"
   NODE_ENV=development
   ```

   `apps/api/.env.example` lists every variable the API reads; copy it as a
   starting point. `NODE_ENV=development` is what lets `prisma db seed`
   create the dev accounts below: with it unset (or any other value) the
   seed creates only the admin and logs that it skipped the rest, naming the
   target database host.
   On Windows PowerShell, avoid `Out-File -Encoding utf8` — it adds a BOM
   that breaks Prisma's env parsing (`DATABASE_URL` silently "not found").
   Use `-Encoding utf8NoBOM` (PowerShell 7+), or:

   ```powershell
   [System.IO.File]::WriteAllText("$PWD\apps\api\.env", 'DATABASE_URL="postgresql://sfmanager:sfmanager@localhost:5432/sfmanager?schema=public"' + "`n", [System.Text.UTF8Encoding]::new($false))
   ```

   If Docker Desktop is set to Windows containers, `docker compose up` will
   fail pulling `postgres:18-alpine` (Linux-only image). Switch with
   `docker desktop engine use linux` (or via the Docker Desktop tray icon).

   Auth-related env vars (`apps/api`):

   | Var                                        | Required           | Default                                                                                  | Notes                                                                                                                                                                                                                                                                                                                                                         |
   | ------------------------------------------ | ------------------ | ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
   | `JWT_SECRET`                               | Yes                | —                                                                                        | At least 32 characters, not one character repeated, no surrounding whitespace (`openssl rand -hex 32`). App throws at boot otherwise (EN-180, EN-182).                                                                                                                                                                                                        |
   | `THROTTLE_KEY_SECRET`                      | Yes                | —                                                                                        | Keys the HMAC that the login, refresh and password reset rate-limit counters are stored and logged under, so the table and the logs never hold a hash anyone can recompute from an email or an IP (EN-6). Changing it resets every counter and active block. Same rules as `JWT_SECRET`, and it must differ from it; app throws at boot otherwise (EN-180).   |
   | `CORS_ORIGIN`                              | Yes                | —                                                                                        | The web origin allowed to send credentialed requests (e.g. `http://localhost:5173` in dev). Must be an exact origin: lower case, no path, no trailing slash, no default port. App throws at boot when it is missing or malformed.                                                                                                                             |
   | `JWT_EXPIRES_IN`                           | No                 | `15m`                                                                                    | Access token lifetime, e.g. `15m`, `30m`, `2h`. Short because the web renews it silently with the refresh token (TD-5); the session itself lasts as long as the refresh token.                                                                                                                                                                                |
   | `REFRESH_TOKEN_IDLE_TTL`                   | No                 | `8h`                                                                                     | A refresh session not refreshed for this long ends (idle timeout). Same format as `JWT_EXPIRES_IN`; must be greater than zero, or the app throws at boot.                                                                                                                                                                                                     |
   | `REFRESH_TOKEN_ABSOLUTE_TTL`               | No                 | `7d`                                                                                     | A refresh session ends this long after its login, however often it is refreshed. Same format; must be greater than zero.                                                                                                                                                                                                                                      |
   | `REFRESH_TOKEN_REUSE_GRACE`                | No                 | `10s`                                                                                    | How long an already used refresh token is still honoured once (two tabs refreshing at the same time). Past it, presenting that token revokes the whole session. `0s` turns the grace off. The web gives up on a refresh after a fixed 9 s and assumes a grace of at least 10 s: below that, a slow refresh retried late can revoke the session (EN-173).      |
   | `REFRESH_TOKEN_COOKIE_PATH`                | No                 | `/auth`                                                                                  | Path of the refresh-token cookie, as the browser sees the auth routes. Must start with `/`. The production stack sets `/api/auth` (Caddy serves the API under `/api`).                                                                                                                                                                                        |
   | `REFRESH_RATE_LIMIT_MAX_ATTEMPTS`          | No                 | `60`                                                                                     | Refreshes allowed per client key within the window, counted apart from login attempts. Must be a positive integer.                                                                                                                                                                                                                                            |
   | `REFRESH_RATE_LIMIT_WINDOW_SECONDS`        | No                 | `60`                                                                                     | Length of the refresh rate-limit window, in seconds. Must be a positive integer.                                                                                                                                                                                                                                                                              |
   | `LOGIN_RATE_LIMIT_MAX_ATTEMPTS`            | No                 | `10`                                                                                     | Login attempts allowed per client key (IPv4 address or IPv6 /64 prefix) within the window. Must be a positive integer; the app throws at boot otherwise.                                                                                                                                                                                                      |
   | `LOGIN_RATE_LIMIT_WINDOW_SECONDS`          | No                 | `900`                                                                                    | Length of the login rate-limit window, in seconds. Must be a positive integer.                                                                                                                                                                                                                                                                                |
   | `LOGIN_EMAIL_RATE_LIMIT_MAX_FAILURES`      | No                 | `5`                                                                                      | Failed logins allowed per email before it is blocked. Failures are counted per normalized email (trimmed, lowercase) across all client keys, and a successful login resets the count. The attempt that reaches the limit is still answered `401`; the next one gets `429`. Must be a positive integer (at most 2147483647); the app throws at boot otherwise. |
   | `LOGIN_EMAIL_RATE_LIMIT_WINDOW_SECONDS`    | No                 | `900`                                                                                    | Length of the per-email failure window and of the block that follows the limit, in seconds. Must be a positive integer (at most 86400); the app throws at boot otherwise.                                                                                                                                                                                     |
   | `PASSWORD_RESET_RATE_LIMIT_MAX_ATTEMPTS`   | No                 | `10`                                                                                     | Requests allowed per client key within the window on each password reset endpoint (request and confirm are counted apart). Must be a positive integer; the app throws at boot otherwise.                                                                                                                                                                      |
   | `PASSWORD_RESET_RATE_LIMIT_WINDOW_SECONDS` | No                 | `900`                                                                                    | Length of the per-client-key password reset window and of the block that follows the limit, in seconds. Must be a positive integer (at most 86400).                                                                                                                                                                                                           |
   | `TRUST_PROXY`                              | No                 | off                                                                                      | How many trusted proxy hops sit between the client and the API, for the client IP that the login, refresh and password reset rate limits use. Accepted: unset, empty or `false` (off, use the socket address); `true` (one hop); a positive integer N (N hops). Any other value makes the app throw at boot. See the topology table below.                    |
   | `API_DOCS_ENABLED`                         | No                 | on outside production, off in production                                                 | Serves Swagger UI and the OpenAPI document at `/docs`. Accepted: unset or empty (the default), `true`, `false` (exact, lowercase). Any other value makes the app throw at boot.                                                                                                                                                                               |
   | `DEMO_MODE`                                | No                 | off                                                                                      | Marks the public demo: `GET /demo` then lists the demo accounts, and the web app shows the Demo banner and those accounts on its login page. Only the demo override sets it. Accepted: unset or empty (the default), `true`, `false` (exact, lowercase). Any other value makes the app throw at boot.                                                         |
   | `FILE_STORAGE_DIR`                         | Only in production | `storage` under the working directory outside production (`apps/api` with `npm run dev`) | Directory for uploaded files such as the organization logo. The app throws at boot in production without it; the API image sets it to `/var/lib/sf-manager/files`.                                                                                                                                                                                            |
   | `SMTP_HOST`                                | Only in production | `localhost` (port `1025`, the Mailpit catcher) outside production                        | SMTP relay for outgoing email ([Email](deployment.md#email)). The app throws at boot in production without it.                                                                                                                                                                                                                                                |
   | `SMTP_PORT`                                | No                 | `587` in production, `1025` outside it                                                   | Port `465` uses implicit TLS; any other port upgrades with STARTTLS, which production always requires, and any environment requires when credentials are set. Must be a positive integer up to 65535.                                                                                                                                                         |
   | `SMTP_USER`                                | Only in production | —                                                                                        | SMTP login. Set together with `SMTP_PASSWORD`, or neither outside production.                                                                                                                                                                                                                                                                                 |
   | `SMTP_PASSWORD`                            | Only in production | —                                                                                        | SMTP password or key, no surrounding whitespace.                                                                                                                                                                                                                                                                                                              |
   | `SMTP_FROM`                                | Only in production | `SF-Manager <no-reply@sf-manager.local>` outside production                              | Sender, e.g. `SF-Manager <no-reply@example.com>`; must contain an email address on a domain the relay has authenticated.                                                                                                                                                                                                                                      |
   | `PRIVACY_*`                                | No                 | off                                                                                      | The privacy notice at `/privacy` ([Privacy notice](deployment.md#privacy-notice)). Set none, or all the required ones; the app throws at boot on incomplete or invalid values.                                                                                                                                                                                |
   | `SEED_ADMIN_EMAIL`                         | Only for seeding   | —                                                                                        | Used by `prisma db seed` to create/update the admin user.                                                                                                                                                                                                                                                                                                     |
   | `SEED_ADMIN_PASSWORD`                      | Only for seeding   | —                                                                                        | Used by `prisma db seed` to create/update the admin user.                                                                                                                                                                                                                                                                                                     |
   | `NODE_ENV`                                 | For dev seed data  | —                                                                                        | Must be exactly `development` for `prisma db seed` to create the dev accounts.                                                                                                                                                                                                                                                                                |

   `TRUST_PROXY` must match the real topology; a wrong value either lets a
   client choose its own rate-limit key (too high) or puts every client in one
   bucket (too low):

   | Topology                                           | `TRUST_PROXY`                                                                                                  |
   | -------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
   | No proxy (API reachable directly)                  | unset (off)                                                                                                    |
   | One reverse proxy (e.g. nginx) in front of the API | `true` (or `1`)                                                                                                |
   | CDN plus a reverse proxy                           | `2`                                                                                                            |
   | Edge proxy plus the stack's Caddy (production)     | `2`                                                                                                            |
   | PaaS (e.g. Vercel)                                 | Confirm the platform's documented number of forwarding hops before setting any value; this guide asserts none. |

   IPv6 clients are limited per `/64` prefix, and an IPv4-mapped IPv6 address
   (`::ffff:a.b.c.d`) counts as the IPv4 address.

   The per-client counters of login attempts, refreshes and password reset
   calls are persisted in Postgres (table `ThrottleCounter`, keyed by a hash
   of the client key, no raw IP). They survive API restarts and are shared by
   every API instance, at the cost of one extra database statement per
   limited request; a request that is already blocked only locks the row and
   does not rewrite it. Expired rows are cleaned up in small batches under a
   500 ms statement timeout. If the counter write fails, the request is
   refused: a login with 503 and a `Retry-After` header, a refresh or a
   password reset call with 500. The window is fixed, so up to about twice
   the limit can pass around a window boundary.

3. Start Postgres and Mailpit, which catches the email the API sends in
   development (open http://localhost:8025 to read it):
   ```
   docker compose up -d
   ```
4. Build the shared validation package, generate the Prisma client, run the
   migration and seed an admin user:

   ```
   npm run build -w packages/validation
   npm run prisma:generate -w apps/api
   npm exec -w apps/api -- prisma migrate dev
   npm exec -w apps/api -- prisma db seed
   ```

   The API doesn't yet expose a dedicated `prisma:migrate`/`prisma:seed`
   npm script (only `prisma:generate`/`prisma:push` exist in
   `apps/api/package.json`), so the Prisma CLI is invoked directly via
   `npm exec`. `SEED_ADMIN_EMAIL`/`SEED_ADMIN_PASSWORD` must be set in
   `apps/api/.env` before running the seed step — that's the admin account
   you'll log in with.

   With `NODE_ENV=development` the seed also creates the dev accounts below.
   Every one of them shares one public, dev-only password:
   `sf-manager-dev-1`.

   | Account                            | Role                                                 |
   | ---------------------------------- | ---------------------------------------------------- |
   | `technician@sf-manager.example`    | Maintenance technician (Dev Seed Fire Safety A)      |
   | `technician2@sf-manager.example`   | Maintenance technician (Dev Seed Fire Safety B)      |
   | `companymgr@sf-manager.example`    | Maintenance company manager (Dev Seed Fire Safety A) |
   | `rep@sf-manager.example`           | Community representative                             |
   | `manager@sf-manager.example`       | Manager with `VIEW_ALL_REVIEWS`                      |
   | `manager-nocap@sf-manager.example` | Manager without capabilities                         |

   Besides the accounts, the same seed creates two maintenance companies, two
   communities (`Dev Seed Residences North` and `Dev Seed Residences South`,
   two extinguishers each), the assignments for those accounts, three
   extinguisher questions, an active `Dev Seed Extinguisher Quarterly Check`
   template and an active `Dev Seed Extinguisher Annual Check` template, four
   completed review sessions (three Quarterly, one Annual, the Annual one in
   North) and one draft session (recorded by `rep@`, 1 of 2 elements). It also
   overwrites the organization profile.
   Session timestamps are the moment of the run; nothing is backdated.

   The seed is additive and idempotent: rerunning it creates nothing that
   already exists. If an account already exists with a different role or
   company, the seed warns and leaves it alone; run `prisma migrate reset`
   then `prisma db seed` (see below) to get a clean one.

5. Run everything:

   ```
   npm run dev
   ```
   - API: http://localhost:3000 (Swagger docs at `/docs`, health check at `/health`)
   - Web: http://localhost:5173

   The web app asks you to log in: open http://localhost:5173, which
   redirects to `/login`, and use the seeded admin or one of the development
   accounts in step 4.

## Other commands

- `npm run build` — build all apps/packages (Turborepo).
- `npm run lint` — lint everything, including the ADR-013 Prisma-boundary rule.
  It only reports; `npm run lint:fix -w apps/api` applies the API's auto-fixes.
- `npm run format` — format the repo with Prettier; `npm run format:check`
  only reports (CI runs it).
  Formatting-only commits are listed in `.git-blame-ignore-revs`; run
  `git config blame.ignoreRevsFile .git-blame-ignore-revs` once to skip them
  in `git blame`.
- `npm run typecheck -w apps/api` — type-check the API including its specs,
  which `nest build` excludes and Jest does not type-check.
- `npm run test` — run every package's test suite (unit only; needs no database).
- In `manual/`, which the commands above leave out except the formatting
  ones: `npm ci`, then `npm run dev` to edit the user manual, or
  `npm run build && npm test` to build and check it as CI does. Set
  `ASTRO_TELEMETRY_DISABLED=1` to turn off Astro's telemetry.
- `npm run manual:demo-qr -w apps/api` — rewrite `manual/src/data/demo-qr.json`
  (the demo's communities, extinguisher codes and accounts, for the manual's
  QR page and demo tour) after a change to the demo dataset, then run
  `npm run format`. An API test fails until the two match.
- In `manual/`, `node scripts/capture.mjs --set introduction --locales
es,ca,en --out src/assets/screenshots` takes the manual's screenshots (the sets
  are in `scripts/shots.mjs`: `introduction`, `setup` and `daily`, which runs
  a review on its copy's data; `pilot` is only a trial) from a throwaway local copy of
  the app: for each language it creates the `sfmanager_manual` database in the
  docker compose Postgres, seeds the public demo dataset, starts the built API
  (port 3100) and the web app (port 5180) with their own settings, signs in
  with the demo accounts, saves each screen as lossless WebP, and then drops
  the database and its files. It refuses any other database and busy ports,
  reads nothing from `apps/api/.env`, and needs the repository built
  (`npm run build` at its root), Docker running and Google Chrome installed. A
  failed run keeps the screenshots it had already taken.
- `npm run test:integration -w apps/api` — run the API's real-database
  integration suite (`src/**/*.integration.spec.ts` plus
  `test/app.integration.spec.ts`). Each run gets its own freshly created and
  migrated database, named `sf_manager_test_<8-char timestamp>_<6-char
random>` (the timestamp is embedded so stale runs can be aged out), on the
  docker-compose Postgres instance — never the dev database `sfmanager`. A
  run's database is dropped when it finishes; a database from a run that
  crashed before teardown is swept and dropped automatically by the next
  run once it is older than 24 hours. Runs are isolated from each other, so
  it's safe to run `test:integration` concurrently (e.g. in two terminals)
  or as a routine full-suite check — nothing here touches `sfmanager`.
- `npm run test:e2e -w apps/api` — the remaining `*.e2e-spec.ts` suite
  (stubbed dependencies, no database).

The API's test scripts run Jest under `node --experimental-vm-modules`:
NestJS 12 ships only ES modules, and Jest loads them from the CommonJS test
build through `require(esm)` only with that flag. To run `npx jest` directly
in `apps/api`, set `NODE_OPTIONS=--experimental-vm-modules` first. Each run
prints Node's "ExperimentalWarning: VM Modules is an experimental feature";
it is expected and not a failure.

## One-time dev database reset

If the dev database (`sfmanager`) ever needs resetting to a clean seeded
state (for example after manually editing rows for a QA/demo session), run
once, from the repository root:

```
npm exec -w apps/api -- prisma migrate reset
npm exec -w apps/api -- prisma db seed
```

`prisma migrate reset` prompts before dropping and recreating `sfmanager`
(no `--force` is used here, deliberately, so it always asks); the reset
also restores the migration-defined foreign keys the dev volume may be
missing if it predates them. `prisma db seed` is idempotent, so it is safe
to run again even if the reset already seeded on its own. Afterwards the
database holds the seeded admin and, when `NODE_ENV=development` is set in
`apps/api/.env`, the dev dataset described above (accounts, companies,
communities, template and sessions). Without `NODE_ENV=development` only the
admin and the migration's default organization profile row exist. This reset is
manual and destructive to `sfmanager` — it is never run by
`test:integration` or any other automated command.

## Demo dataset

The public demo's data (spec `demo-seed-data`) is a separate dataset with its
own entry, `apps/api/src/shared/seeding/demo-seed.main.ts`: the property
manager `Finques Mediterrània` with its logo, three maintenance companies,
six communities with twenty-four extinguishers, the extinguisher checklist
in Spanish (a quarterly and an annual template) and twelve review sessions
dated in the past. It runs only with `SEED_DEMO_DATA=true`; any other value
writes nothing and exits with an error. It seeds the admin from
`SEED_ADMIN_EMAIL`/`SEED_ADMIN_PASSWORD` too, never the dev dataset.

Seed it into an empty, migrated database, not `sfmanager` (it would mix with
the dev data), and give it its own file directory, since it stores the logo
and signatures. For example, with a scratch database on the docker-compose
Postgres, from the repository root:

```
docker compose exec -T postgres createdb -U sfmanager sfmanager_demo
export DATABASE_URL=postgresql://sfmanager:sfmanager@localhost:5432/sfmanager_demo
export FILE_STORAGE_DIR="$(mktemp -d)"
npm exec -w apps/api -- prisma migrate deploy
SEED_DEMO_DATA=true npm run seed:demo -w apps/api
```

Drop it afterwards with `docker compose exec -T postgres dropdb -U sfmanager
sfmanager_demo` and remove the `$FILE_STORAGE_DIR` directory.

The API image runs the compiled entry:
`node dist/seed/src/shared/seeding/demo-seed.main.js`.

Every demo account shares one public password: `sf-manager-demo-1`.

| Account                                                               | Role                                            |
| --------------------------------------------------------------------- | ----------------------------------------------- |
| `gestor@demo.sf-manager.example`                                      | Manager with `VIEW_ALL_REVIEWS`                 |
| `empresa1@`, `empresa2@`, `empresa3@demo.sf-manager.example`          | Maintenance company managers                    |
| `tecnico1a@`, `tecnico1b@demo.sf-manager.example`                     | Technicians of Extintores Llobregat             |
| `tecnico2@demo.sf-manager.example`                                    | Technician of ProtecFoc Serveis                 |
| `tecnico3@demo.sf-manager.example`                                    | Technician of Garraf Seguridad Contra Incendios |
| `presidente1@`, `presidente2@`, `presidente3@demo.sf-manager.example` | Community representatives, two communities each |

Each extinguisher keeps a fixed code (the one its QR label encodes), so a
printed sheet of the demo's labels stays valid: `DEM` + the community key
(`MA`, `JA`, `SE`, `PR`, `VD`, `TR`) + `EXT` + `22` to `26`, for example
`DEMMAEXT22`. Every technician and representative has a seeded signature, so
they can sign a review straight away.

## Continuous integration

Every pull request and every push to `main` runs the `ci` job
(`.github/workflows/ci.yml`) on Node 24: install, build, a check that no
test or seed helper reached the API build output, lint, format check,
ShellCheck, API typecheck, unit tests, API e2e tests, API integration tests,
the user manual's install, build and checks, the deploy script tests and the
image smoke test (see [Images in CI](deployment.md#images-in-ci)), in that order. The integration tier
runs against a throwaway Postgres service container, and the `ci` job uses
no secrets and a read-only token. Only the `publish` job, which runs on
`main` alone, gets write access to packages (see
[Images in CI](deployment.md#images-in-ci)).

After `ci`, the `manual (build)` job builds and checks the user manual again
and uploads it as a Pages artifact, in pull requests too. On a push to
`main`, while `main` still points at that commit, `manual (publish)` deploys
it to <https://bcnsynergy.github.io/sf-manager/> through the `github-pages`
environment (main only), with just the `pages: write` and `id-token: write`
permissions. Pages must stay set to "GitHub Actions" in the repository
settings.

Branch protection on `main` is applied once the `ci` check has run green
there (see ADR-017). From then on, the `ci` check is required for everyone,
including the admin (no bypass). Branches do not have to be up to date with `main` before
merging. A pull request is not required, but a direct push is only accepted
for a commit that already has a green `ci` run. Renaming the job breaks
merges until branch protection is updated. To roll back, remove branch
protection first, then revert the workflow; see
[ADR-017](adr/ADR-017-ci-merge-barrier.md).

## Dependency updates

Dependabot (`.github/dependabot.yml`) checks every week and opens PRs;
none merges on its own.

- Base images (`node`, `caddy`, `postgres`): a new digest for the same tag,
  one PR per image (see
  [Production deployment](deployment.md#production-deployment)). The `rclone` image is
  pinned by full version, so it also gets minor and patch versions. Majors
  are ignored for all of them. CI's own Postgres service image is not
  covered (EN-107).
- npm (the whole workspace, from the root `package-lock.json`): minor and
  patch updates in one grouped PR, each major in its own PR.
  `@nestjs/throttler` is pinned to an exact version on purpose and excluded
  from the group, so every update to it arrives as its own PR (each upgrade
  must re-check the login e2e, TD-48). Prisma (`prisma`, `@prisma/*`) has its
  own grouped PR, because a Prisma minor can change the error metadata the
  repositories read (TD-49).
- npm (the user manual, from `manual/package-lock.json`): minor and patch
  updates in one grouped PR, each major in its own PR.
- GitHub Actions: workflows pin actions by major tag, so every update is a
  major; all of them arrive in one grouped PR.

Dependabot alerts and security updates are enabled in the repository
settings, not in `dependabot.yml`. When an advisory affects an npm package
or a GitHub Action, GitHub raises an alert, and when a patched version
exists Dependabot opens a security PR for it, outside the weekly schedule
and the groups above. The advisory database has no entries for Docker base
images, so those only get the weekly digest PRs.
