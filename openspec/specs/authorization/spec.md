# Authorization

## Purpose

Role-based access control over authenticated requests. Introduces the
full 5-role `Role` enum (ADR-011). `SYSTEM_ADMIN` is operational across
every administrative surface. `MAINTENANCE_TECHNICIAN` and
`COMMUNITY_REPRESENTATIVE` are additionally operational, but **only** on
the review-session surface and the review schedule read
(`reviewSchedule:read`), subject to a second, composable dimension —
a **resource-scope** rule requiring an active community assignment in
addition to the role/permission check. The review **history** reads
(FR-008) are part of that same surface and are governed by the same
permission family, but the scope dimension now differs by role: a
representative's scope is their actively assigned communities plus
the sessions they performed themselves, with or without an assignment; a
`MAINTENANCE_COMPANY_MANAGER`'s scope is their own maintenance company,
matched against the performing company frozen onto each session — the
first role whose resource scope is not a set of communities.
`MAINTENANCE_COMPANY_MANAGER` is operational on the review history reads
only, holding `reviewSession:read` alone: it holds no `reviewSchedule:read`
and does not reach the review schedule surface (the schedule endpoint
refuses it with `403`). `SYSTEM_ADMIN` is additionally
operational on the review history reads, holding `reviewSession:read` as
well — the role's first `reviewSession:*` member ever. Its scope
dimension is unlike every other role's: it is not a set of communities,
not a maintenance company, and not a performer relation, but the whole
installation, with no scope predicate at all. No role is fully inert any
longer: `MANAGER` holds `reviewSession:read` and `reviewSchedule:read` — the
**fifth** role operational on the review-history read surface, and the first whose
scope is decided not by its role alone, nor by an assignment or a
company, but by a per-user **capability** (`VIEW_ALL_REVIEWS` in
`User.managerCapabilities`, ADR-011 Decision 2) that a `SYSTEM_ADMIN`
grants and that is resolved fresh from the database on every request.
Granted, the scope is the whole installation, identical to
`SYSTEM_ADMIN`'s; ungranted, it reaches nothing. Composes with, and runs
after, the existing `authentication` guard. The review-history read
surface now has a **second** endpoint — the element-keyed history read
(`review-history-per-element`) — and the authorization story is
unchanged in every dimension that matters: the same permission
(`reviewSession:read`), the same guard order, the same five scopes, the
same `PermissionChecker.can` signature, and no `ROLE_PERMISSIONS` change
by that read's introduction (the later review schedule read adds
`reviewSchedule:read`, per the paragraph above). The only new authorization statement is _where_ the gate
sits: this is a review-history read that happens to be keyed by an
element, so it is gated on `reviewSession:read` and **never** on
`inspectableElement:read` — a permission `SYSTEM_ADMIN` holds alone, and
which would silently collapse a five-scope feature to one role.

## Requirements

### Requirement: Role Enum Declaration

The system MUST define a `Role` enum with exactly 5 values:
`SYSTEM_ADMIN`, `MANAGER`, `MAINTENANCE_COMPANY_MANAGER`,
`MAINTENANCE_TECHNICIAN`, `COMMUNITY_REPRESENTATIVE`. Every `User`
MUST have exactly one `role`.

#### Scenario: All 5 roles are assignable at creation

- GIVEN an admin creates a user
- WHEN they submit any of the 5 declared roles
- THEN the user MUST be created with that role, regardless of whether the role is operational

### Requirement: Permission Check on Protected Endpoints

The system MUST check the caller's role before allowing access to any
`/users` endpoint. Only `SYSTEM_ADMIN` MUST be permitted; the other 4
roles MUST be rejected even though they are valid enum values.

#### Scenario: SYSTEM_ADMIN is permitted

- GIVEN an authenticated caller with role `SYSTEM_ADMIN`
- WHEN they call a `/users` endpoint
- THEN the request MUST proceed to the endpoint's own logic (not blocked by the permission check)

#### Scenario: Non-admin role is rejected

- GIVEN an authenticated caller whose role is any of `MANAGER`, `MAINTENANCE_COMPANY_MANAGER`, `MAINTENANCE_TECHNICIAN`, or `COMMUNITY_REPRESENTATIVE`
- WHEN they call a `/users` endpoint
- THEN the response MUST be 403

#### Scenario: Unauthenticated caller is rejected before role check

- GIVEN no valid session (no cookie, expired, or tampered token)
- WHEN the caller calls a `/users` endpoint
- THEN the response MUST be 401, and the permission check MUST NOT execute (authentication is evaluated first)

### Requirement: Permission Check Order

The system MUST evaluate authentication before authorization: a
request without a valid session MUST receive 401 even if the
requested action would otherwise require role rejection (403).

#### Scenario: Missing session takes precedence over role

- GIVEN a request to a `/users` endpoint with no valid access-token cookie
- WHEN the request is processed
- THEN the response MUST be 401, not 403

### Requirement: Permission Check on Community and Assignment Endpoints

The system MUST check the caller's role before allowing access to any
`/communities` endpoint and any of its representative/technician
assignment sub-resource endpoints. Only `SYSTEM_ADMIN` MUST be
permitted; the other 4 roles MUST be rejected even though they are
valid enum values. Authentication MUST be evaluated before this
check: a request without a valid session MUST receive 401 even if the
requested action would otherwise require role rejection (403). The
`community:*` permissions are granted only on the `SYSTEM_ADMIN` row of
`ROLE_PERMISSIONS`; no other role MUST hold any of them — holding an
active community assignment grants no `community:*` permission, and
confers resource scope only on the review-session surface and on the
review-schedule read (see _Resource Scope — an Active Assignment Is Required
Beyond the Permission_ and _Permission and Scope Check on the Review Schedule
Endpoint_), never a permission.
(Previously: "confers access only within the review-session surface". The
review-schedule read also resolves a representative's or technician's scope
from their active assignments, so the sentence now names it.)

#### Scenario: SYSTEM_ADMIN is permitted

- GIVEN an authenticated caller with role `SYSTEM_ADMIN`
- WHEN they call a `/communities` endpoint or an assignment sub-resource endpoint
- THEN the request MUST proceed to the endpoint's own logic

#### Scenario: Non-admin role is rejected

- GIVEN an authenticated caller whose role is any of `MANAGER`, `MAINTENANCE_COMPANY_MANAGER`, `MAINTENANCE_TECHNICIAN`, or `COMMUNITY_REPRESENTATIVE`
- WHEN they call a `/communities` endpoint or an assignment sub-resource endpoint
- THEN the response MUST be 403, regardless of any active community assignment the caller may hold

#### Scenario: Unauthenticated caller is rejected before role check

- GIVEN no valid session (no cookie, expired, or tampered token)
- WHEN the caller calls a `/communities` endpoint or an assignment sub-resource endpoint
- THEN the response MUST be 401, and the permission check MUST NOT execute

#### Scenario: No role but SYSTEM_ADMIN holds a community permission

- GIVEN `ROLE_PERMISSIONS` is inspected after this change
- WHEN every non-`SYSTEM_ADMIN` entry is read
- THEN none MUST contain any `community:*` permission

### Requirement: Permission Check on Maintenance Company Endpoints

The system MUST check the caller's role before allowing access to any
`/maintenance-companies` endpoint. Only `SYSTEM_ADMIN` MUST be
permitted; the other 4 roles MUST be rejected even though
`MAINTENANCE_COMPANY_MANAGER`/`MAINTENANCE_TECHNICIAN` users may hold
a `maintenanceCompanyId` referencing the very resource being
accessed. Authentication MUST be evaluated before this check: a
request without a valid session MUST receive 401 even if the
requested action would otherwise require role rejection (403). The
`Permission` union gains `maintenanceCompany:create`,
`maintenanceCompany:read`, `maintenanceCompany:update`, and
`maintenanceCompany:delete`, granted only on the `SYSTEM_ADMIN` row of
`ROLE_PERMISSIONS`.

#### Scenario: SYSTEM_ADMIN is permitted

- GIVEN an authenticated caller with role `SYSTEM_ADMIN`
- WHEN they call a `/maintenance-companies` endpoint
- THEN the request MUST proceed to the endpoint's own logic

#### Scenario: Non-admin role is rejected, including a maintenance-role holder

- GIVEN an authenticated caller whose role is any of `MANAGER`, `MAINTENANCE_COMPANY_MANAGER`, `MAINTENANCE_TECHNICIAN`, or `COMMUNITY_REPRESENTATIVE`
- WHEN they call a `/maintenance-companies` endpoint
- THEN the response MUST be 403, regardless of whether that caller's own `maintenanceCompanyId` matches the resource being accessed

#### Scenario: Unauthenticated caller is rejected before role check

- GIVEN no valid session (no cookie, expired, or tampered token)
- WHEN the caller calls a `/maintenance-companies` endpoint
- THEN the response MUST be 401, and the permission check MUST NOT execute

### Requirement: The Company Association Itself Confers No Permission

Holding a `maintenanceCompanyId` MUST NOT, by itself, grant any user any
API permission. Permissions MUST derive solely from the caller's `role`:
a `MAINTENANCE_COMPANY_MANAGER` holds `reviewSession:read` because of its
role, identically whether or not it has a company association, and a
`MAINTENANCE_TECHNICIAN`'s permissions MUST be identical with and without
one. A technician's `maintenanceCompanyId` MUST have no effect on any
authorization decision at all.

For a `MAINTENANCE_COMPANY_MANAGER` the company association determines
**which** sessions the role's read permission reaches — never **whether**
the role holds a permission, and never any access outside the review
history surface.
(Previously: this requirement was named _Maintenance-Role Permissions
Stay Inert_ and asserted that `MAINTENANCE_COMPANY_MANAGER` still maps to
`[]` and that a company association has no effect on any authorization
decision for either maintenance role.)

#### Scenario: The manager's permission set does not depend on its company

- GIVEN two `MAINTENANCE_COMPANY_MANAGER` users, one with a `maintenanceCompanyId` and one without
- WHEN their `ROLE_PERMISSIONS` entries are compared
- THEN they MUST be identical — each exactly `['reviewSession:read']`; only the sessions they can see differ

#### Scenario: A technician's permissions do not depend on their company

- GIVEN two `MAINTENANCE_TECHNICIAN` users, one with a `maintenanceCompanyId` and one without
- WHEN their `ROLE_PERMISSIONS` entries are compared
- THEN they MUST be identical

#### Scenario: A maintenance-role user cannot access company or user endpoints via their association

- GIVEN an authenticated caller with role `MAINTENANCE_COMPANY_MANAGER` or `MAINTENANCE_TECHNICIAN` and a set `maintenanceCompanyId`
- WHEN they call `/maintenance-companies` or `/users`
- THEN the response MUST be 403 for all of them, the same as before this slice

#### Scenario: The company association grants no review-session write scope

- GIVEN a `MAINTENANCE_TECHNICIAN` whose maintenance company serves community C, but who holds no active technician assignment to C
- WHEN they call a review-session write endpoint for C
- THEN the request MUST be refused

### Requirement: Permission Check on Inspectable Element Endpoints

The system MUST check the caller's role before allowing access to any
`/communities/:communityId/inspectable-elements` endpoint. Only
`SYSTEM_ADMIN` MUST be permitted; the other 4 roles MUST be rejected.
Authentication MUST be evaluated before this check: a request without
a valid session MUST receive 401 even if the requested action would
otherwise require role rejection (403). The `Permission` union declares
`inspectableElement:create`, `inspectableElement:read`,
`inspectableElement:update`, and `inspectableElement:delete`, granted
only on the `SYSTEM_ADMIN` row of `ROLE_PERMISSIONS`. Decommissioning and
reactivating an element MUST reuse `inspectableElement:update` — no new
permission MUST be introduced for it. Resolving an element by `code`
during a review session is **not** governed by this family: it is part of
the review-session surface and requires a `reviewSession:*` permission
plus community scope.

#### Scenario: SYSTEM_ADMIN is permitted

- GIVEN an authenticated caller with role `SYSTEM_ADMIN`
- WHEN they call an inspectable-elements endpoint
- THEN the request MUST proceed to the endpoint's own logic

#### Scenario: Non-admin role is rejected

- GIVEN an authenticated caller whose role is any of `MANAGER`, `MAINTENANCE_COMPANY_MANAGER`, `MAINTENANCE_TECHNICIAN`, or `COMMUNITY_REPRESENTATIVE`
- WHEN they call an inspectable-elements endpoint
- THEN the response MUST be 403

#### Scenario: Unauthenticated caller is rejected before role check

- GIVEN no valid session (no cookie, expired, or tampered token)
- WHEN the caller calls an inspectable-elements endpoint
- THEN the response MUST be 401, and the permission check MUST NOT execute

#### Scenario: No non-admin role holds an inspectableElement permission

- GIVEN `ROLE_PERMISSIONS` is inspected after this change
- WHEN the entries for `MANAGER`, `MAINTENANCE_COMPANY_MANAGER`, `MAINTENANCE_TECHNICIAN`, and `COMMUNITY_REPRESENTATIVE` are read
- THEN none MUST contain any `inspectableElement:*` permission

