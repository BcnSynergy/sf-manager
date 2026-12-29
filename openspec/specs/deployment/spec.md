# Deployment Specification

## Purpose

Defines how SF-Manager runs in production: one Docker Compose stack on a single server, with Postgres, the API, and Caddy serving both the web app and the API on one origin, behind an edge proxy that is the server's only public entry point.

## Requirements

### Requirement: One-command production stack

The repository MUST provide `docker-compose.prod.yml`, which starts Postgres, the API, the backup service, the off-site copy service and Caddy with one `docker compose ... up -d` command. The API and web services MUST run the images CI published (see "Images built and published by CI") under the tag `IMAGE_TAG` names in `prod.env`, which the operator sets to `sha-<short commit SHA>` of the commit the checkout is on, so the compose file and the images come from the same commit. The documented start command MUST NOT build an image on the server: a missing image MUST stop it with an error. With `IMAGE_TAG` empty or unset, pulling those images MUST fail instead of running other images, and `up -d --build` MUST build both images from the checkout under the tag `local`, which CI MUST NOT publish. Its Compose project name MUST differ from the dev stack's, so both can run on one machine.

#### Scenario: First start

- GIVEN a server with Docker and the edge proxy running (see "Single public origin"), a checkout of a commit that was green on `main`, and a filled-in `prod.env` whose `IMAGE_TAG` is `sha-<short SHA of that commit>`
- WHEN the operator runs `docker compose -f docker-compose.prod.yml --env-file prod.env pull api web` and then `docker compose -f docker-compose.prod.yml --env-file prod.env up -d --no-build`
- THEN Postgres, the API, the backup service, the off-site copy service and Caddy are running, the API and web from the images published for that commit, with no image built on the server
- AND `https://<SITE_ADDRESS>/api/health` returns 200 with `{"status":"ok","db":"ok"}`

#### Scenario: No image tag set

- GIVEN `prod.env` leaves `IMAGE_TAG` empty
- WHEN the operator runs `docker compose -f docker-compose.prod.yml --env-file prod.env pull api web`
- THEN the pull fails, saying the API and web images were not found, and no published image is run

#### Scenario: Image not published

- GIVEN `IMAGE_TAG` names a tag CI did not publish
- WHEN the operator runs the pull and start commands of "First start"
- THEN the pull fails, saying the images were not found, and the start command builds no image on the server

#### Scenario: Build from the checkout

- GIVEN `prod.env` leaves `IMAGE_TAG` empty
- WHEN the operator runs `docker compose -f docker-compose.prod.yml --env-file prod.env up -d --build`
- THEN both images are built from the checkout and the stack starts as in "First start"

#### Scenario: Missing configuration

- GIVEN `prod.env` lacks a required value (`SITE_ADDRESS`, `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`, `JWT_SECRET` or `THROTTLE_KEY_SECRET`)
- WHEN the operator starts the stack
- THEN Compose refuses to start it and names the missing variable

### Requirement: Secret strength

The API MUST refuse to start when `JWT_SECRET` or `THROTTLE_KEY_SECRET` is shorter than 32 characters (counted as Unicode characters, not UTF-16 code units), is one character repeated, or starts or ends with whitespace, and when `THROTTLE_KEY_SECRET` equals `JWT_SECRET`. The error MUST name the variable and the rule it breaks, and MUST NOT contain the secret's value or its length.

#### Scenario: Short secret

- GIVEN `JWT_SECRET` or `THROTTLE_KEY_SECRET` has fewer than 32 characters
- WHEN the API starts
- THEN it exits without serving requests, with an error that names the variable and the minimum length

#### Scenario: One repeated character

- GIVEN `JWT_SECRET` or `THROTTLE_KEY_SECRET` is one character repeated, such as 64 times `a`
- WHEN the API starts
- THEN it exits without serving requests, with an error that names the variable and says it must not be a single repeated character

#### Scenario: Whitespace around a secret

- GIVEN `JWT_SECRET` or `THROTTLE_KEY_SECRET` starts or ends with a space, tab or newline
- WHEN the API starts
- THEN it exits without serving requests, with an error that names the variable

#### Scenario: Same secret twice

- GIVEN `THROTTLE_KEY_SECRET` has the same value as `JWT_SECRET`
- WHEN the API starts
- THEN it exits without serving requests, with an error saying `THROTTLE_KEY_SECRET` must differ from `JWT_SECRET`

#### Scenario: Generated secrets accepted

- GIVEN each secret was generated with `openssl rand -hex 32` (64 characters), and the two differ
- WHEN the API starts
- THEN it starts normally

### Requirement: Outgoing email settings

