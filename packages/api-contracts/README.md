# @sf-manager/api-contracts

TypeScript types of the HTTP contract between the API and its clients (see
[ADR-014](../../docs/adr/ADR-014-api-style-rest-openapi.md)). Today it holds the
error codes: the values of the `code` field in an error body, one file per API
module in `src/error-codes/`. Request and response types are still declared by
hand on each side.

## Rules

- Only the wire format belongs here. Entities, business rules and validation
  do not.
- It imports nothing outside this package.
- Import it by its name only: `exports` hides the files inside, so the ESLint
  rule below cannot be skipped with a longer package path. A relative path
  into this folder would skip it, so never use one.
- In the API, only `presentation` may import it (enforced by ESLint). `domain`
  and `application` throw their own errors, and the controllers translate them.
- Types only, in `.d.ts` files, imported with `import type`. Nothing reaches
  the running apps, so both apps list it as a dev dependency and it has no
  compiled output. `npm run build` only checks the types: the apps skip that
  check for `.d.ts` files (`skipLibCheck`).

## Adding an error code

Add it to its module's file. The API does not compile if it sends a
code that is not here. `packages/validation` tags three user errors with plain
strings (ADR-019); `user-coded-zod-validation.pipe.ts` checks them. If
the module has an `error-messages.ts` in the web, the web does not compile
until the code has a message there, except for `MalformedIdErrorCode` values,
which use the generic 400 message. The logo, signature, photo and password
reset codes are handled in their own screens, so check those by hand.