#### Scenario: Decommission reuses the update permission

- GIVEN the decommission and reactivate endpoints' permission requirements
- WHEN they are inspected
- THEN each MUST require `inspectableElement:update`, and no new element permission MUST have been declared

### Requirement: Permission Check on Checklist Question Endpoints

The system MUST check the caller's role before allowing access to any
`/checklist-questions` endpoint. Only `SYSTEM_ADMIN` MUST be permitted;
the other 4 roles MUST be rejected. Authentication MUST be evaluated
before this check: a request without a valid session MUST receive 401
even if the requested action would otherwise require role rejection
(403). The `Permission` union gains `checklistQuestion:create`,
`checklistQuestion:read`, `checklistQuestion:update`, and
`checklistQuestion:delete`, granted only on the `SYSTEM_ADMIN` row of
`ROLE_PERMISSIONS`.

#### Scenario: SYSTEM_ADMIN is permitted

- GIVEN an authenticated caller with role `SYSTEM_ADMIN`
- WHEN they call a checklist-questions endpoint
- THEN the request MUST proceed to the endpoint's own logic

#### Scenario: Non-admin role is rejected

- GIVEN an authenticated caller whose role is any of `MANAGER`, `MAINTENANCE_COMPANY_MANAGER`, `MAINTENANCE_TECHNICIAN`, or `COMMUNITY_REPRESENTATIVE`
- WHEN they call a checklist-questions endpoint
- THEN the response MUST be 403

#### Scenario: Unauthenticated caller is rejected before role check

- GIVEN no valid session (no cookie, expired, or tampered token)
- WHEN the caller calls a checklist-questions endpoint
- THEN the response MUST be 401, and the permission check MUST NOT execute

### Requirement: Permission Check on Review Template Endpoints

The system MUST check the caller's role before allowing access to any
`/review-templates` endpoint, including the question-selection and
activation actions. Only `SYSTEM_ADMIN` MUST be permitted; the other 4
roles MUST be rejected, and unauthenticated callers MUST receive 401
before the role check runs. The `Permission` union gains
`reviewTemplate:create`, `reviewTemplate:read`, `reviewTemplate:update`,
`reviewTemplate:delete`, and `reviewTemplate:activate`, granted only on
the `SYSTEM_ADMIN` row of `ROLE_PERMISSIONS`. `reviewTemplate:activate`
MUST be a distinct permission from `reviewTemplate:update`, mirroring
`community:assign`, because activation is an irreversible state
transition with a side effect on a sibling version — not an ordinary
edit.

#### Scenario: SYSTEM_ADMIN is permitted

- GIVEN an authenticated caller with role `SYSTEM_ADMIN`
- WHEN they call a review-templates endpoint, including the activate action
- THEN the request MUST proceed to the endpoint's own logic

#### Scenario: Non-admin role is rejected

- GIVEN an authenticated caller whose role is any of `MANAGER`, `MAINTENANCE_COMPANY_MANAGER`, `MAINTENANCE_TECHNICIAN`, or `COMMUNITY_REPRESENTATIVE`
- WHEN they call a review-templates endpoint
- THEN the response MUST be 403

#### Scenario: Unauthenticated caller is rejected before role check

- GIVEN no valid session (no cookie, expired, or tampered token)
- WHEN the caller calls a review-templates endpoint
- THEN the response MUST be 401, and the permission check MUST NOT execute

#### Scenario: Activate requires its own permission

- GIVEN the activate endpoint's permission requirement is inspected
- WHEN it is compared to the update endpoint's
- THEN activate MUST require `reviewTemplate:activate`, not `reviewTemplate:update`

### Requirement: No Standalone Retire Permission

The system MUST NOT introduce any permission that authorizes retiring a
review template. Retirement MUST occur only as a side effect of
`reviewTemplate:activate`.

#### Scenario: No retire permission exists

- GIVEN the `Permission` union is inspected after this change
- WHEN it is searched for a retire permission
- THEN none MUST exist

### Requirement: Permission Check on Organization Profile Endpoints

The system MUST check the caller's role before allowing access to the
`/organization-profile` endpoints. Only `SYSTEM_ADMIN` MUST be
permitted; the other 4 roles MUST be rejected with 403. Authentication
MUST be evaluated before this check: a request without a valid session
MUST receive 401 even if the requested action would otherwise require
role rejection (403).

The `Permission` union gains exactly `organizationProfile:read` and
`organizationProfile:update` — **two** members, not four. No
`organizationProfile:create` and no `organizationProfile:delete` MUST be
declared, because no create and no delete endpoint exists to guard
(`organization-profile-management`, _The Profile Has No Create and No
Delete Surface_); declaring them would be a permission with no call
site. Both MUST be granted only on the `SYSTEM_ADMIN` row of
`ROLE_PERMISSIONS`. The read endpoint MUST require
`organizationProfile:read` and the update endpoint MUST require
`organizationProfile:update`; likewise the logo read
(`GET /organization-profile/logo`) MUST require `organizationProfile:read`
and the logo upload (`PUT /organization-profile/logo`) and the logo
removal (`DELETE /organization-profile/logo`) MUST require
`organizationProfile:update`. None MUST be reachable on authentication
alone, an upload MUST be rejected before its file is read or stored, and
a rejected removal MUST change nothing. The logo removal clears a field
of the profile and keeps the logo file; it does not delete the profile, so
it needs no `organizationProfile:delete`.

`ROLE_PERMISSIONS` MUST remain an exhaustive `Record<Role, Permission[]>`,
and `PermissionChecker.can(role, permission)`'s signature MUST be
unchanged — no user, capability or resource argument, and no database
read.

#### Scenario: SYSTEM_ADMIN is permitted

- GIVEN an authenticated caller with role `SYSTEM_ADMIN`
- WHEN they call an `/organization-profile` endpoint
- THEN the request MUST proceed to the endpoint's own logic

#### Scenario: Every non-admin role is rejected on every endpoint

- GIVEN an authenticated caller whose role is any of `MANAGER`, `MAINTENANCE_COMPANY_MANAGER`, `MAINTENANCE_TECHNICIAN` or `COMMUNITY_REPRESENTATIVE`
- WHEN they call the profile read, the profile update, the logo read, the logo upload and the logo removal
- THEN every response MUST be 403, for each of the four roles, with no profile data or logo disclosed, no write performed, no file stored and no logo removed

#### Scenario: Unauthenticated caller is rejected before role check

- GIVEN no valid session (no cookie, expired, or tampered token)
- WHEN the caller calls any `/organization-profile` endpoint
- THEN the response MUST be 401, and the permission check MUST NOT execute

#### Scenario: Each endpoint declares its own permission

- GIVEN the five organization-profile routes' permission metadata
- WHEN it is inspected
- THEN the profile read and the logo read MUST require `organizationProfile:read`, the update, the logo upload and the logo removal MUST require `organizationProfile:update`, and none MUST be reachable on authentication alone

#### Scenario: Exactly two members are declared and only the admin holds them

- GIVEN the `Permission` union and `ROLE_PERMISSIONS` after this change
- WHEN the `organizationProfile:*` family is enumerated
- THEN it MUST contain exactly `organizationProfile:read` and `organizationProfile:update`, with no create or delete member, and only the `SYSTEM_ADMIN` row MUST hold either

### Requirement: The Organization Profile Grants Nothing Beyond Itself

The new family MUST widen nothing. The four non-admin rows of
`ROLE_PERMISSIONS` MUST be **unchanged by this family** — it adds no
member to any of them. `MAINTENANCE_COMPANY_MANAGER` MUST remain exactly
`['reviewSession:read']`, and `MANAGER` MUST hold exactly
`['reviewSession:read', 'reviewSchedule:read']`, the second member being
granted by the review-schedule read and not by this family.
Holding `organizationProfile:*` MUST confer nothing on any other
surface, and no other permission family MUST be widened to reach the
profile, with exactly **one** exception: the review-document read
(`review-document`, gated by the existing `reviewSession:read`
permission) MAY return the organization profile's six letterhead
fields — `name`, `legalName`, `taxId`, `address`, `phone`, `email` —
plus `hasLogo`, and the document logo read
(`GET /review-history/:sessionId/document/logo`, gated by the same
`reviewSession:read` permission and the same scope check) MAY return the
logo frozen on the session, to a caller holding no `organizationProfile:*`
permission. That exception MUST NOT extend to `id` or `logoAssetId`, MUST NOT add any
`organizationProfile:*` member to any row of `ROLE_PERMISSIONS`, MUST
NOT create a new `Permission` member, `ROLE_PERMISSIONS` grant or
capability, and MUST NOT be reachable other than through the scoped
review-document read and its logo read.
(Previously: exactly the six letterhead fields, through the document read
alone.)

No `ManagerCapability` member MUST be declared for this slice: in
particular `MANAGE_ORGANIZATION_PROFILE`, which ADR-011 Decision 2
names and _The Deferred Review Visibility Scopes Grant Nothing_ holds
undeclared, MUST still appear nowhere in `apps/**` or `packages/**`, and
the `ManagerCapability` enum MUST still declare exactly one member,
`VIEW_ALL_REVIEWS`. FR-013's `MANAGER` half stays deferred to its own
slice on purpose.

No audit trail of profile edits MUST ship: no table, no event, no
write — consistent with ADR-011 Decision 5, under which role changes are
equally unaudited today.
(Previously: the four non-admin rows were unchanged "by this change", with
`MANAGER` and `MAINTENANCE_COMPANY_MANAGER` both still exactly
`['reviewSession:read']`. The review-schedule change grants `MANAGER`
`reviewSchedule:read`, so the claim is scoped to this family and the
`MANAGER` row is restated. Three scenarios below that compared rows or the
permission table "before and after this change" are rewritten to name the
slice they describe or to state the property directly.)

#### Scenario: The four non-admin rows are unchanged

- GIVEN `ROLE_PERMISSIONS` before and after the organization-profile family was introduced
- WHEN the `MANAGER`, `MAINTENANCE_COMPANY_MANAGER`, `MAINTENANCE_TECHNICIAN` and `COMMUNITY_REPRESENTATIVE` entries are compared
- THEN that introduction MUST have added no `organizationProfile:*` member to any of the four; `MAINTENANCE_COMPANY_MANAGER` MUST still be exactly `['reviewSession:read']`, and `MANAGER` MUST be exactly `['reviewSession:read', 'reviewSchedule:read']`, the second member having been granted later by the review-schedule read
  (Previously: each MUST be identical to what it was, with `MANAGER` and `MAINTENANCE_COMPANY_MANAGER` both still exactly `['reviewSession:read']`.)

#### Scenario: The capability is still undeclared

- GIVEN the user model, schema and authorization code after this change
- WHEN they are searched for `MANAGE_ORGANIZATION_PROFILE`
- THEN it MUST NOT appear anywhere in `apps/**` or `packages/**`, and `ManagerCapability` MUST still declare exactly one member, `VIEW_ALL_REVIEWS`

#### Scenario: The admin's other permissions are untouched

- GIVEN the `SYSTEM_ADMIN` entry
- WHEN it is read
- THEN it MUST still include `organizationProfile:read` and `organizationProfile:update`, and neither the organization-profile family nor its letterhead exception MUST have removed any permission from it or added any beyond those two (its `reviewSession:read` and `reviewSchedule:read` members come from their own requirements)
  (Previously: "before and after this change" the entry MUST be identical, with no permission removed and none added, which cannot hold once `SYSTEM_ADMIN` also holds `reviewSchedule:read`.)

#### Scenario: No profile edit is audited

- GIVEN the schema, the domain events and the write paths after this change
- WHEN they are inspected for an audit trail of profile edits
- THEN no audit table, audit event or audit write MUST exist

#### Scenario: The one exception is exactly the six letterhead fields

- GIVEN a `MAINTENANCE_TECHNICIAN` holding no `organizationProfile:*` permission, reading the document of a `completed` session in their scope
- WHEN the response's letterhead is inspected
- THEN it MUST carry exactly the six letterhead fields — `name`, `legalName`, `taxId`, `address`, `phone`, `email` — and `hasLogo`, and MUST NOT carry `id` or `logoAssetId`; the same technician MUST read the logo through `GET /review-history/:sessionId/document/logo` and MUST still get `403` on `GET /organization-profile/logo`
  (Previously: exactly the six letterhead fields.)

#### Scenario: No permission is added to reach the exception

- GIVEN the `Permission` union and `ROLE_PERMISSIONS`
- WHEN the review-document read's letterhead exception is inspected
- THEN the exception MUST have added no `Permission` member, no `ROLE_PERMISSIONS` grant and no capability, and no `organizationProfile:*` member MUST appear on any non-admin row
  (Previously: the union and the table before and after "this change" MUST be identical, which cannot hold once `reviewSchedule:read` is added to both.)

#### Scenario: The exception is unreachable outside the scoped read