The API MUST send email only through an SMTP relay configured by `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD` and `SMTP_FROM` (ADR-018), so changing provider needs no code change. In production it MUST refuse to start when `SMTP_HOST`, `SMTP_USER`, `SMTP_PASSWORD` or `SMTP_FROM` is missing or empty, and MUST require TLS on the connection (implicit TLS on port 465, STARTTLS otherwise); outside production it MUST require TLS whenever credentials are configured. An empty or whitespace-only value counts as missing. `SMTP_FROM` MUST be an email address or `Name <address>`, where the name MAY be in double quotes; any other value, including one with quotes kept around the whole value, MUST stop the API at start. Errors MUST name the variable and MUST NOT contain the password. Outside production, with no `SMTP_HOST`, it MUST send to the local catcher at `localhost:1025` (Mailpit in `docker-compose.yml`), without credentials, ignoring the other SMTP values. A failed send MUST be logged with its error codes only, never the recipient or the content.

#### Scenario: Missing SMTP setting in production

- GIVEN `NODE_ENV=production` and one of `SMTP_HOST`, `SMTP_USER`, `SMTP_PASSWORD` or `SMTP_FROM` is unset or empty
- WHEN the API starts
- THEN it exits without serving requests, with an error that names the variable

#### Scenario: Invalid SMTP setting

- GIVEN `SMTP_HOST` is set (always the case in production) and `SMTP_PORT` is not a whole number from 1 to 65535, `SMTP_PASSWORD` starts or ends with whitespace, `SMTP_FROM` is neither an email address nor `Name <address>` (for example, it keeps quotes around the whole value), or only one of `SMTP_USER` and `SMTP_PASSWORD` is set
- WHEN the API starts
- THEN it exits without serving requests, with an error that names the variable and does not contain the password

#### Scenario: Local development

- GIVEN `NODE_ENV` is not `production` and `SMTP_HOST` is unset
- WHEN the API sends an email
- THEN it delivers it to `localhost:1025` without credentials, where the Mailpit service catches it

#### Scenario: Failed send

- GIVEN the relay refuses a message or cannot be reached within a few seconds
- WHEN the API sends an email
- THEN the send fails, and the API log records the failure with its error codes, without the recipient's address or the message

### Requirement: Migrations before serving

The API container MUST apply pending Prisma migrations (`prisma migrate deploy`) before the API accepts requests. If migrating fails, the API MUST NOT start serving.

#### Scenario: Pending migrations

- GIVEN a database without the latest migrations
- WHEN the API container starts
- THEN every pending migration is applied
- AND the API then serves requests

#### Scenario: Migration failure

- GIVEN the API container cannot migrate the database (for example, wrong credentials)
- WHEN it starts
- THEN the container exits with a non-zero status without serving requests

### Requirement: API health in the stack

The API service MUST declare a Compose healthcheck that passes only while the API's `/health` route answers 200, that is, while the API serves requests and reaches the database. Its start period MUST allow pending migrations to run before a failed check counts. Caddy (the `web` service) MUST start only once the API is healthy, so the start command fails, naming the unhealthy API, instead of forwarding `/api/*` to an API that cannot start.

#### Scenario: Healthy start

- GIVEN a stack whose API applies its migrations and starts
- WHEN the operator starts the stack
- THEN the API container reports `healthy` and Caddy starts after it

#### Scenario: API never becomes healthy

- GIVEN an API container that exits before it serves, for example after a failed migration
- WHEN the operator starts the stack
- THEN the start command fails, naming the API container
- AND Caddy is not started

#### Scenario: Database unreachable

- GIVEN a running stack whose database stops answering
- WHEN the API's healthcheck runs
- THEN the check fails, and after its retries the API container reports `unhealthy`

### Requirement: Production monitoring

A GitHub Actions workflow MUST check the production site from outside the server, MUST be scheduled every 15 minutes, and MUST also be runnable by hand. GitHub runs schedules on a best-effort basis (a run may start late or be skipped), so the schedule is not a guarantee of detection time. A check MUST fail when `/api/health` does not answer 200 with `"status":"ok"` and `"db":"ok"` over a trusted HTTPS connection, after retrying a few times so that one dropped request does not alert, or when the site's certificate expires within 14 days. A failed check fails the workflow run, and GitHub's failed-run notification is the alert. The workflow MUST run only in this repository, never in forks.

#### Scenario: Healthy site

- GIVEN a production site whose API reaches its database and whose certificate expires in more than 14 days
- WHEN the scheduled check runs
- THEN the check succeeds

#### Scenario: API down or database unreachable

- GIVEN a production site whose `/api/health` does not answer 200 with the database ok, or does not answer at all
- WHEN the scheduled check runs
- THEN the check fails after its retries, naming the health check

#### Scenario: Untrusted certificate

- GIVEN a production site whose certificate the runner does not trust
- WHEN the scheduled check runs
- THEN the check fails

#### Scenario: Certificate about to expire

- GIVEN a production site whose certificate expires within 14 days, for example because Caddy could not renew it
- WHEN the scheduled check runs
- THEN the check fails, naming the certificate and its expiry date

### Requirement: Deploy from CI

