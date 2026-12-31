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

A schema that tags an issue with a new `userErrorCode` also needs the code in
`TAGGED_USER_CODES` (`user-coded-zod-validation.pipe.ts` in `apps/api`). If not,
the client gets the generic 400, without the code.