- GIVEN a caller holding `reviewSession:read` but not in scope for a given session, or holding `reviewSession:read` with no session context at all
- WHEN they attempt to reach the organization profile's letterhead fields other than through that session's review-document read
- THEN no route or use case MUST return them

### Requirement: Non-Admin Roles Remain Inert After the Checklist Permissions Are Added

The system MUST keep `MANAGER` limited to exactly
`['reviewSession:read', 'reviewSchedule:read']` and
`MAINTENANCE_COMPANY_MANAGER` limited to exactly `['reviewSession:read']`.
No `checklistQuestion:*` or `reviewTemplate:*` permission MUST be granted to
**any** non-admin role, including `MAINTENANCE_TECHNICIAN`,
`COMMUNITY_REPRESENTATIVE`, `MAINTENANCE_COMPANY_MANAGER` and `MANAGER`,
whose entries hold `reviewSession:*` members and, for all but
`MAINTENANCE_COMPANY_MANAGER`, `reviewSchedule:read` only. A session reads a template's frozen
snapshot through the review-session surface, never through a template
permission.

This requirement governs **checklist-content authority only**, and that
scope is now explicit: `MANAGER` MUST NOT receive checklist-content
permissions, and the `MANAGE_CHECKLIST_CONTENT` capability ADR-011
Decision 2 names MUST NOT be declared, implemented or referenced
anywhere. The `User.managerCapabilities` mechanism now exists — declared
by _The Manager Becomes Operational on Review History Reads, Gated by a
Granted Capability_ — but it MUST declare exactly one member,
`VIEW_ALL_REVIEWS`, and it MUST gate review-history visibility and the
installation-wide scope of the review-schedule read only. No capability
MUST gate, imply or unlock checklist-question or review-template
authority. `PermissionChecker.can`'s signature MUST be unchanged.
(Previously: `MANAGER` and `MAINTENANCE_COMPANY_MANAGER` were limited to
`reviewSession:read` alone, the entries held `reviewSession:*` members only,
and the capability "MUST gate review-history visibility only".)

#### Scenario: MANAGER holds no checklist or template permission

- GIVEN `ROLE_PERMISSIONS` is inspected after this change
- WHEN the `MANAGER` entry is read
- THEN it MUST equal exactly `['reviewSession:read', 'reviewSchedule:read']`, containing no `checklistQuestion:*` and no `reviewTemplate:*` member
  (Previously: it MUST equal exactly `['reviewSession:read']`.)

#### Scenario: No non-admin role holds a checklist or template permission

- GIVEN `ROLE_PERMISSIONS` is inspected after this change
- WHEN all four non-admin entries are read
- THEN none MUST contain a `checklistQuestion:*` or `reviewTemplate:*` permission

#### Scenario: The company manager holds no schedule permission

- GIVEN `ROLE_PERMISSIONS` is inspected after this change
- WHEN the `MAINTENANCE_COMPANY_MANAGER` entry is read
- THEN it MUST equal exactly `['reviewSession:read']` and MUST NOT contain `reviewSchedule:read`

#### Scenario: No checklist-content capability is introduced

- GIVEN the shipped user model, schema and authorization code after this change
- WHEN they are searched for `MANAGE_CHECKLIST_CONTENT`
- THEN it MUST NOT appear anywhere in `apps/**` or `packages/**`, and the `ManagerCapability` enum MUST declare exactly one member, `VIEW_ALL_REVIEWS`

#### Scenario: The capability mechanism reaches no checklist authority

- GIVEN a `MANAGER` holding `VIEW_ALL_REVIEWS`
- WHEN they call any checklist-question or review-template endpoint — create, update, activate or read
- THEN every response MUST be 403, and no capability MUST be consulted by those endpoints' authorization

### Requirement: Permission Check on the Own Signature Endpoints

The `/me/signature` endpoints (`reviewer-signature`) MUST require
`reviewSession:complete`, reusing it rather than adding a permission: a
review is signed by completing it, so only the roles that may complete a
session have a signature. They add no member to `ROLE_PERMISSIONS`.
Authentication MUST be evaluated first: a request without a valid session
MUST receive 401.

#### Scenario: A role that cannot complete a session has no signature endpoints

- GIVEN an authenticated `SYSTEM_ADMIN`, `MANAGER` or `MAINTENANCE_COMPANY_MANAGER`
- WHEN they call any `/me/signature` endpoint
- THEN the response MUST be 403

### Requirement: Permission Check on Review Session Endpoints

The system MUST check the caller's role before allowing access to any
review-session endpoint — opening, reading, resuming, resolving a code,
recording answers, marking an element unreviewed, discarding and
completing. The `Permission` union MUST gain a `reviewSession:*` family
covering those actions, and **every** review-session endpoint MUST require
one of them; none MUST be reachable on authentication alone. Which exact
members the family declares is a design call; that every endpoint is
gated by one is not. Authentication MUST be evaluated first: a request
without a valid session MUST receive 401 even when the action would
otherwise be rejected for role or scope.

#### Scenario: Every review-session endpoint declares a permission requirement

- GIVEN the review-session endpoints after this change
- WHEN each one's permission metadata is inspected
- THEN every endpoint MUST require a `reviewSession:*` permission, with no exception

#### Scenario: A permitted role proceeds to the endpoint's own logic

- GIVEN an authenticated `MAINTENANCE_TECHNICIAN` or `COMMUNITY_REPRESENTATIVE`
- WHEN they call a review-session endpoint
- THEN the role/permission check MUST pass and the request MUST proceed to the endpoint's own logic and scope check

#### Scenario: A role without the permission is rejected

- GIVEN an authenticated caller whose role holds no `reviewSession:*` permission
- WHEN they call any review-session endpoint
- THEN the response MUST be 403

#### Scenario: Unauthenticated caller is rejected before role check

- GIVEN no valid session (no cookie, expired, or tampered token)
- WHEN the caller calls any review-session endpoint
- THEN the response MUST be 401, and the permission check MUST NOT execute

### Requirement: Technician and Representative Become Operational

The system MUST grant the `reviewSession:*` permissions to
`MAINTENANCE_TECHNICIAN` and `COMMUNITY_REPRESENTATIVE` in
`ROLE_PERMISSIONS`. Both roles MUST receive the **same** review-session
permission set, because both perform sessions through the identical flow.
Neither MUST receive any other permission family, except that both
additionally hold `reviewSchedule:read` (see _Permission and Scope Check on
the Review Schedule Endpoint_).
`MAINTENANCE_COMPANY_MANAGER` MUST hold exactly `['reviewSession:read']`
and nothing more (see _The Maintenance Company Manager Becomes
Operational_), and `MANAGER` MUST hold exactly
`['reviewSession:read', 'reviewSchedule:read']` and nothing more (see _The
Manager Becomes Operational on Review History Reads, Gated by a Granted
Capability_). `SYSTEM_ADMIN`'s row MUST gain no
`reviewSession:*` member beyond `reviewSession:read` (see _The System
Admin Becomes Operational on Review History Reads_). The table MUST
remain an exhaustive `Record<Role, Permission[]>`, and
`PermissionChecker.can(role, permission)`'s signature MUST be unchanged:
the scope dimension is added beside it, not inside it.
(Previously: additionally asserted `MANAGER` MUST remain `[]` — now
false, as `MANAGER` holds `reviewSession:read`; the performing roles'
own grants are unchanged by this change. Before the review-schedule
change, neither performing role received any other permission family and
`MANAGER` held exactly `['reviewSession:read']`.)

#### Scenario: Both performing roles hold the same review-session permissions

- GIVEN `ROLE_PERMISSIONS` is inspected after this change
- WHEN the `MAINTENANCE_TECHNICIAN` and `COMMUNITY_REPRESENTATIVE` entries are read
- THEN each MUST be non-empty and MUST contain exactly the same `reviewSession:*` members

#### Scenario: The performing roles gain nothing else

- GIVEN the two performing roles' entries after this change
- WHEN they are read
- THEN they MUST contain only `reviewSession:*` members and `reviewSchedule:read` — no `user:*`, `community:*`, `maintenanceCompany:*`, `inspectableElement:*`, `checklistQuestion:*` or `reviewTemplate:*` permission
  (Previously: only `reviewSession:*` members, without `reviewSchedule:read`.)

#### Scenario: Both read-only roles hold no write member

- GIVEN `ROLE_PERMISSIONS` after this change
- WHEN the `MANAGER` and `MAINTENANCE_COMPANY_MANAGER` entries are read
- THEN the `MANAGER` entry MUST equal exactly `['reviewSession:read', 'reviewSchedule:read']` and the `MAINTENANCE_COMPANY_MANAGER` entry MUST equal exactly `['reviewSession:read']`
  (Previously: each MUST equal exactly `['reviewSession:read']`. The title no longer says "read alone", because the `MANAGER` now also holds `reviewSchedule:read`.)

#### Scenario: SYSTEM_ADMIN holds read and no other review-session member

- GIVEN the `SYSTEM_ADMIN` entry after this change
- WHEN its `reviewSession:*` members are read
- THEN they MUST be exactly `['reviewSession:read']`, with no create, perform, complete or discard member

#### Scenario: The permission table stays exhaustive

- GIVEN a new `Role` value were added to the enum without a `ROLE_PERMISSIONS` entry
- WHEN the project is type-checked
- THEN the build MUST fail

#### Scenario: The permission checker's signature is unchanged

- GIVEN `PermissionChecker.can` before and after this change
- WHEN its signature is compared
- THEN it MUST still take a role and a permission and MUST NOT take a resource

### Requirement: The Maintenance Company Manager Becomes Operational

