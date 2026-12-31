# ADR-019: `packages/validation` as a shared kernel

## Status

Accepted (2026-12-31).

## Context

`packages/validation` ([ADR-015](ADR-015-frontend-and-tooling-defaults.md))
holds the Zod schemas that the API and the web share. Over time it came to hold
two kinds of things:

- business vocabulary and rules, such as `ElementType`, `ReviewFrequency`,
  `isMaintenanceRole`, the password strength rule and the element code format;
- request schemas and their types, such as `createUserSchema`.

The API's `domain` and `application` layers import the first kind. That was a
deliberate trade-off, explained only in code comments: the web forms and the API
must apply the same rule, and a second copy would drift. But Clean Architecture
([ADR-002](ADR-002-backend-nestjs-clean-architecture.md)) wants the inner
layers free of the input format, no ADR allowed the import, and nothing stopped
a request schema from following the same path (TD-72).

## Decision

- The business vocabulary and rules of `packages/validation` are a **shared
  kernel**: `domain` and `application` may import them.
- The request schemas and their types are an edge concern: `domain` and
  `application` never import them. `presentation` and the web may.
- ESLint enforces it with a closed list of names in
  `apps/api/eslint.config.mjs`. A name joins the list only if it is a business
  concept or rule that the web needs too, or that a schema in this package
  must match, such as the element code format. Otherwise it belongs in the
  module's own `domain`.
- The kernel knows nothing about HTTP. `packages/validation` does not import
  `packages/api-contracts`. Where a schema has to name an error cause, it uses a
  plain string, and `presentation` checks it against the contract.

## Consequences

- The web and the API can take each shared rule from one source.
- The lint rule covers normal imports by package name. It does not see a
  relative path into the package, `import('…')` or `require`, so reviews must
  reject those.
- The domain depends on a package that uses Zod, and `PlainPassword` runs a Zod
  schema. This is accepted: Zod is a pure library, with no framework or I/O.
- Changing the kernel changes the domain, so review it as a domain change.
- Other layers, such as `infrastructure` and the seeds, are not restricted: they
  sit at the edge.

## Alternatives Considered

- **A separate kernel package without Zod**: cleaner, but it adds a compiled
  package, image changes and many moved imports, with no current problem to
  solve ([ADR-006](ADR-006-walking-skeleton-web-first.md)). The list of names is
  the starting point if it is ever needed.
- **Move everything into `domain`**: the web would have to copy the rules by
  hand, the problem TD-71 removed for the error codes.
