# SF-Manager

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="apps/web/public/logo-on-dark.svg">
  <img src="apps/web/public/logo.svg" alt="SF-Manager logo" width="240">
</picture>

SF-Manager helps property managers keep up with the quarterly and annual
fire extinguisher reviews required by Spanish fire safety rules
([RIPCI](docs/compliance/README.md)). It shows where a review is
needed, guides whoever performs it, extinguisher by extinguisher, and keeps a
signed, printable record of each one. Property managers, maintenance
companies, technicians and community representatives work in the same web
app; what each user can see and do depends on their role and scope.

- **Try it:** <https://sfmanager.demo.bcnsynergy.com> ([test accounts](#live-demo))
- **User manual:** <https://bcnsynergy.github.io/sf-manager/> (Spanish,
  Catalan and English)
- **Product slides:** [Spanish](https://claude.ai/artifact/EyM6B9SibzZDjfZcgACcZc),
  [Catalan](https://claude.ai/artifact/PhLMJ5GvvxESDPwu4L2qKQ) and
  [English](https://claude.ai/artifact/YF9b1bCFQzMvcr7cp6iiWn)
- **Run it:** [Quick start](#quick-start)
- **Production:** a private instance (no test accounts)

Contents: [Live demo](#live-demo) ·
[Main features](#main-features) ·
[Tech stack](#tech-stack) ·
[Project structure](#project-structure) ·
[Development with AI](#development-with-ai) ·
[Quick start](#quick-start) ·
[Development](#development) ·
[Deployment and operations](#deployment-and-operations) ·
[License](#license)

## Live demo

<https://sfmanager.demo.bcnsynergy.com> runs the real app with made-up data.
The password of every public account is **`sf-manager-demo-1`**.

| Account                               | Role                        | What to try                                                                       |
| ------------------------------------- | --------------------------- | --------------------------------------------------------------------------------- |
| `gestor@demo.sf-manager.example`      | Property manager            | See what is overdue in every community, the review history and the signed records |
| `empresa1@demo.sf-manager.example`    | Maintenance company manager | Read the reviews recorded on behalf of their company                              |
| `tecnico1b@demo.sf-manager.example`   | Technician                  | Finish and sign a review (steps below)                                            |
| `presidente1@demo.sf-manager.example` | Community representative    | Review their own communities, and see their schedule and history                  |

To finish and sign a review (the steps use the English labels; you can
choose the language on the login page):

1. Log in as `tecnico1b@demo.sf-manager.example`, open **Review sessions**
   and choose **Resume** on the draft.
2. Two of the five extinguishers are already recorded. For each of the other
   three (`DEMJAEXT24`, `DEMJAEXT25` and `DEMJAEXT26`), enter its code,
   answer the questions, choose **Save and continue**, then **Back to
   session**.
3. Choose **Sign and close** and confirm. Then open **Review history**,
   choose **View** on that review, and **View document**.

The demo is public: anyone can change its data, and it starts over every
night (03:00 UTC by default) and after each new version, so someone may have
finished that draft already. It sends no email, so the password reset cannot
be tried there. Its administrator account is private, so visitors cannot use
the administration pages (users, companies, communities, extinguishers,
checklists, labels and the organization profile): [run the
app](#quick-start) to use them. [Demo dataset](docs/development.md#demo-dataset) lists every
public account and summarizes the rest of the data.

## Main features

| Area               | What it does                                                                                                                                                                                                                                                     |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Schedule**       | For every role except company managers, shows each community in the user's scope that has active extinguishers as overdue, never reviewed, upcoming or up to date, from the quarterly and annual deadlines. The home page counts the ones that need attention.   |
| **Reviews**        | Guides a review from the active checklist: type each extinguisher's code or scan its QR label, answer the questions and attach photos. Only technicians can perform annual reviews. An extinguisher that was not reviewed needs a reason. Drafts can be resumed. |
| **Signed records** | Signing needs the reviewer's registered signature and closes the review for good. The browser prints the document with the organization's details, its logo and the signature.                                                                                   |
| **History**        | Lists the past reviews each role may see, with their community, and shows the history of each extinguisher.                                                                                                                                                      |
| **Administration** | Lets administrators manage communities, maintenance companies, users, extinguishers, versioned checklists and the organization profile, and print each extinguisher's QR label.                                                                                  |
| **Access**         | Five roles with scoped permissions, password reset by email and sessions that the server ends on logout or after a password reset.                                                                                                                               |
| **Languages**      | English, Spanish and Catalan.                                                                                                                                                                                                                                    |

Not built yet: tracking of the five-year pressure test, email reminders,
label sheets for a whole community, offline use, and mobile and desktop
apps. Each review covers one equipment type: extinguishers, hose reels
(BIE), control panels, manual call points, sirens or detectors. The
[functional requirements](docs/requirements/functional-requirements.md) list
the status of each one, and [`openspec/specs/`](openspec/specs) describes the
current behavior in detail.

## Tech stack

| Part           | Technologies                                                                                                                                   |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| **API**        | Node.js 24, TypeScript, NestJS 12, REST with OpenAPI (Swagger, in development), Zod                                                            |
| **Data**       | PostgreSQL 18, Prisma 7                                                                                                                        |
| **Web**        | React 19, Vite 8, React Router, i18next                                                                                                        |
| **Security**   | JWT access tokens and rotating refresh tokens in httpOnly cookies, Argon2id, Postgres-backed rate limits                                       |
| **Tests**      | Jest and Supertest (API), Vitest and Testing Library (web)                                                                                     |
| **Monorepo**   | npm workspaces, Turborepo, ESLint, Prettier                                                                                                    |
| **Operations** | Docker Compose, Caddy, GitHub Actions, GitHub Container Registry, an arm64 cloud server, S3-compatible object storage for the off-site backups |

## Project structure

```text
apps/
  api/             NestJS API: one module per domain, plus shared code, the
                   Prisma schema, the migrations and the seeds
  web/             React web app: pages, API clients, shared components, and
                   supporting code grouped by feature
packages/
  validation/      Zod schemas and types the API and the web app share
  api-contracts/   Error codes the API sends and the web app reads
deploy/            Deployment, backup and monitoring scripts, and the edge proxy
manual/            User manual website (Starlight, with its own dependencies)
docs/              ADRs, domain model, requirements, regulations, the development
                   and deployment guides, and the technical debt and
                   enhancements registers
openspec/          Living specifications, and the archive of past changes
odd/tasks/         Feature documents: specs, tasks and decision log
.github/           CI, deployment and production check workflows
```

The API is a modular monolith that follows Clean Architecture
([ADR-002](docs/adr/ADR-002-backend-nestjs-clean-architecture.md)). Most
modules have these four layers:

| Layer            | Contents                                                     |
| ---------------- | ------------------------------------------------------------ |
| `domain`         | Business rules, with no dependency on NestJS or Prisma       |
| `application`    | Use cases, and the ports (interfaces) they need              |
| `infrastructure` | Adapters that implement those ports, such as Prisma and SMTP |
| `presentation`   | HTTP controllers, guards and DTOs                            |

To understand the design, start with the
[architecture decisions](docs/adr/INDEX.md) and the
[domain model](docs/architecture/domain-model-inspections.md). Mobile and
desktop apps are planned
([ADR-004](docs/adr/ADR-004-multiplatform-frontend-monorepo.md)), but the web
app comes first
([ADR-006](docs/adr/ADR-006-walking-skeleton-web-first.md)).

## Development with AI

The author builds SF-Manager with Claude Code: the author decides what to
build, and the agent must ask for approval before each push and merge.
Deployments through GitHub Actions also wait for the author's approval. AI
helps to build the app, but the app itself has no AI features.

[`CLAUDE.md`](CLAUDE.md) holds the project's rules for the agent, which also
follows the author's general ODD rules, kept outside this repository.
Together with the CI checks, they work like this:

- **Specs describe the behavior.** A change in behavior updates
  [`openspec/specs/`](openspec/specs) in the same pull request. The project
  used Spec-Driven Development until October 2026
  ([archive](openspec/changes/archive)). It now uses Organic Driven
  Development (ODD), which tracks larger changes in [`odd/tasks/`](odd/tasks).
- **Small slices.** The rule is that each slice works end to end and a new
  domain feature includes its web pages. Two early slices shipped without
  them, and their pages were added later.
- **Tests first.** The ODD workflow
  ([ADR-016](docs/adr/ADR-016-strict-tdd-in-sdd-apply-verify.md)) asks for a
  failing test first: when a test can show the new behavior, it must fail
  before the change and pass after it. Reviewers may also break the code on
  purpose to check that the tests notice.
- **Independent review.** The rule is that a
  [second agent](.claude/agents/fresh-reviewer.md) that has not seen the
  conversation reviews each of the author's pull requests before the push
  and again before the merge. The author has skipped this review for a few
  very small changes. Dependabot pushes its own branches, so its updates are
  reviewed before the merge; those that change just an image digest get a
  lighter check.

  In [#502](https://github.com/BcnSynergy/sf-manager/pull/502), the second agent
  found, before the push, that the change would no longer always revoke the
  sessions of deleted users, even though every test passed.

- **Findings are registered.** The rule is that findings not fixed in the
  same pull request go to the [technical debt](docs/technical-debt.md) or
  [enhancements](docs/enhancements.md) register.
- **CI checks every pull request.** It runs the build, lint, format, API type
  checks, all the test suites, the deployment script tests and the Docker
  image checks ([Continuous integration](docs/development.md#continuous-integration)).

## Quick start

You need Git, Node.js 24 (24.15 or later), npm and Docker with Compose.

1. Clone the repository and install its dependencies:

   ```sh
   git clone https://github.com/BcnSynergy/sf-manager.git
   cd sf-manager
   npm install
   ```

2. Create `apps/api/.env` as in step 2 of [Setup](docs/development.md#setup), and add
   `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD` for your administrator
   account.
3. Start Postgres and Mailpit, prepare the database and run the app:

   ```sh
   docker compose up -d
   npm run build -w packages/validation
   npm run prisma:generate -w apps/api
   npm exec -w apps/api -- prisma migrate dev
   npm exec -w apps/api -- prisma db seed
   npm run dev
   ```

4. Open <http://localhost:5173> and log in with your administrator account,
   or with one of the development accounts in step 4 of [Setup](docs/development.md#setup).

[Setup](docs/development.md#setup) gives more detail on these steps and on the API's main
environment variables.

## Development

[Development](docs/development.md) covers the detailed setup and the API's
main environment variables, the test, lint and manual commands, the
development and demo data, the database reset, continuous integration and
dependency updates.

## Deployment and operations

[Deployment and operations](docs/deployment.md) covers running the system on
your own server with Docker: the production stack and its upgrades, the public
demo, deploys from CI, monitoring, backups and off-site copies, uploaded files
and email.

## License

SF-Manager is dual-licensed under the
[GNU Affero General Public License v3.0 only](LICENSE) or a commercial
license. See [LICENSING.md](LICENSING.md) for details.