The system MUST grant `MAINTENANCE_COMPANY_MANAGER` exactly
`['reviewSession:read']` in `ROLE_PERMISSIONS` — the first time the role
maps to anything other than `[]`. It MUST receive **no** other
`reviewSession:*` member (no `create`, `perform`, `complete` or
`discard`) and **no** other permission family. `SYSTEM_ADMIN` MUST hold
`reviewSession:read` and no other member of the family, granted by _The
System Admin Becomes Operational on Review History Reads_, and `MANAGER`
MUST hold `reviewSession:read` and, additionally, `reviewSchedule:read` and
no other permission at all, granted by _The Manager Becomes Operational on
Review History Reads, Gated by a Granted Capability_; the roles share the
permission and differ only in the scope it reaches. This role MUST NOT
hold `reviewSchedule:read`: the schedule endpoint refuses it with `403`. This role's own scope MUST stay its own maintenance
company, unaffected by either of the two installation-wide scopes, and it
MUST NOT be reachable by any capability. The table MUST remain an
exhaustive `Record<Role, Permission[]>`, and `PermissionChecker.can(role,
permission)`'s signature MUST be unchanged: the company scope is added
beside it, not inside it.
(Previously: additionally asserted `MANAGER` MUST remain `[]` — now
false, as `MANAGER` holds `reviewSession:read`; this role's own grant and
scope are unchanged by this change. The sentence on `MANAGER` read "and no
other permission at all" after `reviewSession:read`; it now also names
`reviewSchedule:read`. This role's own row is unchanged.)

#### Scenario: The manager holds exactly one permission

- GIVEN `ROLE_PERMISSIONS` is inspected after this change
- WHEN the `MAINTENANCE_COMPANY_MANAGER` entry is read
- THEN it MUST equal exactly `['reviewSession:read']`

#### Scenario: The manager gains no write member of the review-session family

- GIVEN the `MAINTENANCE_COMPANY_MANAGER` entry after this change
- WHEN it is compared with the technician's and representative's entries
- THEN it MUST contain none of `reviewSession:create`, `reviewSession:perform`, `reviewSession:complete` or `reviewSession:discard`, and no `user:*`, `community:*`, `maintenanceCompany:*`, `inspectableElement:*`, `checklistQuestion:*`, `reviewTemplate:*` or `reviewSchedule:read` permission
  (Previously: the list did not name `reviewSchedule:read`.)

#### Scenario: The manager is refused on every review-session write endpoint

- GIVEN an authenticated `MAINTENANCE_COMPANY_MANAGER`
- WHEN they call any review-session write endpoint — opening, resuming, resolving a code, recording answers, marking unreviewed, discarding or completing
- THEN every response MUST be 403, with no write performed

#### Scenario: The manager's own scope is unchanged by the two installation-wide scopes

- GIVEN a `MAINTENANCE_COMPANY_MANAGER` of company X and completed sessions attributed to companies X and Y
- WHEN they request review history after this change
- THEN the result MUST be exactly what it was before this change — only X's sessions, with no widening

#### Scenario: No capability widens this role

- GIVEN a `MAINTENANCE_COMPANY_MANAGER` whose user record were to carry `VIEW_ALL_REVIEWS`
- WHEN they request review history
- THEN the result MUST still be only their own company's sessions — the capability MUST be meaningless for any role other than `MANAGER`

### Requirement: The System Admin Becomes Operational on Review History Reads

The system MUST grant `SYSTEM_ADMIN` the `reviewSession:read` permission
in `ROLE_PERMISSIONS` — the role's **first** `reviewSession:*` member
ever. It MUST receive **no** other member of that family: no
`reviewSession:create`, `reviewSession:perform`, `reviewSession:complete`
or `reviewSession:discard`. Its existing administrative permissions MUST
be otherwise unchanged **by this grant**, with none removed and none added
by it. The review-schedule read separately grants `SYSTEM_ADMIN`
`reviewSchedule:read` (see _Permission and Scope Check on the Review
Schedule Endpoint_), which is outside the `reviewSession:*` family.

Holding this permission MUST NOT widen any review-session **write**
endpoint to `SYSTEM_ADMIN`: opening, resuming, resolving a code,
recording answers, marking an element unreviewed, discarding and
completing MUST all still refuse this role, and _Completed Sessions Are
Immutable_ (owned by `review-session-management`) MUST stay in force
against it unchanged.

The admin's own grant MUST remain **unconditional**: it MUST NOT be
expressed through, gated by, or made to depend on the
`User.managerCapabilities` mechanism, which applies to `MANAGER` alone.
The table MUST remain an exhaustive `Record<Role, Permission[]>`, and
`PermissionChecker.can(role, permission)`'s signature MUST be unchanged:
the installation-wide scope is added beside it, not inside it.
(Previously: additionally asserted `MANAGER` MUST remain mapped to `[]`
— now false, as `MANAGER` holds `reviewSession:read`; the admin's own
grant and scope are unchanged by this change. The sentence "Its existing
administrative permissions MUST be otherwise unchanged, with none removed and
none added" was unqualified; it is now scoped to this grant, because the
review-schedule read adds `reviewSchedule:read` to the admin's row.)

#### Scenario: The review-history introduction gave the admin exactly one review-session permission

- GIVEN the `SYSTEM_ADMIN` entry of `ROLE_PERMISSIONS` before and after the review-history introduction
- WHEN they are compared
- THEN the only difference made by that introduction MUST be the addition of `reviewSession:read`, with no other permission added or removed by it
  (Previously: before and after "this change" the only difference MUST be the addition of `reviewSession:read`, with no other permission added or removed. The later `reviewSchedule:read` member is granted by the review-schedule read.)

#### Scenario: The admin gains no write member of the review-session family

- GIVEN the `SYSTEM_ADMIN` entry after this change
- WHEN its `reviewSession:*` members are enumerated
- THEN it MUST contain `reviewSession:read` and none of `reviewSession:create`, `reviewSession:perform`, `reviewSession:complete` or `reviewSession:discard`

#### Scenario: The admin is refused on every review-session write endpoint

- GIVEN an authenticated `SYSTEM_ADMIN`
- WHEN they call any review-session write endpoint — opening, resuming, resolving a code, recording answers, marking unreviewed, discarding or completing
- THEN every response MUST be 403, with no write performed

#### Scenario: The admin's scope needs no capability

- GIVEN a `SYSTEM_ADMIN` whose user record carries no capability of any kind
- WHEN they request review history
- THEN every completed session MUST still be returned, and the capability resolution MUST NOT decide the admin's result

#### Scenario: The permission table stays exhaustive

- GIVEN a new `Role` value were added to the enum without a `ROLE_PERMISSIONS` entry
- WHEN the project is type-checked
- THEN the build MUST fail

### Requirement: The Manager Becomes Operational on Review History Reads, Gated by a Granted Capability

The system MUST grant `MANAGER` the `reviewSession:read` permission in
`ROLE_PERMISSIONS` — the role's **first permission of any family, ever**.
The grant MUST be unconditional on the user: it MUST NOT depend on any
capability, and every `MANAGER` MUST hold it. It MUST receive **no**
other permission except `reviewSchedule:read` (see _Permission and Scope
Check on the Review Schedule Endpoint_): no other member of the
`reviewSession:*` family (no `create`, `perform`, `complete` or `discard`)
and no member of any other family (`user:*`, `community:*`,
`maintenanceCompany:*`, `inspectableElement:*`, `checklistQuestion:*`,
`reviewTemplate:*`).

Holding this permission on its own MUST grant **no visibility**. History
visibility for this role MUST additionally require the
`VIEW_ALL_REVIEWS` capability on the calling user
(`User.managerCapabilities`). The permission decides whether the request
reaches the history surface at all; the capability decides what — if
anything — that surface returns. A `MANAGER` **without** the capability
MUST be observably indistinguishable from the role as it behaved before
this change. That guarantee governs the review-history read surface only;
the review-schedule endpoint is a separate read on which an ungranted
`MANAGER` receives a success response with an empty list, not a `403`.
(Previously: the sentence on the other permissions read "no other permission"
after `reviewSession:read`, and the guarantee was not scoped.)

Holding this permission MUST NOT widen any review-session **write**
endpoint to `MANAGER`, granted or not: opening, resuming, resolving a
code, recording answers, marking an element unreviewed, discarding and
completing MUST all still refuse this role.

Holding this permission MUST, as an accepted and named consequence of the
unconditional Layer-1 grant, widen exactly two `GET` routes owned by
`review-session-management` — `GET /review-sessions` (the draft-resume
list) and `GET /review-sessions/:sessionId` (the performer-scoped read) —
from `403` to `200 []`/`404` for every `MANAGER`, granted or ungranted
alike, since neither route consults the `VIEW_ALL_REVIEWS` capability.
This widening is scoped to those two routes only: it MUST NOT be read as
license to widen any other route, and it MUST NOT be confused with the
"observably indistinguishable" guarantee above, which governs the
review-history read surface only.

No new permission (for example `user:grantCapability`) MUST be
introduced, and no role other than `SYSTEM_ADMIN` MUST be able to grant
or revoke a capability. `ROLE_PERMISSIONS` MUST remain an exhaustive
`Record<Role, Permission[]>`, and `PermissionChecker.can(role,
permission)`'s signature MUST be unchanged — it MUST NOT take a user, a
capability or a resource, and MUST NOT perform a database read.

#### Scenario: The manager gains exactly two permissions in total

- GIVEN the `MANAGER` entry of `ROLE_PERMISSIONS` before the review-history introduction, and the entry now
- WHEN they are compared
- THEN the review-history introduction MUST have added only `reviewSession:read`, and the entry MUST now equal exactly `['reviewSession:read', 'reviewSchedule:read']`, the second member being granted by the review-schedule read
  (Previously: the only difference MUST be the addition of `reviewSession:read`, leaving the entry exactly `['reviewSession:read']`; the title read "gains exactly one permission".)

#### Scenario: The manager gains no other permission of any family

- GIVEN the `MANAGER` entry after this change
- WHEN its members are enumerated
- THEN it MUST contain none of `reviewSession:create`, `reviewSession:perform`, `reviewSession:complete`, `reviewSession:discard`, and no `user:*`, `community:*`, `maintenanceCompany:*`, `inspectableElement:*`, `checklistQuestion:*` or `reviewTemplate:*` permission, and no permission other than `reviewSession:read` and `reviewSchedule:read`
  (Previously: no permission other than `reviewSession:read` was allowed.)

#### Scenario: The permission is held whether or not the capability is granted

- GIVEN two `MANAGER` users, one holding `VIEW_ALL_REVIEWS` and one holding no capability
- WHEN the permission check on a history endpoint is evaluated for each
- THEN both MUST pass the permission check and reach the history surface, and neither MUST be refused with 403

#### Scenario: The permission alone grants nothing

- GIVEN an authenticated `MANAGER` who holds no `VIEW_ALL_REVIEWS` capability, and completed sessions existing across several companies and communities
- WHEN they request the history list and then request any of those sessions by id
- THEN the list MUST be empty and every by-id request MUST be `404 REVIEW_SESSION_NOT_FOUND` — observably identical to this role's behaviour before this change

#### Scenario: The manager is refused on every review-session write endpoint

- GIVEN an authenticated `MANAGER`, once holding `VIEW_ALL_REVIEWS` and once holding no capability
- WHEN each calls any review-session write endpoint — opening, resuming, resolving a code, recording answers, marking unreviewed, discarding or completing
- THEN every response MUST be 403, with no write performed, in both capability states

#### Scenario: The manager gains the two review-sessions GET routes as an accepted, named consequence

- GIVEN an authenticated `MANAGER`, once holding `VIEW_ALL_REVIEWS` and once holding no capability
- WHEN each calls `GET /review-sessions` and `GET /review-sessions/:sessionId` for a real session id
- THEN both routes MUST respond `200`/`404` rather than `403` in both capability states — this widening is accepted and scoped to exactly these two routes, and MUST NOT extend to any write route or to any other permission family

#### Scenario: No new permission and no second grantor exist

- GIVEN the `Permission` union and `ROLE_PERMISSIONS` after this change
- WHEN they are searched for a capability-granting permission
- THEN none MUST exist, the capability MUST be writable only through the endpoint already gated by `user:update`, and `SYSTEM_ADMIN` MUST be the only role holding it

#### Scenario: The permission table stays exhaustive and the checker's signature is unchanged

- GIVEN a new `Role` value were added to the enum without a `ROLE_PERMISSIONS` entry, and `PermissionChecker.can` before and after this change
- WHEN the project is type-checked and the signature compared
- THEN the build MUST fail on the missing entry, and `can` MUST still take a role and a permission only — no user, capability or resource argument, and no asynchronous database read

### Requirement: Installation-Wide Review History Scope for a Manager Holding VIEW_ALL_REVIEWS

A `MANAGER` holding `reviewSession:read` **and** the `VIEW_ALL_REVIEWS`
capability MUST be granted history visibility over **every** `completed`
review session in the installation — the **same** scope
_Installation-Wide Review History Scope for a System Admin_ grants, with
no difference of any kind. Every condition in that requirement's table
MUST hold identically for this actor: no community assignment and no
maintenance company is involved, and a session whose community, company
or performer has been deactivated or soft-deleted, or which carries no
performing-company attribution at all, MUST **still be visible**.
`VIEW_ALL_REVIEWS` means literally everything.

The capability MUST widen **nothing else**. It MUST confer no
administrative permission, no review-session write access, no
user-management access, and no per-company, per-community or date-bounded
variant of the read. It MUST affect the review-history read surface — which
now, by construction, includes the review-document read: `review-document`
reuses this capability's review-history scope resolution without widening
it, so a granted manager's document visibility is exactly the
review-document read inheriting this same history scope, not a second
grant — and, beyond that surface, nothing else in the system except the
installation-wide scope of the review-schedule read (see `review-schedule`),
which returns computed per-pair statuses and never a session or an entry.

Scope MUST still be evaluated in addition to, never instead of, the
role/permission check, and authentication MUST still be evaluated before
both. The `completed` status filter MUST still apply: a `draft` MUST NOT
be listed and MUST NOT be readable by id for this actor either. This
grant MUST apply to history **reads** only — the lists and the by-id read
alike.
(Previously: "It MUST affect the review-history read surface and nothing
else in the system", which is false once the capability also gates the
installation-wide scope of the review-schedule read.)

#### Scenario: A granted manager sees every completed session in the installation

- GIVEN completed sessions attributed to two different maintenance companies, on two different communities, performed by different technicians, and a `MANAGER` holding `VIEW_ALL_REVIEWS`
- WHEN they request review history
- THEN the response MUST be 2xx and MUST contain every one of those sessions

#### Scenario: The granted manager's result equals the admin's, session for session

- GIVEN the same installation, a `SYSTEM_ADMIN` and a `MANAGER` holding `VIEW_ALL_REVIEWS`
- WHEN both request the history list
- THEN both results MUST contain exactly the same sessions in exactly the same order

#### Scenario: Deleted and deactivated context hides nothing from the granted manager

- GIVEN a `completed` session whose community has been deactivated or soft-deleted, one whose attributed company has been soft-deleted, and one carrying no attributed company at all
- WHEN a `MANAGER` holding `VIEW_ALL_REVIEWS` requests the list and each of those sessions by id
- THEN all three MUST be listed and each by-id request MUST return its full recorded record

#### Scenario: The granted manager reads any completed session by id unconditionally

- GIVEN any `completed` session in the installation, performed by anyone, on any community, for any company
- WHEN a `MANAGER` holding `VIEW_ALL_REVIEWS` requests it by id
- THEN the request MUST succeed and MUST return the same recorded record the performer would see, with no scope condition evaluated against the actor

#### Scenario: Drafts and unknown ids still 404 for the granted manager

- GIVEN a `draft` session and a well-formed session identifier matching no session at all
- WHEN a `MANAGER` holding `VIEW_ALL_REVIEWS` requests each in turn through the history detail read
- THEN both responses MUST be `404 REVIEW_SESSION_NOT_FOUND` with identical status, error code and message

#### Scenario: The capability widens nothing outside the history read and the schedule's installation-wide scope

- GIVEN a `MANAGER` holding `VIEW_ALL_REVIEWS`
- WHEN they call any administrative endpoint — users, communities, maintenance companies, inspectable elements, checklist questions, review templates — and any review-session write endpoint
- THEN every response MUST be 403, and the capability MUST NOT appear in any authorization decision outside the review-history read and the installation-wide scope of the review-schedule read
  (Previously: "outside the review-history read". The installation-wide scope of the review-schedule read is now the one named exception.)

#### Scenario: Unauthenticated caller is rejected before the role and capability checks

- GIVEN no valid session (no cookie, expired, or tampered token)
- WHEN the caller calls any history endpoint
- THEN the response MUST be 401, and neither the permission check nor the capability resolution MUST execute

#### Scenario: The capability governs the review-document read too, through the same scope

- GIVEN a `MANAGER` holding `VIEW_ALL_REVIEWS` and a `completed` session anywhere in the installation
- WHEN they read that session's document
- THEN the response MUST be 2xx, granted through the same history scope this capability already establishes, with no separate document-specific grant

### Requirement: The Capability Is Resolved Fresh Per Request and Fails Closed

The `VIEW_ALL_REVIEWS` capability MUST be resolved from the persisted
user record on **every** request that depends on it. It MUST NOT be
carried in the JWT, the session cookie or any token claim; it MUST NOT be
cached, memoized or precomputed; and the authenticated actor MUST NOT
gain a capability field. No client-side authorization decision MUST be
derived from it, and no endpoint MUST be added for the sole purpose of
exposing it to the client.

Resolution MUST fail **closed**: whenever the capability cannot be
affirmatively established — the user has been soft-deleted, the role is
not `MANAGER`, or the capability list does not contain `VIEW_ALL_REVIEWS`
— the outcome MUST be "no capability", and the request MUST NOT return
any review-session data, before any review-session data access is issued.
This is satisfied either by the empty/not-found result (the normal case)
or by an error response: a genuine infrastructure fault reading the user
record (a database connection error, for example) MUST surface as an
error response, not be swallowed into a silent empty/not-found result —
the checker MUST NOT catch and hide a real infrastructure failure to make
this guarantee hold.

Because resolution is per-request, a revoke MUST take effect on the
caller's **very next request**, with no grace period, no cached grant and
no re-authentication of any kind.

#### Scenario: A revoke takes effect on the next request with no re-login

- GIVEN a `MANAGER` holding `VIEW_ALL_REVIEWS` who has just listed the installation's completed sessions
- WHEN a `SYSTEM_ADMIN` revokes the capability and the manager repeats the identical request on the **same** session cookie, without logging out or back in
- THEN the response MUST be an empty list, immediately and with no cached grant

#### Scenario: A grant takes effect on the next request with no re-login

- GIVEN an authenticated `MANAGER` holding no capability who has just received an empty history list
- WHEN a `SYSTEM_ADMIN` grants `VIEW_ALL_REVIEWS` and the manager repeats the identical request on the same session cookie
- THEN the response MUST contain every completed session in the installation

#### Scenario: The capability appears in no token or client authorization decision

- GIVEN the authentication token payload, the authenticated actor shape, the current-user endpoint's response and the client's route-gating code after this change
- WHEN each is inspected
- THEN none MUST carry or branch on `managerCapabilities` or `VIEW_ALL_REVIEWS`

#### Scenario: A soft-deleted manager holding the capability resolves to no capability

- GIVEN a `MANAGER` whose record holds `VIEW_ALL_REVIEWS` and who has since been soft-deleted
- WHEN the capability is resolved for a request made on their behalf
- THEN it MUST resolve to "no capability" and the request MUST return nothing

#### Scenario: A non-manager role never resolves to a capability

- GIVEN a `SYSTEM_ADMIN`, a `MAINTENANCE_COMPANY_MANAGER`, a `MAINTENANCE_TECHNICIAN` and a `COMMUNITY_REPRESENTATIVE`
- WHEN the capability is resolved for each
- THEN each MUST resolve to "no capability", and no role other than `MANAGER` MUST have its history scope influenced by the capability mechanism

#### Scenario: An absent capability short-circuits before any data access

- GIVEN an authenticated `MANAGER` holding no capability
- WHEN they call the history list and the history by-id read
- THEN the capability resolution MUST decide the outcome first, and **no** review-session repository read MUST be issued for either request

### Requirement: Resource Scope — an Active Assignment Is Required Beyond the Permission

Holding a `reviewSession:*` permission MUST grant **nothing** on a
community the caller is not **actively assigned** to. Scope MUST be
evaluated in addition to, never instead of, the role/permission check, and
MUST apply to **every** review-session endpoint without exception —
including reads and resumes, not only writes.

Scope resolution MUST use the caller's own assignment kind: a
`MAINTENANCE_TECHNICIAN` through their active community-technician
assignment, a `COMMUNITY_REPRESENTATIVE` through their active
community-representative assignment. An assignment that has been
deactivated (`deactivatedAt` set) MUST NOT confer scope, and the loss MUST
take effect on the caller's next request — no grace period, no cached
grant.

The rejection for an out-of-scope target MUST NOT disclose whether that
**session or element** exists. It MUST use the same status and the same
error code and message as a request naming a session or element that does
not exist at all, uniformly across every endpoint that identifies a
session or an element.

**Exception, confirmed with the product owner (2026-09-06):** the
`communityId` supplied when opening a new session is not subject to this
indistinguishability rule. The caller already asserts that community by
naming it, so a distinguishing rejection leaks nothing the caller did not
already supply — this endpoint MAY use a single, distinctive rejection for
"this community does not exist or you are not assigned to it" (the two
cases MAY also be indistinguishable from each other, but need not be
indistinguishable from "assigned"). This exception is scoped to the
community identifier on session creation only; it does not extend to
`sessionId` or element `code`, which remain fully covered by the rule
above.

#### Scenario: An unassigned holder of the permission is refused

- GIVEN an authenticated `MAINTENANCE_TECHNICIAN` who holds `reviewSession:*` but has no active assignment to community C
- WHEN they attempt to open, read, resume, record against, discard or complete a session for C
- THEN every one of those requests MUST be refused and MUST perform no write

#### Scenario: Refusal is proven on every endpoint, not a sample

- GIVEN the full list of review-session endpoints after this change
- WHEN a correctly authenticated but unassigned caller exercises them
- THEN each endpoint individually MUST refuse — one assertion per endpoint

#### Scenario: A representative's scope comes from their own assignment kind

- GIVEN a `COMMUNITY_REPRESENTATIVE` with an active representative assignment to community C and none to community D
- WHEN they act on C and then on D
- THEN the C request MUST be permitted and the D request MUST be refused

#### Scenario: Deactivating an assignment removes access on the next request

- GIVEN a technician actively assigned to community C successfully reads a session for C
- WHEN their assignment is deactivated and they repeat the same request
- THEN the request MUST now be refused

#### Scenario: An out-of-scope session or element is indistinguishable from a non-existent one

- GIVEN an authorized caller not assigned to community C
- WHEN they name a real session or element belonging to C, and separately name a session or element id/code that does not exist anywhere
- THEN both responses MUST have the identical status, error code and message

#### Scenario: An unassigned or nonexistent community, on open, need not be indistinguishable from "assigned"

- GIVEN an authorized caller opening a new session
- WHEN they name a community that does not exist, and separately a community that exists but they are not assigned to
- THEN both MAY return the same distinctive rejection for "not in scope" — this endpoint is exempt from the indistinguishability rule (see above), unlike every session/element-identifying endpoint

#### Scenario: Scope is checked in addition to the permission, not instead of it

- GIVEN a caller who is actively assigned to community C but whose role holds no `reviewSession:*` permission
- WHEN they call a review-session endpoint for C
- THEN the response MUST be 403 — the assignment MUST NOT substitute for the permission

#### Scenario: The scope check cannot be silently omitted

- GIVEN the review-session endpoints and their use cases
- WHEN the scope check's application is inspected
- THEN it MUST be applied through a single shared mechanism rather than an independently repeated per-endpoint call that an author can forget

### Requirement: Assignments Confer No Permission Outside the Review-Session Surface

An active community assignment MUST remain permission-less everywhere. It
MAY decide resource scope only on the review-session surface and on the
review-schedule read, where the permission itself comes from the role and
the assignment decides which communities' data is reached. It MUST NOT grant
a technician or representative any access to `/users`, `/communities`, its
assignment sub-resources, `/maintenance-companies`, `/checklist-questions`,
`/review-templates`, or the inspectable-element admin endpoints.
(Previously: "permission-less everywhere except the review-session surface".
The review-schedule read is the second surface whose scope an assignment
decides.)

#### Scenario: An assigned technician still cannot reach admin endpoints

- GIVEN a `MAINTENANCE_TECHNICIAN` actively assigned to community C
- WHEN they call any `/users`, `/communities`, `/maintenance-companies`, `/checklist-questions`, `/review-templates` or inspectable-element endpoint, including ones concerning C
- THEN every response MUST be 403

#### Scenario: An assigned representative still cannot reach admin endpoints

- GIVEN a `COMMUNITY_REPRESENTATIVE` actively assigned to community C
- WHEN they call the same set of endpoints
- THEN every response MUST be 403

### Requirement: Resource Scope for Review History Reads

Holding a review-session read permission MUST grant history visibility
**only** through the scope its holder's role resolves, and that scope
MUST differ by role:

| Caller                               | History scope granted                                                                                                                                                                                                                                                                                                          |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `MAINTENANCE_TECHNICIAN`             | Sessions where `performedById` equals the caller — **and nothing else**. No community assignment is required, active or otherwise                                                                                                                                                                                              |
| `COMMUNITY_REPRESENTATIVE`           | The union of (a) all `completed` sessions of every community the caller holds an **active** community-representative assignment to, **regardless of who performed them**, and (b) every `completed` session where `performedById` equals the caller, **on any community and with no assignment required, active or otherwise** |
| `MAINTENANCE_COMPANY_MANAGER`        | All `completed` sessions whose frozen performing-company attribution equals the caller's own maintenance company, across every technician and community — see _Company-Wide Review History Scope for a Maintenance Company Manager_. No community assignment is involved                                                       |
| `SYSTEM_ADMIN`                       | **Every** `completed` session in the installation, with no scope predicate at all — see _Installation-Wide Review History Scope for a System Admin_. Neither a community assignment nor a maintenance company is involved, and deactivated or soft-deleted context hides nothing                                               |
| `MANAGER` holding `VIEW_ALL_REVIEWS` | **Every** `completed` session in the installation, identically to `SYSTEM_ADMIN` — see _Installation-Wide Review History Scope for a Manager Holding VIEW_ALL_REVIEWS_. The capability, resolved fresh from the caller's persisted record, is the whole scope predicate                                                        |
| `MANAGER` without the capability     | Nothing                                                                                                                                                                                                                                                                                                                        |

This table is now **exhaustive over `Role`**: all five members have their
own explicit row, and the previous "any other role" trailing row is
removed as vacuous — there is no sixth role for it to catch. A future new
`Role` member MUST add its own explicit row to this table rather than
falling through an implicit default.

(Previously: `MANAGER` was in the "any other role" row, holding no
`reviewSession:*` permission and therefore no history scope; the table
was not yet exhaustive over `Role` and closed with that trailing
"any other role | Nothing" row. The `COMMUNITY_REPRESENTATIVE` row was
only "all `completed` sessions of every community the caller holds an
**active** community-representative assignment to, regardless of who
performed them", with no own-performed branch.)

Scope MUST be evaluated in addition to, never instead of, the
role/permission check, and MUST apply to every history endpoint — the
lists and the by-id read alike.

A deactivated assignment (`deactivatedAt` set) MUST NOT confer history
scope over sessions the caller did not perform, and the loss MUST take
effect on the caller's next request, with no grace period and no cached
grant. **Reversed with the product owner on 2026-09-09:** that rule MUST
NOT extend to the caller's own performed sessions. A
`MAINTENANCE_TECHNICIAN` MUST retain access to the sessions they
personally performed, permanently, regardless of whether they still hold
an active community-technician assignment to those sessions' community —
the performer relation alone confers scope over the caller's own work.
**Extended to the `COMMUNITY_REPRESENTATIVE` with the product owner on
2026-10-08:** the identical rule applies — a representative MUST retain
access to the sessions they personally performed (and signed), on any
community, whether or not they hold an active community-representative
assignment to it. (Previously — confirmed 2026-09-08 and now reversed —
a deactivated assignment removed access to the technician's own performed
sessions too; and, until 2026-10-08, to the representative's too.)

That relaxation is strictly bounded to the caller's own performed
sessions. A `MAINTENANCE_TECHNICIAN` MUST still see **no** session
performed by anyone else, on any community, whether or not they hold an
active assignment there. A `COMMUNITY_REPRESENTATIVE` MUST still see **no**
session performed by anyone else on a community to which they hold no
active representative assignment. The assignment-derived
`COMMUNITY_REPRESENTATIVE` scope — the only one that reaches sessions the
caller did not perform — MUST still require an active assignment at
request time, exactly as shipped.

This requirement governs history **reads** only. _Resource Scope — an
Active Assignment Is Required Beyond the Permission_ MUST remain in force
unchanged over the review-session **write** surface: a technician or
representative whose assignment to a community has been deactivated MUST
still be refused when opening, resuming, resolving a code against,
recording against, discarding or completing a session for it.

Rejection for an out-of-scope session MUST NOT disclose that the session
exists: it MUST reuse the same status, error code and message as a
nonexistent session, per _Resource Scope — an Active Assignment Is
Required Beyond the Permission_.

#### Scenario: A representative's history is limited to actively assigned communities

- GIVEN a `COMMUNITY_REPRESENTATIVE` with an active representative assignment to community C and none to community D, and who performed no session on D
- WHEN they request review history and then request a completed session of D by id
- THEN the history MUST contain C's completed sessions only, and the D request MUST be refused indistinguishably from a nonexistent session
  (Previously: no "performed no session on D" qualifier.)

#### Scenario: A technician is limited to sessions they performed

- GIVEN technicians U and W are both actively assigned to community C, and W completed session S
- WHEN U requests review history and then requests S by id
- THEN U's history MUST NOT contain S, and the by-id request MUST be refused indistinguishably from a nonexistent session

#### Scenario: A technician's own history survives assignment deactivation

- GIVEN a `MAINTENANCE_TECHNICIAN` who personally completed session S for community C and can read it
- WHEN their technician assignment to C is deactivated and they repeat both the list and the by-id request
- THEN S MUST still be listed and the by-id request MUST still succeed — the performer relation alone confers scope over their own work

#### Scenario: A deactivated technician still sees no one else's sessions

- GIVEN technician U, whose assignment to community C has been deactivated, and session S on C performed by technician W
- WHEN U requests review history and then requests S by id
- THEN S MUST NOT appear and the by-id request MUST be refused indistinguishably from a nonexistent session — identically to before the deactivation

#### Scenario: The write surface is unaffected by the own-history relaxation

- GIVEN a `MAINTENANCE_TECHNICIAN` whose assignment to community C has been deactivated but who can still read their own completed sessions for C
- WHEN they attempt to open, resume, record against, discard or complete a session for C
- THEN every one of those requests MUST be refused and MUST perform no write

#### Scenario: A representative's own history survives assignment deactivation

- GIVEN a `COMMUNITY_REPRESENTATIVE` who personally performed and signed `completed` session S on community C and can read it
- WHEN their representative assignment to C is deactivated and they repeat both the list and the by-id request
- THEN S MUST still be listed and the by-id request MUST still succeed
  (Previously, in this position: "Deactivating a representative assignment removes history access on the next request" — a representative lost all C sessions, including their own.)

#### Scenario: A deactivated representative still sees no one else's sessions

- GIVEN representative R, whose assignment to community C has been deactivated, session S1 on C performed by R, and session S2 on C performed by technician W
- WHEN R requests review history and then requests S2 by id
- THEN the list MUST contain S1 and MUST NOT contain S2, and the S2 request MUST be refused indistinguishably from a nonexistent session, the same `404 REVIEW_SESSION_NOT_FOUND` as an unknown identifier

#### Scenario: An active representative sees the union of community and own sessions

- GIVEN representative R actively assigned to community C only, session S1 on C performed by technician W, and session S2 on community D performed by R, with R's assignment to D never having existed or being deactivated
- WHEN R requests review history
- THEN the list MUST contain both S1 and S2, and a session on D performed by anyone else MUST NOT appear

#### Scenario: Deactivation removes others' sessions on the next request

- GIVEN a `COMMUNITY_REPRESENTATIVE` actively assigned to community C who has just listed C's completed sessions, including ones performed by others
- WHEN their assignment is deactivated and the identical request is repeated
- THEN the sessions performed by others MUST no longer be returned, immediately and with no cached grant
  (Previously: "the request MUST be refused or return no C sessions".)

#### Scenario: A deactivated representative's write surface stays closed

- GIVEN a `COMMUNITY_REPRESENTATIVE` whose assignment to community C has been deactivated but who can still read their own completed sessions for C
- WHEN they attempt to open, resume, record against, discard or complete a session for C
- THEN every one of those requests MUST be refused and MUST perform no write

#### Scenario: The manager's scope is resolved without the community-assignment check

- GIVEN an authenticated `MAINTENANCE_COMPANY_MANAGER` of company X holding no community assignment
- WHEN they call any history endpoint
- THEN the scope applied MUST be X's attributed completed sessions, and the community-assignment scope resolution MUST NOT be what decides the result

#### Scenario: The admin's scope is resolved without any narrowing at all

- GIVEN an authenticated `SYSTEM_ADMIN`
- WHEN they call any history endpoint
- THEN the scope applied MUST be every `completed` session in the installation, with neither the community-assignment nor the company scope resolution consulted

#### Scenario: A MANAGER's scope is resolved from the capability alone

- GIVEN two authenticated `MANAGER` users, one holding `VIEW_ALL_REVIEWS` and one holding no capability, neither holding a community assignment or a maintenance company
- WHEN each calls any history endpoint
- THEN the granted one's scope MUST be every `completed` session in the installation and the ungranted one's MUST be nothing — and neither the community-assignment nor the company scope resolution MUST be what decides either result

#### Scenario: Revoking the capability removes history access on the next request

- GIVEN a `MANAGER` holding `VIEW_ALL_REVIEWS` who has just listed the installation's completed sessions
- WHEN the capability is revoked and the identical request is repeated on the same session
- THEN the response MUST contain no session, immediately and with no cached grant

#### Scenario: The five scopes are proven side by side

- GIVEN one installation containing completed sessions across two companies, two communities and two technicians
- WHEN a technician, a representative, a company manager, a `SYSTEM_ADMIN`, a granted `MANAGER` and an ungranted `MANAGER` each request review history
- THEN each MUST receive exactly its own scope's sessions — the granted manager's result identical to the admin's, the ungranted manager's empty, and the technician's, company manager's and admin's results identical to what they were before this change, and the representative's identical to before this change for a representative who performed no session outside their actively assigned communities

#### Scenario: Scope is checked in addition to the permission, not instead of it (now structural, not role-witnessed)

- GIVEN every real `Role` now holds at least `reviewSession:read` after this change, so no role can any longer witness "assigned but lacking every `reviewSession:*` permission" through an HTTP request
- WHEN the guarantee is verified
- THEN it MUST be proven structurally instead: a unit test on `PermissionsGuard`/`PermissionChecker.can` asserts the guard rejects with 403 whenever the checked permission is absent from the caller's `ROLE_PERMISSIONS` entry — using a `reviewSession:*` member no role holds together with a real community assignment where relevant (e.g. `reviewSession:create` for `COMMUNITY_REPRESENTATIVE`) — evaluated **before** any scope resolution runs; and `ROLE_PERMISSIONS`'s exhaustive `Record<Role, Permission[]>` shape makes an unmapped role a compile-time failure, so a role holding an assignment but lacking the checked permission cannot arise unproven

#### Scenario: The capability does not substitute for the permission (now structural, not role-witnessed)

- GIVEN no real `Role` can hold `VIEW_ALL_REVIEWS` while lacking `reviewSession:read`: `UserManagerCapabilityChecker`'s exhaustive `switch` resolves the capability only for `MANAGER`, who holds `reviewSession:read` unconditionally (Decision 4), and every other role resolves to `false` regardless of what its row carries — so "capability set, permission absent" has no witness among real roles after this change
- WHEN the guarantee is verified
- THEN it MUST be proven structurally instead of by an E2E witness: a unit test on `PermissionsGuard` asserts the permission check runs, and can reject with 403, strictly **before** `ReviewHistoryAccessService` ever reaches its capability resolution; and a unit test on `UserManagerCapabilityChecker` asserts it resolves `false` for every role other than `MANAGER` regardless of the row's stored `managerCapabilities` value — together showing the permission and the capability are evaluated in a fixed order, never as alternatives, so the capability cannot substitute for the permission even where no role-level witness can demonstrate it end-to-end

#### Scenario: Unauthenticated caller is rejected before the role and scope checks

- GIVEN no valid session (no cookie, expired, or tampered token)
- WHEN the caller calls any history endpoint
- THEN the response MUST be 401, and neither the permission check nor the scope check MUST execute

#### Scenario: Every history endpoint declares a permission requirement

- GIVEN the history endpoints after this change
- WHEN each one's permission metadata is inspected
- THEN every endpoint MUST require a `reviewSession:*` permission, with no exception, and none MUST be reachable on authentication alone

### Requirement: The Element-Keyed Review History Read Is Gated on reviewSession:read, Never on inspectableElement:read

The element-keyed review history read MUST require the
`reviewSession:read` permission and **only** that permission. It MUST NOT
require, consult, imply or be widened by any member of the
`inspectableElement:*` family, even though its URL is nested under an
element and its response carries an element header. It is a review-history
read keyed by an element, not an element-management read.

`ROLE_PERMISSIONS` MUST be **unchanged by the element-keyed history read's
introduction**: that read added no permission to any role and removed none,
and in particular **no role gains `inspectableElement:read`**, which MUST
remain held by `SYSTEM_ADMIN` alone. The element-keyed read MUST add no
member to the `Permission` union, and
`PermissionChecker.can(role, permission)`'s signature MUST be unchanged —
no user, capability, element or resource argument, and no database read.
The later `reviewSchedule:read` member, added by the review-schedule read, is
outside this requirement.

Consequently all **five** roles holding `reviewSession:read` MUST reach
this endpoint's authorization layer, and what each then receives MUST be
decided by scope, per _Entry-Level Resource Scope for the Element-Keyed
Review History Read_ — never by a 403.

Guard order MUST be unchanged: authentication first, then the permission
check, then scope resolution. An unauthenticated caller MUST be rejected
with 401 before either.

Reaching this endpoint MUST confer nothing on the element-management
surface: no element create, update, decommission, soft-delete, label or
list route MUST widen to any role, and no element-management route's gate
MUST be relaxed to `reviewSession:read`.
(Previously: "`ROLE_PERMISSIONS` MUST be **unchanged** by this change: no role
gains a permission, no role loses one … The `Permission` union MUST gain no
member", unqualified, which is false once the review-schedule change adds
`reviewSchedule:read`. The claim is scoped to the element-keyed read.)

#### Scenario: The element-keyed history read leaves the permission table byte-unchanged

- GIVEN `ROLE_PERMISSIONS` and the `Permission` union before and after the element-keyed history read was introduced
- WHEN they are compared
- THEN that introduction MUST have added, removed or moved no permission between roles and added no `Permission` member; the later `reviewSchedule:read` is not part of this comparison
  (Previously: before and after "this change" they MUST be identical — no permission added, removed or moved between roles.)

#### Scenario: No role gains inspectableElement:read

- GIVEN every role's entry after this change
- WHEN the `inspectableElement:*` family is searched for across them
- THEN only `SYSTEM_ADMIN` MUST hold any member of it, exactly as before the element-keyed history read was introduced
  (Previously: "exactly as before this change".)

#### Scenario: The element-keyed endpoint declares reviewSession:read

- GIVEN the element-keyed history route's permission metadata
- WHEN it is inspected
- THEN it MUST require `reviewSession:read`, MUST require no `inspectableElement:*` permission, and MUST NOT be reachable on authentication alone

#### Scenario: All five roles pass the permission check on the new endpoint

- GIVEN a `MAINTENANCE_TECHNICIAN`, a `COMMUNITY_REPRESENTATIVE`, a `MAINTENANCE_COMPANY_MANAGER`, a `SYSTEM_ADMIN` and a `MANAGER` (granted and ungranted)
- WHEN each calls the element-keyed history endpoint
- THEN none MUST receive 403 — each MUST reach scope resolution, and the outcome MUST be decided there

#### Scenario: Unauthenticated caller is rejected before the permission and scope checks

- GIVEN no valid session (no cookie, expired, or tampered token)
- WHEN the caller calls the element-keyed history endpoint
- THEN the response MUST be 401, and neither the permission check nor any scope resolution MUST execute

#### Scenario: The element-management surface is not widened

- GIVEN every inspectable-element management route after this change
- WHEN each one's gate is inspected and called by a non-`SYSTEM_ADMIN` holding `reviewSession:read`
- THEN each MUST still require `inspectableElement:*` and MUST still respond 403 — the history read MUST NOT have relaxed any of them

#### Scenario: The checker's signature is unchanged

- GIVEN `PermissionChecker.can` before and after this change
- WHEN its signature is compared
- THEN it MUST still take a role and a permission only — no user, capability, element or resource argument, and no asynchronous database read

### Requirement: Entry-Level Resource Scope for the Element-Keyed Review History Read

The scope table in _Resource Scope for Review History Reads_ MUST apply,
**unchanged and role for role**, to the element-keyed history read — with
its unit of visibility being the element review **entry** rather than the
whole session. Each caller MUST see exactly the entries belonging to
sessions their existing scope already reaches:

| Caller                                                                                                                                                  | Entries visible on element E                                                                                                                                               |
| ------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `MAINTENANCE_TECHNICIAN`                                                                                                                                | Only entries **they** recorded — and nothing else, regardless of assignment                                                                                                |
| `COMMUNITY_REPRESENTATIVE`                                                                                                                              | Every entry on E iff they hold an **active** representative assignment to E's community; otherwise only the entries **they** recorded, and nothing else                    |
| `MAINTENANCE_COMPANY_MANAGER`                                                                                                                           | Only entries whose session's frozen performing-company attribution equals their own company; nothing if their own company is absent; never an unattributed session's entry |
| `SYSTEM_ADMIN`                                                                                                                                          | Every entry on E, unconditionally                                                                                                                                          |
| `MANAGER` holding `VIEW_ALL_REVIEWS`                                                                                                                    | Every entry on E, identical to `SYSTEM_ADMIN`                                                                                                                              |
| `MANAGER` without the capability                                                                                                                        | Nothing                                                                                                                                                                    |
| (Previously: the representative row read "Every entry on E iff they hold an **active** representative assignment to E's community; otherwise nothing".) |

This table is exhaustive over `Role`. No sixth scope, no element-specific
exception and no narrower technician rule MUST be introduced, and no
existing scope MUST be widened or narrowed by this change beyond the
representative's own-entries relaxation above. Scope MUST be
evaluated in addition to, never instead of, the permission check.

Immediacy MUST hold exactly as at session level: a deactivated
representative assignment and a revoked `VIEW_ALL_REVIEWS` capability
MUST each take effect on the caller's **very next** request to this
endpoint, with no grace period and no cached grant. A technician's or
representative's own recorded entries MUST stay visible permanently,
unaffected by their assignment's deactivation, and that relaxation MUST
stay bounded to their own entries.

Rejection MUST disclose nothing beyond the caller's entitlement: the
outcomes are fixed by _Element Reachability Decides 404 Versus an Empty
History_ (owned by `review-history`), under which an element the caller
cannot reach is `404 INSPECTABLE_ELEMENT_NOT_FOUND`, identical in status,
code and message to an unknown element.

This grant applies to **reads** only and MUST confer nothing on the
review-session write surface or on the element-management write surface.

#### Scenario: The five scopes are proven side by side on one shared element

- GIVEN one element reviewed in `completed` sessions by two technicians of two different maintenance companies, in a community the caller relationships differ over
- WHEN a technician, a representative, a company manager, a `SYSTEM_ADMIN`, a granted `MANAGER` and an ungranted `MANAGER` each request that element's history
- THEN each MUST receive exactly its own scope's entries — the technician only their own, the company manager only their own company's, the representative all of them, the admin and granted manager all of them and identical to each other, and the ungranted manager a `404 INSPECTABLE_ELEMENT_NOT_FOUND`

#### Scenario: A technician never sees another technician's entry on a shared element

- GIVEN technicians U and W both recorded entries on the same element E in different `completed` sessions
- WHEN U requests E's history
- THEN only U's own entry MUST be returned, and W's MUST NOT appear in any form — not as a row, a count, a date or a redacted placeholder

#### Scenario: A company manager never sees another company's entry on a shared element

- GIVEN element E was reviewed in a session attributed to company X and in another attributed to company Y
- WHEN X's manager requests E's history
- THEN only the X-attributed entry MUST be returned, and Y's MUST NOT appear in any form

#### Scenario: A representative's element history is bounded by an active assignment

- GIVEN element E on community D, a representative actively assigned to community C only, and a representative whose assignment to D has just been deactivated, neither of whom recorded any entry on E
- WHEN each requests E's history
- THEN both MUST be refused indistinguishably from a nonexistent element, immediately and with no cached grant
  (Previously: no "recorded any entry on E" qualifier.)

#### Scenario: A deactivated representative keeps only their own entries on the element

- GIVEN representative R recorded an entry on element E of community C, technician W recorded another, and R's assignment to C has been deactivated
- WHEN R requests E's history
- THEN exactly R's own entry MUST be returned, and W's MUST NOT appear in any form

#### Scenario: Revoking the capability removes element history on the next request

- GIVEN a `MANAGER` holding `VIEW_ALL_REVIEWS` who has just read an element's full history
- WHEN the capability is revoked and the identical request is repeated on the same session cookie
- THEN the response MUST be `404 INSPECTABLE_ELEMENT_NOT_FOUND`, immediately and with no cached grant

#### Scenario: A technician's own entries survive their assignment's deactivation

- GIVEN technician U recorded an entry on element E of community C and can read E's history
- WHEN U's technician assignment to C is deactivated and the identical request is repeated
- THEN U's own entry MUST still be returned, and no entry recorded by anyone else MUST have become visible

#### Scenario: The company scope still fails closed on both sides

- GIVEN a `MAINTENANCE_COMPANY_MANAGER` whose own maintenance company is absent, and an element whose only entry belongs to a session carrying no performing-company attribution
- WHEN the first requests any element's history and every company manager requests the second element's history
- THEN the first MUST be refused with no repository read issued, and the unattributed entry MUST appear for no manager at all

#### Scenario: Scope is checked in addition to the permission, not instead of it

- GIVEN the element-keyed history endpoint after this change
- WHEN the order of its checks is verified
- THEN authentication MUST run first, the permission check second and rejectable with 403 before any scope resolution, and scope resolution third — and no scope MUST be able to substitute for the permission

#### Scenario: The write surfaces gain nothing

- GIVEN any of the five roles able to read an element's history
- WHEN each calls a review-session write endpoint and an element-management write endpoint
- THEN each response MUST be exactly what it was before this change, with no write performed

### Requirement: Company-Wide Review History Scope for a Maintenance Company Manager

A `MAINTENANCE_COMPANY_MANAGER` holding `reviewSession:read` MUST be
granted history visibility over exactly the `completed` review sessions
whose recorded performing company equals the caller's **own** maintenance
company — across every technician of that company and every community
they worked in — and over nothing else.

The grant MUST resolve from the session's **frozen performing-company
attribution** (recorded at performance time, owned by
`review-session-management`), never from the current
`maintenanceCompanyId` of the session's performer. A technician changing
employer MUST NOT move any past session between managers.

The scope's only conjuncts MUST be the caller's own company and the
session's `completed` status. No community assignment, no per-community
narrowing and no check on the performing technician's current employment
MUST be conjoined with it: a manager holds no community assignment, and
routing them through the community-assignment scope check would grant
them exactly nothing.

The scope MUST **fail closed on both sides**, because the failure mode of
a null company is a silent full-table read:

| Null case                                          | Required behaviour                                                                    |
| -------------------------------------------------- | ------------------------------------------------------------------------------------- |
| The caller's own maintenance company is absent     | The caller MUST see **nothing** — never everything                                    |
| A session carries no attributed performing company | It MUST appear in **no** manager's list and MUST NOT be readable by any manager by id |

Scope MUST be evaluated in addition to, never instead of, the
role/permission check, and MUST apply to every history endpoint — the
list and the by-id read alike. Rejection for an out-of-scope session MUST
NOT disclose that the session exists: it MUST reuse the same status,
error code and message as a nonexistent session.
(Previously: the "scope checked in addition to the permission" scenario
below used "a caller whose maintenance company is set but whose role
holds no `reviewSession:read`" as its witness. After this change every
real `Role` holds at least `reviewSession:read`, so no role can witness
that state through an HTTP request any more; the scenario is re-expressed
below as a unit-level, structurally-proven guarantee instead of an E2E
role witness. Everything else in this requirement is unchanged.)

#### Scenario: A manager sees their whole company's completed history

- GIVEN a `MAINTENANCE_COMPANY_MANAGER` of company X, and two technicians of X who completed sessions on two different communities
- WHEN the manager requests review history
- THEN the response MUST be 2xx and MUST contain every one of those completed sessions, regardless of performer or community

#### Scenario: Another company's sessions are never visible

- GIVEN a `completed` session S attributed to company Y, and a manager of company X
- WHEN the manager requests review history and then requests S by id
- THEN S MUST NOT appear in the list, and the by-id request MUST be refused indistinguishably from a nonexistent session

#### Scenario: Attribution survives the performer's transfer

- GIVEN a technician completed session S while employed by company X, and later transfers to company Y
- WHEN the manager of X and the manager of Y each request review history
- THEN S MUST still appear for X's manager and MUST NOT appear for Y's manager

#### Scenario: A manager with no maintenance company sees nothing

- GIVEN an authenticated `MAINTENANCE_COMPANY_MANAGER` whose own maintenance company is absent
- WHEN they request review history and request any real `completed` session by id
- THEN the list MUST be empty and the by-id request MUST be refused — the request MUST NOT degrade to an unscoped read

#### Scenario: A session with no attributed company is invisible to every manager

- GIVEN a `completed` session carrying no performing-company attribution
- WHEN every `MAINTENANCE_COMPANY_MANAGER` in the installation requests review history and requests that session by id
- THEN it MUST appear in no list and every by-id request MUST be refused

#### Scenario: The manager's scope requires no community assignment

- GIVEN a `MAINTENANCE_COMPANY_MANAGER` holding no community assignment of any kind, active or deactivated
- WHEN they request review history
- THEN their company's completed sessions MUST still be returned in full — the community-assignment scope check MUST NOT be applied to this caller

#### Scenario: Drafts stay out of the company scope

- GIVEN company X has one `draft` and one `completed` session
- WHEN X's manager requests review history and requests the draft by id
- THEN only the `completed` session MUST be listed and the draft's by-id request MUST be refused indistinguishably from a nonexistent session

#### Scenario: Scope is checked in addition to the permission, not instead of it (now structural, not role-witnessed)

- GIVEN every real `Role` now holds at least `reviewSession:read` after this change, so no role can witness "company set but no `reviewSession:read`" through an HTTP request any more
- WHEN the guarantee is verified
- THEN it MUST be proven structurally instead: a unit test on `PermissionsGuard`/`PermissionChecker.can` asserts the guard rejects with 403 whenever the checked permission is absent from the caller's `ROLE_PERMISSIONS` entry, evaluated **before** any scope resolution runs and independent of the caller's maintenance company; and `ROLE_PERMISSIONS`'s exhaustive `Record<Role, Permission[]>` shape makes an unmapped role a compile-time failure, so "holds a company but not the permission" cannot arise for any real role in the first place

### Requirement: Installation-Wide Review History Scope for a System Admin

A `SYSTEM_ADMIN` holding `reviewSession:read` MUST be granted history
visibility over **every** `completed` review session in the
installation — across every maintenance company, every community, every
technician and all time — with **no scope predicate of any kind**. This
is one of **two** ways a history scope can narrow nothing in this system
— the other being a `MANAGER` holding `VIEW_ALL_REVIEWS` (see
_Installation-Wide Review History Scope for a Manager Holding
VIEW_ALL_REVIEWS_) — and both MUST be treated as intended behaviour, not
as a missing filter. The admin's own grant differs from the manager's in
one respect only: it is unconditional on anything beyond the role, where
the manager's is additionally gated by the capability.

The grant MUST be unconditional on the actor beyond their role:

| Condition                                                                                          | Required behaviour                                                                                                                    |
| -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| The admin holds no community assignment, active or deactivated                                     | Irrelevant — the full result MUST still be returned; no community-assignment scope resolution MUST decide it                          |
| The admin has no maintenance company                                                               | Irrelevant — the full result MUST still be returned; there MUST be no fail-closed branch, because there is no scope to fail closed on |
| A session's community has been deactivated or soft-deleted                                         | The session MUST **still be visible**                                                                                                 |
| A session's maintenance company has been deactivated or soft-deleted                               | The session MUST **still be visible**                                                                                                 |
| A session carries no performing-company attribution                                                | The session MUST **still be visible**                                                                                                 |
| A session was performed by a user who has since transferred, been deactivated or been soft-deleted | The session MUST **still be visible**                                                                                                 |

That divergence from the technician, representative and company-manager
scopes — the three that still narrow, and still fail closed or fall away
on deactivated/deleted context — is deliberate and MUST NOT be
"corrected": those three scopes are operational; the admin's (and a
granted manager's) is a total system audit, and deleted or deactivated
context MUST NOT hide a compliance record from the auditor.

Scope MUST still be evaluated in addition to, never instead of, the
role/permission check: a `SYSTEM_ADMIN` MUST reach a history endpoint
only by holding `reviewSession:read`, and authentication MUST still be
evaluated before both. The `completed` status filter MUST still apply:
a `draft` MUST NOT be listed and MUST NOT be readable by id, for this
actor either.

This grant MUST apply to history **reads** only — the lists and the by-id
read alike — and MUST confer nothing on the review-session write surface.
(Previously: described as "the only history scope in the system that
narrows nothing" and diverging from "the other three scopes" — both now
false in the strict singular/exclusive sense, since a granted `MANAGER`
also narrows nothing. The requirement now names the admin's grant as one
of two unconditional-narrows-nothing scopes, differing from the manager's
only in that the admin's needs no capability; the divergence from the
three genuinely narrowing scopes — technician, representative, company
manager — is otherwise unchanged.)

#### Scenario: The admin sees every completed session in the installation

- GIVEN completed sessions attributed to two different maintenance companies, on two different communities, performed by different technicians
- WHEN a `SYSTEM_ADMIN` requests review history
- THEN the response MUST be 2xx and MUST contain every one of those sessions

#### Scenario: The admin's scope resolves from the role alone

- GIVEN a `SYSTEM_ADMIN` holding no community assignment of any kind and no maintenance company
- WHEN they request review history
- THEN every completed session MUST still be returned, and neither the community-assignment nor the company scope resolution MUST decide the result

#### Scenario: A deactivated community's sessions stay visible to the admin

- GIVEN a `completed` session on a community that has since been deactivated or soft-deleted
- WHEN a `SYSTEM_ADMIN` requests review history and requests that session by id
- THEN it MUST appear in the list and the by-id request MUST return its full recorded record

#### Scenario: A soft-deleted company's sessions stay visible to the admin

- GIVEN a `completed` session attributed to a maintenance company that has since been deactivated or soft-deleted, and separately a `completed` session carrying no attributed company at all
- WHEN a `SYSTEM_ADMIN` requests review history
- THEN both MUST appear — unlike in any manager's list, where the unattributed one appears nowhere

#### Scenario: The admin reads any completed session by id unconditionally

- GIVEN any `completed` session in the installation, performed by anyone, on any community, for any company
- WHEN a `SYSTEM_ADMIN` requests it by id
- THEN the request MUST succeed, with no scope condition evaluated against the actor

#### Scenario: Drafts and unknown ids still 404 for the admin

- GIVEN a `draft` session and a well-formed session identifier matching no session at all
- WHEN a `SYSTEM_ADMIN` requests each in turn through the history detail read
- THEN both responses MUST be `404 REVIEW_SESSION_NOT_FOUND` with identical status, error code and message

#### Scenario: The admin's grant differs from a granted manager's only in needing no capability

- GIVEN a `SYSTEM_ADMIN` and a `MANAGER` holding `VIEW_ALL_REVIEWS`, both requesting review history against the same installation
- WHEN both results are compared
- THEN they MUST be identical, and the only structural difference between the two grants MUST be that the admin's needs no capability check while the manager's does

#### Scenario: Scope is checked in addition to the permission, not instead of it

- GIVEN the admin history path after this change
- WHEN the guards on every history endpoint are inspected
- THEN each MUST still require a `reviewSession:*` permission, and the role MUST NOT substitute for it

#### Scenario: Unauthenticated caller is rejected before the role check

- GIVEN no valid session (no cookie, expired, or tampered token)
- WHEN the caller calls any history endpoint
- THEN the response MUST be 401, and the permission check MUST NOT execute

### Requirement: The Deferred Review Visibility Scopes Grant Nothing

**FR-008 closes with this change.** Its role-based visibility axis closed
with the fifth scope; its **per-element** half ships here, gated on
`reviewSession:read` and scoped by the same five rules applied at entry
level (see _The Element-Keyed Review History Read Is Gated on
reviewSession:read, Never on inspectableElement:read_ and _Entry-Level
Resource Scope for the Element-Keyed Review History Read_). What remains
deferred is only the other five `ManagerCapability` names ADR-011
Decision 2 lists (`MANAGE_COMMUNITIES`, `MANAGE_MAINTENANCE_COMPANIES`,
`MANAGE_CHECKLIST_CONTENT`, `MANAGE_INSPECTABLE_ELEMENTS`,
`MANAGE_ORGANIZATION_PROFILE`); none of them MUST be declared, gated or
anticipated by any permission, capability or role row. The
`ManagerCapability` enum MUST declare exactly one member,
`VIEW_ALL_REVIEWS`, and no capability other than that one MUST appear
anywhere in `apps/**` or `packages/**`.

Exactly **one** actor-unscoped "all sessions" history read MUST exist,
and exactly **one** actor-unscoped element-keyed history read MUST exist.
Both MUST be reachable from exactly **two** enumerable paths each: a
`SYSTEM_ADMIN` unconditionally, or a `MANAGER` for whom
`VIEW_ALL_REVIEWS` has resolved affirmatively. No third actor-unscoped
**history** read MUST be introduced, and no other role, and no ungranted
`MANAGER`, MUST reach either, on any route, under any circumstance. The
review-schedule read is not a history read and not a third such read: it
returns computed per-pair statuses and never a session or an entry, and
its installation-wide result is reachable from the same two actor paths
only. An element identifier MUST NOT be mistaken for an actor scope: it
narrows which entries are candidates and confers no visibility of its own.

A user's `maintenanceCompanyId` MUST affect history authorization
**only** through the `MAINTENANCE_COMPANY_MANAGER` scope defined in
_Company-Wide Review History Scope for a Maintenance Company Manager_, on
both read surfaces. It MUST have no effect on a
`MAINTENANCE_TECHNICIAN`'s, a `COMMUNITY_REPRESENTATIVE`'s, a
`SYSTEM_ADMIN`'s or a `MANAGER`'s history scope, and MUST grant no
permission to any role. Symmetrically, `managerCapabilities` MUST affect
authorization **only** through the `MANAGER` history scope and the
installation-wide scope of the review-schedule read, and MUST grant nothing
to any other role and nothing outside the review-history reads and the
review-schedule read.

No audit log of capability or role grants MUST ship: no table, no event,
no write. This matches ADR-011 Decision 5, under which role changes are
equally unaudited today.
(Previously: **per-element** history was listed alongside the five
remaining capability names as deferred, and exactly one actor-unscoped
read was allowed to exist. Per-element history now ships — the deferral
is narrowed, not deleted: it becomes a bound on what shipped, namely one
element-keyed read family, five scopes applied at entry level, no new
permission, no `ROLE_PERMISSIONS` change, and a second actor-unscoped
read reachable from exactly the same two actor paths as the first. This
change further narrows the capability sentences, which read "nothing
outside the review-history reads", to also allow the review-schedule read.
It also qualifies "No third actor-unscoped read" as "No third actor-unscoped
**history** read": the review-schedule read is installation-wide for the same
two actor paths but returns computed per-pair statuses, never a session or an
entry, so it is named explicitly as not being a history read.)

#### Scenario: MANAGER holds two permissions and, by default, no capability

- GIVEN `ROLE_PERMISSIONS` and a newly created `MANAGER` after this change
- WHEN the entry and the user record are read
- THEN the entry MUST equal exactly `['reviewSession:read', 'reviewSchedule:read']` and the user's `managerCapabilities` MUST be empty — a capability is never held until a `SYSTEM_ADMIN` grants it
  (Previously: the entry MUST equal exactly `['reviewSession:read']`.)

#### Scenario: Exactly one capability is declared

- GIVEN the `ManagerCapability` enum, the schema and the authorization code after this change
- WHEN they are searched for capability names
- THEN exactly one — `VIEW_ALL_REVIEWS` — MUST exist, and none of ADR-011's other five names MUST appear anywhere in `apps/**` or `packages/**`

#### Scenario: Each actor-unscoped history read is reachable from exactly two paths

- GIVEN every history read path after this change, session-level and element-keyed alike
- WHEN its scope is inspected
- THEN each MUST be scoped to a performer, a set of assigned communities, or one maintenance company — except exactly one installation-wide session read and exactly one installation-wide element-keyed read, each of which MUST be reachable only when the caller is a `SYSTEM_ADMIN`, or a `MANAGER` whose `VIEW_ALL_REVIEWS` capability has resolved affirmatively

#### Scenario: The schedule's installation-wide result is reachable from the same two paths

- GIVEN a `MAINTENANCE_TECHNICIAN`, a `COMMUNITY_REPRESENTATIVE`, a `MAINTENANCE_COMPANY_MANAGER` and a `MANAGER` holding no capability
- WHEN each requests the review schedule
- THEN none MUST receive a pair outside their own scope, the company manager MUST be refused with `403`, and the ungranted manager MUST receive an empty list

#### Scenario: No other role, and no ungranted manager, reaches an installation-wide result

- GIVEN a `MAINTENANCE_TECHNICIAN`, a `COMMUNITY_REPRESENTATIVE`, a `MAINTENANCE_COMPANY_MANAGER` and a `MANAGER` holding no capability
- WHEN each requests review history, requests by id a completed session outside their own scope, and requests the history of an element outside their own scope
- THEN none MUST receive anything outside their own scope, every such by-id session request MUST be refused indistinguishably from a nonexistent session, and every such element request MUST be refused indistinguishably from a nonexistent element

#### Scenario: An element identifier confers no visibility of its own

- GIVEN the element-keyed history authorization after this change
- WHEN it is inspected
- THEN the element identifier MUST narrow candidate entries only, and MUST NOT appear in any branch as the reason a caller is allowed to see an entry

#### Scenario: The company association still confers no history scope on a technician

- GIVEN a `MAINTENANCE_TECHNICIAN` whose maintenance company serves community C, who recorded no entry on element E of C and holds no active technician assignment to C
- WHEN they request review history, a completed session of C by id, and E's element history
- THEN no session of C MUST be returned, the by-id request MUST be refused, and the element request MUST be refused — their own company MUST NOT widen a technician's scope on either surface

#### Scenario: The performing roles still gain nothing else

- GIVEN the `MAINTENANCE_TECHNICIAN` and `COMMUNITY_REPRESENTATIVE` entries after this change
- WHEN they are read
- THEN they MUST contain only `reviewSession:*` members and `reviewSchedule:read` — no `user:*`, `community:*`, `maintenanceCompany:*`, `inspectableElement:*`, `checklistQuestion:*` or `reviewTemplate:*` permission
  (Previously: only `reviewSession:*` members, without `reviewSchedule:read`.)

#### Scenario: No capability or role grant is audited

- GIVEN the schema, the domain events and the write paths after this change
- WHEN they are inspected for an audit trail of capability or role grants
- THEN no audit table, audit event or audit write MUST exist

### Requirement: Permission and Scope Check on the Review Schedule Endpoint

The review-schedule read MUST be gated by the permission
`reviewSchedule:read`. `ROLE_PERMISSIONS` MUST grant it to `SYSTEM_ADMIN`,
`MANAGER`, `MAINTENANCE_TECHNICIAN` and `COMMUNITY_REPRESENTATIVE`, and MUST
NOT grant it to `MAINTENANCE_COMPANY_MANAGER`, who MUST be refused with
`403`. Holding `reviewSession:read` MUST NOT by itself admit the company
manager. Authentication MUST be evaluated
first (`401`), the role gate second, scope third, and no schedule data MUST
be read before the scope is resolved. A `MANAGER` MUST be admitted whether
or not they hold `VIEW_ALL_REVIEWS`, receiving an empty result without it
(see `review-schedule`). Resource scope for `COMMUNITY_REPRESENTATIVE` and
`MAINTENANCE_TECHNICIAN` MUST be their active community assignments, with no
performer-based or company-based widening. The capability MUST be resolved
freshly on every request and MUST fail closed: a capability that cannot be
affirmatively established (absent, or a soft-deleted user) yields an empty
scope, while a genuine infrastructure fault MUST surface as an error response
and MUST NOT be hidden as an empty result, consistently with _The Capability
Is Resolved Fresh Per Request and Fails Closed_. No new `ManagerCapability`
member MUST be declared, and the endpoint MUST confer no write access on any
role.

#### Scenario: Company manager is refused although it holds reviewSession:read

- GIVEN a `MAINTENANCE_COMPANY_MANAGER`, who may read review history
- WHEN they call the schedule endpoint
- THEN the response MUST be `403`

#### Scenario: The permission is granted to exactly four roles

- GIVEN `ROLE_PERMISSIONS` after this change
- WHEN the entries are read
- THEN `reviewSchedule:read` MUST appear in the `SYSTEM_ADMIN`, `MANAGER`, `MAINTENANCE_TECHNICIAN` and `COMMUNITY_REPRESENTATIVE` entries and in no other entry

#### Scenario: Four roles are admitted

- GIVEN a `SYSTEM_ADMIN`, a `MANAGER`, a `MAINTENANCE_TECHNICIAN` and a `COMMUNITY_REPRESENTATIVE`
- WHEN each calls the schedule endpoint
- THEN none receives `401` or `403`

#### Scenario: Authentication precedes authorization

- GIVEN no valid session
- WHEN the schedule endpoint is called
- THEN the response MUST be `401` and neither the role gate nor the capability resolution MUST execute

#### Scenario: Scope fails closed before any data read

- GIVEN a `MANAGER` whose capability is absent, or whose user record has been soft-deleted
- WHEN they call the schedule endpoint
- THEN the result MUST be empty and no schedule data MUST have been read

#### Scenario: An infrastructure fault surfaces as an error

- GIVEN a `MANAGER` and a genuine infrastructure fault while the capability is resolved (a database connection error, for example)
- WHEN they call the schedule endpoint
- THEN the response MUST be an error response, not a success with an empty list, and no schedule data MUST have been read

#### Scenario: The endpoint widens nothing

- GIVEN a `MANAGER` holding `VIEW_ALL_REVIEWS`
- WHEN they call any administrative endpoint or review-session write endpoint
- THEN every response MUST be `403`, and `ManagerCapability` MUST still declare exactly one member, `VIEW_ALL_REVIEWS`
