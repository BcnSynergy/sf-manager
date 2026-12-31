# Architecture Decision Records — Index

| ADR                                                                         | Title                                                                          | Status                |
| --------------------------------------------------------------------------- | ------------------------------------------------------------------------------ | --------------------- |
| [ADR-001](ADR-001-deployment-model-single-instance-per-property-manager.md) | Deployment model — one instance per property management company                | Accepted              |
| [ADR-002](ADR-002-backend-nestjs-clean-architecture.md)                     | Backend — NestJS, modular monolith, Clean Architecture                         | Accepted              |
| [ADR-003](ADR-003-postgresql.md)                                            | PostgreSQL as the database engine                                              | Accepted              |
| [ADR-004](ADR-004-multiplatform-frontend-monorepo.md)                       | Multiplatform frontend — React + React Native + Electron monorepo              | Accepted              |
| [ADR-005](ADR-005-authorization-model-scoped-rbac.md)                       | Authorization model — RBAC scoped by resource                                  | Superseded by ADR-011 |
| [ADR-006](ADR-006-walking-skeleton-web-first.md)                            | Delivery strategy — walking skeleton, web first                                | Accepted              |
| [ADR-007](ADR-007-i18n-multilanguage-ui-english-codebase.md)                | Internationalization — multi-language UI (EN/ES/CA), English-only codebase     | Accepted              |
| [ADR-008](ADR-008-element-type-extensibility-typed-catalog.md)              | Inspectable element type extensibility — code-level typed catalog              | Accepted              |
| [ADR-009](ADR-009-primary-key-strategy-uuidv7.md)                           | Primary key strategy — UUIDv7, generated in the application layer              | Accepted              |
| [ADR-010](ADR-010-soft-delete-strategy.md)                                  | Soft delete strategy — split by data kind                                      | Accepted              |
| [ADR-011](ADR-011-expanded-roles-and-auth-architecture.md)                  | Expanded user roles and authentication/authorization architecture              | Accepted              |
| [ADR-012](ADR-012-property-management-company-profile-entity.md)            | Property management company profile — domain entity, not system config         | Accepted              |
| [ADR-013](ADR-013-orm-prisma-strict-boundary.md)                            | ORM strategy — Prisma, with a strictly enforced Clean Architecture boundary    | Accepted              |
| [ADR-014](ADR-014-api-style-rest-openapi.md)                                | API style — REST + OpenAPI                                                     | Accepted              |
| [ADR-015](ADR-015-frontend-and-tooling-defaults.md)                         | Frontend and cross-cutting tooling defaults (Vite, Zod, Jest/Vitest, Node LTS) | Accepted              |
| [ADR-016](ADR-016-strict-tdd-in-sdd-apply-verify.md)                        | Strict TDD Mode for sdd-apply / sdd-verify                                     | Superseded by ODD     |
| [ADR-017](ADR-017-ci-merge-barrier.md)                                      | CI as a merge barrier on main                                                  | Accepted              |
| [ADR-018](ADR-018-email-over-smtp.md)                                       | Outgoing email over SMTP (Lettermint in production)                            | Accepted              |
| [ADR-019](ADR-019-validation-package-shared-kernel.md)                      | `packages/validation` as a shared kernel, with a limit enforced by ESLint      | Accepted              |

See also: [domain model — inspections](../architecture/domain-model-inspections.md)
(entities implementing ADR-011 and ADR-008), and the
[user manual](https://bcnsynergy.github.io/sf-manager/) for end users, in
Spanish, Catalan and English (source in [`manual/`](../../manual), spec
[`user-manual`](../../openspec/specs/user-manual/spec.md)).

## Open decisions (not yet an ADR)

- **Containerization / Docker Compose layout**: built and in use
  (development, production and demo stacks; the spec
  [`deployment`](../../openspec/specs/deployment/spec.md) covers the last
  two), but the choice is not written up as an ADR.
- **i18n libraries/mechanism per platform**: locales are decided (ADR-007).
  The web app uses i18next with react-i18next; the API has no i18n library.
  Neither choice is written up as an ADR, and mobile/desktop are not built yet.
- **Maintenance-company assignment granularity by element type**, whether a
  `ReviewSession` can ever cover more than one element type, and exact
  `ExtinguisherDetails` fields — see open questions in the domain model doc.
- **API versioning** (ADR-014 follow-up): not implemented (no
  `setGlobalPrefix`/`VersioningType`/`/v1` prefix). Deferred deliberately —
  the web app is the only client today; it lives in this monorepo and deploys
  together with the API, as the planned mobile and desktop apps would, so
  there is no external consumer to protect from a breaking change. Revisit if a
  third-party/public API consumer appears, or if a client ever needs to be
  deployed on a different cadence than the server.