A GitHub Actions workflow MUST deploy one commit to a target, `production` (the default) or `demo` (the "Demo stack"), when started by hand, and MUST NOT start on any other event. Its job MUST run in the GitHub environment named after the target, which requires the maintainer's approval, accepts runs from the `main` branch only, and alone holds that target's deploy secrets (the SSH key, the server's pinned host key and the SSH target). Each target MUST have its own deploy key, and each key's forced command MUST fix the target on the server (the demo's passes `demo`), so the client can never choose it: production's key cannot deploy the demo, nor the demo's production. Deploys of one target MUST run one at a time, independently of the other's. The target and the commit are inputs; an empty commit means the current `main`. For the demo, the script MUST use the demo's own checkout (`~/sf-manager-demo`), `docker-compose.demo.yml` and `demo.env` wherever production's steps below use the production checkout and `prod.env`, and MUST NOT touch production's checkout, `prod.env` or stack. The workflow MUST refuse, before contacting the server, a commit that is not on `main` or whose API and web images CI did not publish (CI publishes them only for commits green on `main`). On the server, the deploy key's `authorized_keys` entry MUST force one deploy script, installed outside the checkout, and MUST NOT allow port, agent or X11 forwarding or a terminal. The script MUST accept only a full 40-character lower-case commit SHA, MUST refuse a commit that is not on `origin/main`, and then MUST run the upgrade steps of "One-command production stack": check out the commit, pull the API and web images tagged `sha-<first 7 characters of the SHA>`, set `IMAGE_TAG` in `prod.env` to that tag (adding the line when missing, leaving the other lines unchanged) and start the stack with `up -d --no-build`. When the pull fails, or a hangup or termination signal interrupts it (for example when a cancelled run drops the SSH session), the script MUST check out the previous commit again and leave `prod.env` unchanged. Any failing step MUST fail the deploy. After the server step, the workflow MUST run the production check of "Production monitoring" against the target's site, and its failure MUST fail the run. The workflow MUST run only in this repository, never in forks.

#### Scenario: Deploy the demo

- GIVEN the demo runs from `~/sf-manager-demo` and a commit on `main`, other than the one the demo runs, whose images CI published
- WHEN the maintainer starts the deploy workflow with the target `demo` and that commit, and approves the `demo` environment
- THEN the demo's checkout is at that commit, `demo.env` has `IMAGE_TAG=sha-<short SHA>`, the demo runs those images (its reset starts it over), and the check of the demo's site succeeds
- AND production's checkout, `prod.env` and stack are unchanged

#### Scenario: The client cannot choose the target

- GIVEN production's deploy key, whose forced command passes no target
- WHEN it is used to send `demo <SHA>`
- THEN the script refuses it as not a full commit SHA, without touching either checkout, env file or Docker

#### Scenario: An unknown target fails closed

- GIVEN a deploy key whose forced command passes a word other than `production` or `demo` (for example a mistyped `demo`)
- WHEN it is used to send a valid commit SHA
- THEN the script refuses it, naming the unknown target, and deploys neither target

#### Scenario: Deploy a green commit

- GIVEN a commit on `main` whose images CI published
- WHEN the maintainer starts the deploy workflow with that commit and approves the `production` environment
- THEN the server's checkout is at that commit, `prod.env` has `IMAGE_TAG=sha-<short SHA>`, the stack runs the images published for it, and the production check succeeds

#### Scenario: Roll back

- GIVEN production runs a commit of `main`
- WHEN the maintainer deploys an older commit of `main`
- THEN production runs the older commit's images; migrations the newer version applied are not undone
- AND a commit whose stack's Caddy publishes host ports itself (from before the edge proxy, `demo-instance` T1) is out of this scenario once the server runs the edge proxy: the edge proxy holds those ports, so the rollback to it is manual (stop the edge proxy first, `docs/deployment.md` "Moving a server behind the edge proxy")

#### Scenario: Commit not on main or not published

- GIVEN a commit that is not on `main`, or whose images CI did not publish
- WHEN the maintainer starts the deploy workflow with it
- THEN the run fails before contacting the server, and production is unchanged

#### Scenario: Anything but a full commit SHA

- GIVEN the deploy key
- WHEN it is used to send anything other than a full 40-character lower-case SHA of a commit on `origin/main` (a short or upper-case SHA, extra arguments, a shell command, an unknown commit or one off `main`)
- THEN the script refuses it, naming the reason, without touching the checkout, `prod.env` or Docker

#### Scenario: Failed pull

- GIVEN the images for the commit cannot be pulled
- WHEN the deploy runs
- THEN the running stack is not restarted and the run fails
- AND the checkout is back at the previous commit and `prod.env` is unchanged, so both still match the running stack

#### Scenario: Cancelled during the pull

- GIVEN a deploy whose pull is still running
- WHEN the run is cancelled and the script gets a hangup or termination signal
- THEN the stack is not restarted, the checkout is back at the previous commit and `prod.env` is unchanged

### Requirement: First admin

The operator MUST be able to create or reset the system admin inside the production stack with one documented command that reads `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD` from the operator's shell. The production image runs with `NODE_ENV=production`, so this command MUST NOT create the dev seed accounts or dataset. The long-running API container SHALL NOT receive the seed credentials.

#### Scenario: Admin created

- GIVEN a running production stack with an empty user table
- WHEN the operator runs the documented seed command with `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD` exported
- THEN exactly one user exists, with that email and role `SYSTEM_ADMIN`
- AND that user can log in through `https://<SITE_ADDRESS>`

#### Scenario: Seed credentials stay out of the API

- GIVEN the production stack is running
- WHEN the API container's environment is inspected
- THEN it holds no `SEED_ADMIN_EMAIL` or `SEED_ADMIN_PASSWORD`

### Requirement: Single public origin

Caddy MUST serve the built web app and forward `/api/*` to the API with the `/api` prefix removed, on the same origin. The web app MUST be built to call the API at `/api`. A path with no matching file MUST return the web app's `index.html`. The server's only public entry point MUST be the edge proxy (`deploy/edge`), its own Compose project and the only service that publishes host ports (80 and 443): it MUST forward each site to its stack's Caddy (the `web` service) over a shared Docker network, passing the `Host` header on unchanged. No service of the production stack, Caddy included, SHALL publish a host port. The edge proxy MUST be started before the stack, which joins its network, and a deploy of the stack MUST NOT restart it. While the stack's Caddy is being recreated by a deploy, the edge proxy MUST hold incoming requests for up to 30 seconds instead of failing them at once. (Changed by `demo-instance` T1: before, the stack's Caddy published ports 80 and 443 itself.)

#### Scenario: API through the proxy

- GIVEN the production stack is running
- WHEN a client requests `https://<SITE_ADDRESS>/api/health`
- THEN the API answers its `/health` route

#### Scenario: Client-side route

- GIVEN the production stack is running
- WHEN a browser opens `https://<SITE_ADDRESS>/review-sessions/<id>` directly
- THEN Caddy returns the web app's `index.html` with status 200

#### Scenario: Session cookie on the shared origin

- GIVEN the production stack is running
- WHEN a user logs in through `https://<SITE_ADDRESS>/api/auth/login`
- THEN the access-token cookie is `HttpOnly`, `Secure` and `SameSite=Strict`
- AND the refresh-token cookie is `HttpOnly`, `Secure` and `SameSite=Strict` with `Path=/api/auth`, so the browser sends it through the proxy to the auth routes (`/api/auth/...`, including refresh and logout) and to no other API route (TD-5)
- AND the following `/api/auth/me` request on the same origin is authenticated

#### Scenario: Only the edge proxy publishes ports

- GIVEN the edge proxy and the production stack are running
- WHEN the published host ports are listed
- THEN only the edge proxy publishes any (80 and 443), and no service of the production stack does

### Requirement: HTTPS

The edge proxy MUST obtain and renew the HTTPS certificate for each site it serves itself (for production, `SFMANAGER_SITE` in its `edge.env`, which MUST equal `SITE_ADDRESS` in `prod.env`), MUST terminate HTTPS and MUST redirect plain HTTP to HTTPS. Its certificate data MUST persist in a named volume of its own Compose project. The stack's Caddy serves plain HTTP on the shared network only. (Changed by `demo-instance` T1: before, the stack's Caddy did this.)

#### Scenario: Plain HTTP

- GIVEN the edge proxy and the production stack are running
- WHEN a client requests `http://<SITE_ADDRESS>/`
- THEN the edge proxy redirects it to `https://<SITE_ADDRESS>/`

### Requirement: Security headers

The stack's Caddy MUST set these headers, and the edge proxy MUST pass them on unchanged. Every HTTPS response from the stack MUST carry `X-Content-Type-Options: nosniff` and `Referrer-Policy: strict-origin-when-cross-origin`. When `SITE_ADDRESS` is not `localhost`, every HTTPS response MUST also carry `Strict-Transport-Security: max-age=31536000`, without `includeSubDomains` or `preload`; on `localhost` it MUST NOT, so the browser keeps allowing plain HTTP for other localhost ports. Every response outside `/api/*` MUST carry the Content Security Policy `default-src 'self'; img-src 'self' data:; font-src 'self' data:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'`, and the web app MUST work under it without the browser reporting a violation.

#### Scenario: Web app response

- GIVEN the production stack is running on a public domain
- WHEN a client requests `https://<SITE_ADDRESS>/` or any client-side route
- THEN the response carries all four headers: the CSP, HSTS, `nosniff` and the referrer policy

#### Scenario: API response

- GIVEN the production stack is running on a public domain
- WHEN a client requests `https://<SITE_ADDRESS>/api/health`
- THEN the response carries HSTS, `nosniff` and the referrer policy, but no Content Security Policy

#### Scenario: Local stack

- GIVEN the edge proxy and the production stack are running with `SFMANAGER_SITE=localhost` and `SITE_ADDRESS=localhost`
- WHEN a client requests `https://localhost/`
- THEN the response carries `nosniff`, the referrer policy and the CSP, and no `Strict-Transport-Security` header

#### Scenario: No violations

- GIVEN a signed-in user in a browser, with the web app served by the production stack
- WHEN they open each section of the app and submit a form
- THEN the browser reports no Content Security Policy violation

### Requirement: Proxy trust

The production stack MUST set `TRUST_PROXY=2`, because two hops stand in front of the API: the edge proxy, which replaces any client-sent `X-Forwarded-For` with the client's address, and the stack's Caddy, which MUST keep the `X-Forwarded-For` it receives from the edge proxy and append the edge proxy's address. The stack's Caddy MAY trust that header from any private address, since it publishes no port and only Docker networks reach it. For that to hold, the production web MUST share its edge network (`sf-edge`) with the edge proxy only: any other stack behind the edge proxy, the demo included, MUST use an edge network of its own (EN-248). (Changed by `demo-instance` T1: before, Caddy was the only hop and the value was `1`; T2b added the separate edge networks.)

#### Scenario: Spoofed forwarding header

- GIVEN the edge proxy and the production stack are running
- WHEN one client sends failed login attempts, each with a different email and a different `X-Forwarded-For` value
- THEN they count against one client key, and the login limit blocks that client once it is reached

#### Scenario: Another client is not limited

- GIVEN one client has reached the login limit through the edge proxy
- WHEN a client from another address logs in with valid credentials
- THEN the login succeeds, because each client's own address is counted, not the edge proxy's or the stack's Caddy's

#### Scenario: The demo cannot reach the production web

- GIVEN the edge proxy, the production stack and the demo stack are running
- WHEN a container on the demo's edge network (`sf-edge-demo`) requests the production web's alias
- THEN the request fails, while the demo web answers on that network

### Requirement: Demo stack

A public demo MAY run next to production on the same server, behind the same edge proxy, as its own Compose project (`sf-manager-demo`): `docker-compose.prod.yml` with the override `docker-compose.demo.yml` and its own `demo.env`, so its database, uploaded files and settings are separate from production's. The override MUST set that project name itself, so a demo command run without `-p` acts on the demo and never on production's project (`sf-manager-prod`, which it would otherwise inherit). Its `web` MUST join the demo's own edge network (`sf-edge-demo`) under the alias `sf-manager-demo-web` only, never production's network or alias. The override MUST set both itself, not `demo.env`, so no missing setting can put the demo on production's network (it replaces production's alias with Compose's `!override`, which needs Docker Compose 2.24.4 or later); `docker-compose.prod.yml` is unchanged by the demo. The edge proxy MUST serve the demo at `SFMANAGER_DEMO_SITE` (`demo.localhost` when unset) and MUST add `X-Robots-Tag: noindex, nofollow` to its responses, and to no production response. The demo MUST NOT send email: its API gets an SMTP relay nobody listens on, so a password reset request fails quietly. It MUST NOT run the `backup` and `offsite` services. Its `reset` service MUST reset the demo when it starts and every day at `DEMO_RESET_HOUR_UTC` (default 3): drop and recreate the database schema, apply the migrations, empty the uploaded files and run the demo seed (`demo-seed-data`) with `SEED_DEMO_DATA=true`. `deploy/demo-reset.sh once`, run inside the running `reset` container, MUST reset it on demand. Two resets MUST NOT overlap. A failed reset MUST be logged and retried every `DEMO_RESET_RETRY_SECONDS` (default 900) until one succeeds, without stopping the service; a missing or invalid setting (`DEMO_RESET_HOUR_UTC`, `DEMO_RESET_RETRY_SECONDS`, `FILE_STORAGE_DIR`) MUST instead make the script exit at once with an error naming it, before any reset step (Docker's restart policy then restarts the service, which keeps failing the same way until the setting is fixed). A deploy of production (`deploy/deploy.sh`) MUST NOT touch the demo.

#### Scenario: The demo answers on its own site, marked noindex

- GIVEN the edge proxy, the production stack and the demo stack are running
- WHEN a client requests `https://<SFMANAGER_DEMO_SITE>/`
- THEN the demo's web app answers with `X-Robots-Tag: noindex, nofollow`
- AND a request to production's site carries no `X-Robots-Tag`

#### Scenario: A reset restores the seeded demo

- GIVEN the demo stack ran its first reset, and a visitor then changed or deleted demo data
- WHEN the reset runs again
- THEN the demo holds exactly the seeded dataset again, with the same QR codes, and a demo account can log in

#### Scenario: The demo's network does not depend on its settings

- GIVEN a `demo.env` that sets only the secrets, the domain and the image tag
- WHEN `docker compose -f docker-compose.prod.yml -f docker-compose.demo.yml config` renders the demo stack
- THEN its web joins `sf-edge-demo` with the alias `sf-manager-demo-web` and no other
- AND, rendered without `-p`, its project is `sf-manager-demo`, not `sf-manager-prod`

### Requirement: Demo identification

The API MUST answer `GET /demo` without a session. When `DEMO_MODE=true` it SHALL answer `enabled: true`, the shared demo password and one demo account per role a visitor can try (manager, maintenance company manager, maintenance technician, community representative), each with its email and role, and never a system admin. Otherwise it SHALL answer only `enabled: false`. Unset or empty `DEMO_MODE` means off; any other value than `true` or `false` MUST make the API fail at startup. The demo override MUST set `DEMO_MODE=true` on the demo's API; production MUST NOT set it. Every account the endpoint lists MUST be seeded by the demo dataset (`demo-seed-data`) with that role and that password. When the API answers `enabled: true`, the web app MUST show a "Demo" banner above every page, the login page included, which states that the data is fictitious and reset every night and is never printed; its login page MUST list those accounts with their role and the shared password. When the API answers `enabled: false`, or cannot be reached, the web app MUST show neither. The texts MUST be available in English, Spanish and Catalan.

#### Scenario: The demo lists its accounts and each one logs in

- GIVEN the demo stack is running
- WHEN a client requests `https://<SFMANAGER_DEMO_SITE>/api/demo`
- THEN it answers `enabled: true`, the shared password and the demo accounts
- AND each listed account logs in with that password

#### Scenario: Production says the demo is off

- GIVEN the production stack is running without `DEMO_MODE`
- WHEN a client requests `/api/demo`
- THEN it answers `{"enabled":false}` and nothing else

#### Scenario: An unknown DEMO_MODE value stops the API

- GIVEN `DEMO_MODE=yes`
- WHEN the API starts
- THEN it fails at startup with an error naming `DEMO_MODE`

#### Scenario: A visitor sees the banner and the demo accounts

- GIVEN the API answers `enabled: true`
- WHEN a visitor opens the login page
- THEN a "Demo" banner shows above it, and the login page lists each demo account with its role and the shared password
- AND after signing in, the banner still shows above every page, but not on a printed document

#### Scenario: Production shows no demo hints

- GIVEN the API answers `enabled: false`, or cannot be reached
- WHEN a visitor opens the login page or any other page
- THEN no "Demo" banner and no demo account is shown

### Requirement: API documentation off in production

The API MUST NOT serve Swagger UI or the OpenAPI document when `NODE_ENV=production`, unless `API_DOCS_ENABLED=true`. Outside production it SHALL serve them at `/docs` unless `API_DOCS_ENABLED=false`. Any other non-empty `API_DOCS_ENABLED` value MUST make the API fail at startup. The production stack MUST pass `API_DOCS_ENABLED` from `prod.env`, defaulting to `false`.

#### Scenario: Default production stack

- GIVEN the production stack is running and `prod.env` leaves `API_DOCS_ENABLED` unset, empty or `false`
- WHEN a client requests `https://<SITE_ADDRESS>/api/docs`
- THEN the API answers 404

#### Scenario: Operator enables the docs

- GIVEN `prod.env` sets `API_DOCS_ENABLED=true`
- WHEN the operator restarts the stack and requests `https://<SITE_ADDRESS>/api/docs`
- THEN Swagger UI is served

#### Scenario: Invalid value

- GIVEN `API_DOCS_ENABLED=yes`
- WHEN the API starts
- THEN it fails at startup with an error naming `API_DOCS_ENABLED`

### Requirement: Database backups

The production stack MUST dump the database with `pg_dump` when it starts and every 24 hours after that, into the `backups/` directory next to the compose file, which Git and the Docker build context MUST ignore. A dump MUST appear under its final name only once `pg_dump` has completed. After each successful backup (the dump and its files archive), dumps older than `BACKUP_RETENTION_DAYS` days (default 14) MUST be deleted; a value that is not a positive integer written without a leading zero MUST make the backup service fail with an error naming `BACKUP_RETENTION_DAYS`, without writing a dump. A failed dump SHALL be logged and retried on the next cycle. After each dump, the stack MUST also write an archive of the uploaded files, `sfmanager-<same UTC timestamp>.files.tar.gz`, which MUST likewise appear under its final name only once complete and follows the same retention. The operator MUST be able to take a dump and to restore one with one documented command each; restoring MUST replace the whole database with the dump's contents and, when the dump has its files archive, the uploaded files with the archive's contents, keeping the API's user as their owner. A dump without a files archive MUST restore the database only, leave the uploaded files unchanged and say so. A file that is not a dump, or a files archive that cannot be read, MUST stop the restore before anything is changed. A files archive that cannot be extracted, for example on a full disk, MUST fail the restore and leave the uploaded files unchanged, saying so. Unless off-site copies are configured (see "Off-site backup copies"), copying the dumps and archives off the server is the operator's responsibility, and `docs/deployment.md` MUST say so.

#### Scenario: Daily dump

- GIVEN the production stack is running
- WHEN it starts, and again every 24 hours
- THEN a new `sfmanager-<UTC timestamp>.dump` and `sfmanager-<UTC timestamp>.files.tar.gz`, with the same timestamp, appear in `backups/`

#### Scenario: Retention

- GIVEN `BACKUP_RETENTION_DAYS=14` and dumps and files archives in `backups/` older than 14 days
- WHEN the next backup succeeds
- THEN those older dumps and archives are deleted and the newer ones are kept

#### Scenario: Restore

- GIVEN a dump in `backups/` and a database whose data has changed since it was taken
- WHEN the operator stops the API, runs the documented restore command with that dump, and starts the API
- THEN the database holds exactly the data in the dump, and any migrations newer than the dump are applied
- AND the uploaded files are exactly those in the dump's files archive, owned by the API's user

#### Scenario: Restoring a dump without a files archive

- GIVEN a dump in `backups/` with no `.files.tar.gz` of the same timestamp, such as one taken before files were archived
- WHEN the operator runs the documented restore command with that dump
- THEN the database holds exactly the data in the dump, the uploaded files are unchanged, and the output says the files were left as they are

#### Scenario: Unreadable files archive

- GIVEN a dump whose `.files.tar.gz` cannot be read
- WHEN the operator runs the documented restore command with that dump
- THEN the restore fails before changing the database or the uploaded files

#### Scenario: Files archive that cannot be extracted

- GIVEN a dump whose `.files.tar.gz` can be read but not extracted, for example because the disk is full
- WHEN the operator runs the documented restore command with that dump
- THEN the restore fails, the uploaded files are unchanged, and the output says so

#### Scenario: Restoring a file that is not a dump

- GIVEN a files archive, or any other file that is not a dump, in `backups/`
- WHEN the operator runs the documented restore command with it
- THEN the restore fails before changing the database or the uploaded files

#### Scenario: Failed dump

- GIVEN the database is unreachable when a dump runs
- WHEN `pg_dump` fails
- THEN no new file named `sfmanager-*.dump` appears, no older dump is deleted, and the service keeps running

### Requirement: Off-site backup copies

The production stack MUST be able to copy the backups in `backups/` to an S3-compatible bucket on another provider. The copy is configured with `OFFSITE_S3_ENDPOINT`, `OFFSITE_S3_BUCKET`, `OFFSITE_S3_ACCESS_KEY_ID`, `OFFSITE_S3_SECRET_ACCESS_KEY` and `OFFSITE_ENCRYPTION_PASSWORD` in `prod.env`, which `prod.env.example` MUST list. With all of them empty the copy MUST be off: the service MUST say so in its log and keep running. With only some of them set, the service MUST fail with an error naming the missing ones.

When configured, the stack MUST copy every complete dump and files archive that is not yet in the bucket when it starts and every hour after that, and MUST NOT upload temporary files or any other file. The contents MUST be encrypted with `OFFSITE_ENCRYPTION_PASSWORD` before they leave the server. A copy MUST only add files: a backup already in the bucket MUST NOT be uploaded again, even when the local file has changed, a backup deleted from `backups/` MUST stay in the bucket, and the stack MUST NOT delete anything in it; expiring old copies is the bucket's own lifecycle rule, which `docs/deployment.md` MUST explain. A failed copy SHALL be logged and retried on the next cycle. The operator MUST be able to download and decrypt every copy into `backups/` with one documented command, which MUST fail without writing a file when the password is wrong. `docs/deployment.md` MUST say that the copies cannot be restored without the password, so it must be kept somewhere other than the server.

#### Scenario: Off-site copy is off by default

- GIVEN a `prod.env` with every `OFFSITE_*` variable empty
- WHEN the stack starts
- THEN the off-site copy service logs that it is disabled, keeps running, and uploads nothing

#### Scenario: Partial off-site configuration

- GIVEN a `prod.env` with `OFFSITE_S3_BUCKET` set and the other `OFFSITE_*` variables empty
- WHEN the off-site copy service starts
- THEN it fails with an error naming the missing variables

#### Scenario: Backups are copied encrypted

- GIVEN a configured off-site copy, and a dump, its files archive and a temporary `.partial` file in `backups/`
- WHEN the next copy runs
- THEN the dump and the archive are in the bucket, their contents unreadable without the password, and the temporary file is not

#### Scenario: Copies outlive the local backups

- GIVEN a backup already copied to the bucket
- WHEN it is deleted from `backups/`, for example by the retention, and the next copy runs
- THEN it is still in the bucket

#### Scenario: A damaged local backup does not replace its copy

- GIVEN a backup already copied to the bucket
- WHEN the local file changes, for example truncated or encrypted in place, and the next copy runs
- THEN the copy in the bucket is unchanged

#### Scenario: Restoring from the off-site copies

- GIVEN copies in the bucket and an empty `backups/` on a new server
- WHEN the operator runs the documented download command with the same `OFFSITE_*` settings
- THEN `backups/` holds the decrypted dumps and archives, readable by root only, ready for the restore command

#### Scenario: Wrong encryption password

- GIVEN copies in the bucket
- WHEN the operator runs the download command with a different `OFFSITE_ENCRYPTION_PASSWORD`
- THEN it fails and writes no file in `backups/`

### Requirement: Images built and published by CI

CI MUST build the API and web images from `docker-compose.prod.yml` on every pull request and every push to `main`, start the edge proxy and the whole stack behind it on `https://localhost` with throwaway secrets, and fail unless `/api/health` returns `{"status":"ok","db":"ok"}`, the API container reports `healthy`, an API that exits before it serves makes the start command fail naming it with Caddy not started, the web app answers 200 with the headers of "Security headers" for `localhost`, plain HTTP is redirected to HTTPS, a client that reached the login limit does not limit a client from another address ("Proxy trust"), the API can write to `FILE_STORAGE_DIR` and the backup service writes a dump and a files archive, the off-site copy service, left unconfigured, reports that it is disabled and keeps running, the documented admin seed command leaves exactly one user, the seeded admin with role `SYSTEM_ADMIN`, who can log in, and a dump taken before the newest migration restores, together with its uploaded files, owned by the API's user, and the API then applies that migration and serves `/api/health` ok. `deploy/smoke-test.sh` MUST run the same check locally. CI MUST also fail unless ShellCheck passes on every script in `deploy/`, and unless the backup and off-site copy scripts pass their tests, which run them against throwaway containers and cover the scenarios of "Database backups" and "Off-site backup copies"; `deploy/test-postgres-backup.sh` and `deploy/test-offsite-copy.sh` MUST run those tests locally. After CI passes on a push to `main`, separate jobs, the only ones allowed to write packages, MUST push both images to GitHub Container Registry as `ghcr.io/bcnsynergy/sf-manager-api` and `ghcr.io/bcnsynergy/sf-manager-web`, each tagged `sha-<short commit SHA>`, and move their `main` tag to that build only while `main` still points at that commit, so a slower run for an older commit never moves it back. When the job cannot read where `main` points (the lookup fails or returns nothing), it MUST fail without moving the `main` tag. Each published tag MUST be one multi-platform image for `linux/amd64` and `linux/arm64`, each platform built natively on a runner of that architecture, and on that runner, before any tag points at them, the platform's API image MUST load its native modules and run its Prisma CLI, and its web image's Caddy MUST accept its configuration. A tag MUST NOT be created or moved unless both platforms' images were built. Both images MUST name this repository as their source, so the packages are linked to it. Pull requests MUST NOT publish images.

#### Scenario: Broken image fails the PR

- GIVEN a pull request whose change stops an image from building or the stack from starting
- WHEN CI runs
- THEN the `ci` check fails, and its log shows the build error or the containers' state and recent logs

#### Scenario: Broken admin seed fails the PR

- GIVEN a pull request whose change makes the documented admin seed command fail inside the API image, leaves anything but the seeded admin in the user table, or leaves an admin who cannot log in
- WHEN CI runs
- THEN the `ci` check fails, and its log says the admin seed failed, names the users it found, or gives the login status

#### Scenario: Broken deploy script fails the PR

- GIVEN a pull request whose change to `deploy/postgres-backup.sh` or `deploy/offsite-copy.sh` breaks a behavior of "Database backups" or "Off-site backup copies", or adds a ShellCheck finding to a script in `deploy/`
- WHEN CI runs
- THEN the `ci` check fails, and its log names the failing case or the finding

#### Scenario: Green main publishes

- GIVEN a push to `main` whose `ci` job passes
- WHEN the `publish` job runs
- THEN both images are in GitHub Container Registry tagged `sha-<short commit SHA>`, and their `main` tag points at that build unless a newer commit reached `main` first
- AND inspecting either tag lists a `linux/amd64` and a `linux/arm64` image

#### Scenario: Unreadable head of main fails the publish

- GIVEN a push to `main` whose `ci` job passes
- WHEN the `publish` job cannot read where `main` points
- THEN the job fails, and the images' `main` tag stays where it was

#### Scenario: Pull request does not publish

- GIVEN a pull request, Dependabot's included
- WHEN CI runs
- THEN no image is pushed to any registry

### Requirement: Persistent data and secrets

Postgres data MUST persist in a named volume across container restarts and upgrades. Uploaded files (the organization logo) MUST persist in their own named volume, mounted at the API's `FILE_STORAGE_DIR`, which the API image MUST set and own as its non-root user. The API MUST fail at startup in production when `FILE_STORAGE_DIR` is unset or empty. The `backup` service archives that volume with each dump (see "Database backups"). Secrets MUST come from `prod.env`, which Git and the Docker build context MUST ignore; `prod.env.example` MUST list every variable the stack reads from it.

#### Scenario: Upgrade keeps data

- GIVEN a running production stack with data
- WHEN the operator checks out a newer version, sets `IMAGE_TAG` to it, and pulls and starts the stack again as in "First start"
- THEN the data and the uploaded logo are still there and any new migrations are applied

#### Scenario: Secrets not committed

- GIVEN a filled-in `prod.env` at the repository root
- WHEN `git status` runs or an image is built
- THEN `prod.env` is neither listed as untracked nor copied into the build context
