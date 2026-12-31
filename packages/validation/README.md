# @sf-manager/validation

Shared Zod schemas (see
[ADR-015](../../docs/adr/ADR-015-frontend-and-tooling-defaults.md)), the
single source of truth for validation on both the NestJS backend and every
frontend client.

It holds two kinds of things (see
[ADR-019](../../docs/adr/ADR-019-validation-package-shared-kernel.md)):

- **Shared kernel**: business vocabulary and rules. The API's `domain` and
  `application` layers may import these, and only these. ESLint keeps the list
  of names in `apps/api/eslint.config.mjs`.
- **Request schemas** and their types: for the API's `presentation` layer and
  the web.
