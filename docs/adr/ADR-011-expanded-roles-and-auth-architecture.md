# ADR-011: Expanded User Roles and Authentication/Authorization Architecture

## Status

Accepted — Supersedes [ADR-005](ADR-005-authorization-model-scoped-rbac.md)

## Context

ADR-005 defined three roles (`ADMIN`, `COMMUNITY_REPRESENTATIVE`,
`MAINTENANCE_TECHNICIAN`) with resource-scope resolution, but no
permission granularity within a role. Further requirements gathering
revealed richer real-world structure:

- The property management company side has two distinct trust levels: a
  system administrator with unrestricted access, and managers whose exact
  capabilities should be configurable per person based on trust/training.
- The maintenance company side has two distinct roles: a company manager
  (onboards/disables their own technicians, sees all their company's
  review history) and a plain technician (performs reviews, sees only
  their own).
- Whether to build a fully granular (resource × action) permission system
  was explicitly raised, since it would let a `SYSTEM_ADMIN` calibrate
  exactly what each manager can do — at the cost of meaningfully more
  implementation effort.
- The app handles personal data of residents and technicians (GDPR-
  relevant, Spain/EU) — authentication/authorization needs deliberate
  security choices, not defaults.

## Decision

### 1. Expanded role enum

`SYSTEM_ADMIN | MANAGER | MAINTENANCE_COMPANY_MANAGER |
MAINTENANCE_TECHNICIAN | COMMUNITY_REPRESENTATIVE`, replacing ADR-005's
`ADMIN | COMMUNITY_REPRESENTATIVE | MAINTENANCE_TECHNICIAN`.

- **`SYSTEM_ADMIN`**: unrestricted, global scope, can manage all users of
  every role.
- **`MANAGER`**: property management company employee with a small, named
  set of capability flags (below) — not full user management.
- **`MAINTENANCE_COMPANY_MANAGER`**: scoped to their `maintenanceCompanyId`.
  CRUD on that company's `MAINTENANCE_TECHNICIAN` users (onboarding/
  disabling — disabling is `deletedAt` per ADR-010, never a hard delete of
  a technician who has performed reviews). Read access to every
  `ReviewSession` performed by any technician of their company.
- **`MAINTENANCE_TECHNICIAN`**: scoped to their `maintenanceCompanyId` for
  company membership; _performing_ reviews is scoped per-technician via a
  direct `(communityId, userId)` assignment (**corrected 2026-09-08** — see
  the addendum below; not a company-wide assignment inherited from
  `maintenanceCompanyId`) — but review **visibility** is narrower: only
  sessions where `performedById = self`. No CRUD on other users.
- **`COMMUNITY_REPRESENTATIVE`**: unchanged from ADR-005 — full access to
  their own community's data, performs quarterly reviews.

### 2. MANAGER capability flags — small named set, not a full permission matrix

`User.managerCapabilities?: ManagerCapability[]` (meaningful only when
`role = MANAGER`), a fixed, small, code-level enum:

- `MANAGE_COMMUNITIES` (FR-001)
- `MANAGE_MAINTENANCE_COMPANIES` (FR-002)
- `MANAGE_CHECKLIST_CONTENT` (FR-005 pool + FR-005b templates, bundled —
  not split further)
- `MANAGE_INSPECTABLE_ELEMENTS` (FR-004, admin side)
- `VIEW_ALL_REVIEWS` (FR-008 across every community)
- `MANAGE_ORGANIZATION_PROFILE` (FR-013, added by
  [ADR-012](ADR-012-property-management-company-profile-entity.md) — the
  property management company's own corporate profile used on reports)

Deliberately **excludes** user management (FR-003) from the assignable
set — creating/modifying other users' access stays `SYSTEM_ADMIN`-only,
since it's privilege-escalation-sensitive, not data-management.

### 3. Authorization architecture — isolate the permission decision

Every authorization check goes through a single application-layer port,
`PermissionChecker`, invoked via a permission-named guard/decorator (e.g.
`@RequirePermission('checklistQuestion:write')`) — never a scattered
`if (user.role === X)` check in a controller. Today `PermissionChecker`
resolves permissions from a static role→permission lookup table plus the
`managerCapabilities` flags above (**superseded 2026-09-15** — see the
addendum below: the capability is resolved by a separate Layer 2 port,
`ManagerCapabilityChecker`). The single port keeps a fully dynamic, DB-backed
permission system reachable later as an internal swap behind the same
port, without touching any controller or use case. Resource **scope**
(which communities/companies, and for reviews, which actor) stays a
separate, composable check layered on top, per ADR-005's original
scope-resolution model.

### 4. Authentication

JWT access token (short-lived, ~15 min) + rotating refresh token, via
NestJS + Passport (`passport-jwt`). Password hashing: **argon2id** (not
bcrypt) — stronger against GPU/ASIC cracking, current OWASP
recommendation. Refresh tokens: httpOnly + Secure + SameSite cookie for
the web client; OS-level secure storage (Keychain/Keystore via React
Native, `safeStorage` via Electron) for mobile/desktop — never plain
`localStorage`. Login endpoint rate-limited (`@nestjs/throttler`) against
brute force.

### 5. Sensitive-data follow-ups (not blocking the walking skeleton)

Audit logging of authentication events and `SYSTEM_ADMIN`/`MANAGER`
writes; MFA for `SYSTEM_ADMIN` accounts specifically. Tracked as future
FRs, not designed here.

## Consequences

- Role enum grows from 3 to 5 values; every existing ADR-005/domain-model
  reference to the old roles is updated in this pass.
- `MAINTENANCE_TECHNICIAN` review visibility is now narrower than ADR-005
  originally implied (own sessions only) — `MAINTENANCE_COMPANY_MANAGER`
  is the one with company-wide visibility.
- The `PermissionChecker` port adds one layer of indirection today for a
  flexibility need that doesn't fully exist yet — a deliberate, low-cost
  hook for Progressive Scalability, not speculative over-engineering,
  since swapping the underlying rule source later costs nothing at the
  call sites.
- argon2id and rotating refresh tokens are more setup than bcrypt plus a
  single long-lived JWT, justified by the data being personal data of
  residents/technicians under GDPR.

## Addendum (2026-08-21): `auth-minimal-skeleton` walking-skeleton deviations

The `auth-minimal-skeleton` change (ADR-006 walking skeleton) implemented
the first end-to-end login/logout slice against this ADR. It deliberately
deviates from Decision 4 (Authentication) in three ways, each scoped to
this slice and reversible without a rewrite. This addendum documents the
deviations and their rationale; it does not revise the decision above —
Passport, refresh-token rotation, and rate limiting remain the target
shape.

1. **`@nestjs/jwt` used directly, without Passport (`passport-jwt` /
   `@nestjs/passport`).** The login guard is a single `AuthenticatedGuard`
   class behind a `TokenIssuer` port (`sign`/`verify`), not a Passport
   strategy. Passport would add four dependencies and a custom cookie
   extractor to answer one boolean ("is this cookie a valid, non-revoked
   token?"). Reversible: swapping `AuthenticatedGuard`'s body for
   `AuthGuard('jwt')` later touches no controller, no `@Public()`
   decorator, and no use case — the port boundary absorbs the change.

2. **A single non-rotating access token (2h expiry) instead of the
   access+refresh rotation described in Decision 4.** No refresh token
   exists yet, so a 15-minute expiry (as originally specified) would mean
   constant manual re-login with nothing to silently renew the session;
   2 hours bounds a non-revocable-by-expiry token to roughly one working
   session instead. The token is still delivered via an httpOnly cookie
   (`sf_access_token`), matching Decision 4's eventual delivery mechanism
   for the web client — adding a refresh endpoint later extends this
   cookie-based flow rather than replacing it. Logout revokes the current
   token explicitly via a minimal server-side deny-list (`RevokedToken`
   table keyed on the token's `jti`), so at least explicit logout is not
   purely wall-clock-bound.

3. **No rate limiting (`@nestjs/throttler`) on the login endpoint yet.**
   Decision 4 calls for it; this slice ships without it. This is an
   accepted, time-boxed brute-force exposure window on `POST /auth/login`,
   revisited alongside the refresh-token slice rather than blocking this
   walking skeleton on it.

For completeness, not as a deviation: this slice implements a single
authenticated-yes/no guard with none of this ADR's five-role scoped RBAC
model (`SYSTEM_ADMIN`/`MANAGER`/etc.) or `PermissionChecker` port yet.
That is not a deviation from this ADR's authentication decision — it is
the walking-skeleton scoping principle from ADR-006's addendum, and
authorization is added per-entity in later slices as they need it.

## Addendum (2026-08-22): `user-management-roles` walking-skeleton deviations

The `user-management-roles` change (ADR-006 walking skeleton) implemented
the first `SYSTEM_ADMIN`-only slice of user management and authorization
against this ADR's Decisions 1, 3, and 4. It confirms two deliberate,
scoped deviations already implied by Decision 4's addendum above, and
extends them with the design decisions made for this slice.

1. **Role staleness in the access token is accepted, not closed, in this
   slice.** `role` is signed into the access token at login and returned
   as-is by `GET /auth/me` — the token is not re-verified against the
   database on every request. If a `SYSTEM_ADMIN` changes another user's
   role via `PATCH /users/:id`, that user's already-issued token keeps
   authorizing on the OLD role until it expires (bounded by the
   `auth-minimal-skeleton` addendum's 2h access-token lifetime) or the
   user logs out. This is the same tradeoff the `auth-minimal-skeleton`
   addendum already accepted for revocation (no `TokenDenylist` /
   `userId` index for bulk invalidation) — extended here to cover role
   changes, not only logout. **Rejected**: reusing `TokenDenylist` to
   force re-authentication on every role change (no `userId` column to
   bulk-invalidate by user, same gap already documented above); a new
   per-user invalidation epoch (`User.sessionsValidFrom`). Both are
   deferred, tracked as the same follow-up: introduce the epoch alongside
   refresh tokens, at which point role changes can invalidate the
   affected user's active sessions without a new mechanism.

2. **Four of the five declared roles (`MANAGER`,
   `MAINTENANCE_COMPANY_MANAGER`, `MAINTENANCE_TECHNICIAN`,
   `COMMUNITY_REPRESENTATIVE`) are declared in the `Role` enum and the
   `PermissionChecker`'s rule table, but carry zero operational
   permissions in this slice.** `ROLE_PERMISSIONS: Record<Role,
Permission[]>` maps each of the four to `[]` explicitly — not omitted,
   not defaulted, not inferred — so the exhaustive `Record` type forces
   every future permission or role addition to reconsider each one
   instead of silently forgetting it. Only `SYSTEM_ADMIN` can reach
   `POST/GET/PATCH/DELETE /users` in this slice; the other four roles
   authenticate successfully (login and `/auth/me` work for any role) but
   are authorized for nothing beyond that. Decision 2's `MANAGER`
   capability-flag model (`managerCapabilities`) and the scoped CRUD
   described for `MAINTENANCE_COMPANY_MANAGER` are **not implemented
   yet** — this slice only proves the guard/checker seam end-to-end for
   one role, per the ADR-006 walking-skeleton scoping principle. Each
   inert role becomes operational in its own later slice, adding entries
   to `ROLE_PERMISSIONS` rather than changing the authorization
   architecture itself.

## Addendum (2026-09-08): `review-session` — Decision 3 made concrete, two roles made operational

The `review-session` change (FR-007) is the first slice to implement
Decision 3's "separate, composable check layered on top" of
`PermissionChecker` as a concrete mechanism, and the first to give
`MAINTENANCE_TECHNICIAN` and `COMMUNITY_REPRESENTATIVE` real, non-empty
permissions — both had mapped to `[]` in `ROLE_PERMISSIONS` since the
`user-management-roles` addendum above. This addendum records the shape
that shipped and corrects Decision 1's own stale text (now fixed in
place). Full rationale and alternatives:
`openspec/changes/archive/2026-09-08-review-session/design.md` Decisions
4-6, and `docs/architecture/domain-model-inspections.md`'s
"Community-to-technician scope" section.

1. **Resource scope is three composable layers, none of them inside
   `PermissionChecker`.**

   ```
   Layer 1  role → permission        PermissionsGuard + @RequirePermission   (unchanged, per Decision 3)
   Layer 2  user → community          CommunityScopeChecker port             (new, shared/application/authorization)
   Layer 3  user → this session       SessionAccess application service      (new, review-session module-local)
   ```

   `CommunityScopeChecker.isAssignedTo(userId, role, communityId):
Promise<boolean>`
   (`shared/application/authorization/community-scope.checker.port.ts`) is
   the reusable Layer 2 primitive Decision 3 promised but did not design:
   any future resource that needs "is this user actively assigned to this
   community" gets it for free, without widening `PermissionChecker.can()`
   into a resource-aware check (the alternative Decision 3 explicitly
   rejected). Its one adapter (`AssignmentCommunityScopeChecker`, in
   `modules/community/infrastructure/authorization/`) dispatches on role —
   only `MAINTENANCE_TECHNICIAN` and `COMMUNITY_REPRESENTATIVE` resolve to
   a real lookup; every other role is fail-closed `false` via an
   exhaustive `switch`.

   Layer 3 (`SessionAccess`, in
   `modules/review-session/application/services/session-access.service.ts`)
   is module-local, not reusable — it is the one place a `sessionId`
   becomes an aggregate, and it composes Layer 2 underneath it.
   `ReviewSessionRepository` was deliberately not given a bare
   `findById(id)`, so no use case can accidentally skip the scope check by
   calling around `SessionAccess`.

2. **`MAINTENANCE_TECHNICIAN` and `COMMUNITY_REPRESENTATIVE` become
   operational, identically.** `ROLE_PERMISSIONS`
   (`modules/auth/infrastructure/authorization/role-permission.checker.ts`)
   maps both roles to the same five permissions —
   `reviewSession:create/read/perform/complete/discard` — and nothing
   else. Holding one of these permissions grants nothing on a specific
   community without also passing the Layer 2 scope check;
   `PermissionChecker` and `CommunityScopeChecker` are deliberately two
   separate, AND-ed gates, not one merged check. `MANAGER` and
   `MAINTENANCE_COMPANY_MANAGER` remain fully inert (`[]`), unchanged by
   this slice.

3. **Correction to Decision 1: no `CommunityMaintenanceAssignment`.**
   Decision 1's `MAINTENANCE_TECHNICIAN` bullet originally described scope
   as "which communities their company is assigned to, per ADR-005's
   `CommunityMaintenanceAssignment` scoping" — that entity was **never
   built**. It does not exist in the shipped schema or codebase, and never
   has. The real, shipped mechanism is a direct per-technician
   `(communityId, userId)` assignment:
   ```prisma
   model CommunityTechnician {
     id            String    @id @db.Uuid
     communityId   String    @db.Uuid
     userId        String    @db.Uuid
     deactivatedAt DateTime? // NULL = active
     @@unique([communityId, userId])
   }
   ```
   exposed through `CommunityTechnicianRepository`, with
   `COMMUNITY_REPRESENTATIVE` mirroring it exactly via the sibling
   `CommunityRepresentative`/`CommunityRepresentativeRepository` pair.
   There is **no** company-to-community assignment at all: a technician's
   scope is the set of communities _that technician_ is individually
   assigned to, never inherited from their `MaintenanceCompany`.
   `CommunityScopeChecker.isAssignedTo` reuses the same
   `findByCommunityAndUser` lookup at request time, returning `true` iff a
   row exists with `deactivatedAt === null` — so deactivating an
   assignment removes access on the very next request, with no cache to
   invalidate. Decision 1's bullet above is corrected in place to match.

## Addendum (2026-09-09): review-history-company-scope — a third scope-resolution path, and the first MAINTENANCE_COMPANY_MANAGER permission

The `review-history-company-scope` change (FR-008, third slice) is the
first to give `MAINTENANCE_COMPANY_MANAGER` an operational permission, and
the first to add a scope-resolution path to the review-session module that
is not `CommunityScopeChecker`. Full rationale: `openspec/changes/archive/`
(once archived) `review-history-company-scope/design.md`, Decisions 3-9.

1. **Layer 2 now has two ports, not one.** Extend the shipped three-layer
   table from the 2026-09-08 addendum above:

   ```
   Layer 2  user → community          CommunityScopeChecker port   (community module adapter)
   Layer 2  user → own company        CompanyScopeChecker port     (users module adapter)
   ```

   `CompanyScopeChecker.resolveCompanyScope(userId, role): Promise<string |
null>` (`shared/application/authorization/company-scope.checker.port.ts`)
   is a sibling to `CommunityScopeChecker`, not a third branch of it — both
   are fail-closed, exhaustive on `Role`, and re-read per request with no
   cache. A `MAINTENANCE_COMPANY_MANAGER` resolves through the second and
   **never** through the first: routing them through `CommunityScopeChecker`
   would grant them exactly nothing, since they hold no community
   assignment. Its one adapter (`UserCompanyScopeChecker`, in
   `modules/users/infrastructure/authorization/`) dispatches on role —
   only `MAINTENANCE_COMPANY_MANAGER` ever resolves a non-null company;
   every other role is fail-closed `null` via an exhaustive `switch`, and
   the lookup excludes soft-deleted users (ADR-010).

2. **The review-session module has multiple access services and, now,
   three scope-resolution paths** — the deferred-twice record (proposal
   `review-session-company-scope`, then `review-history`, now settled
   here). `SessionAccessService` (write, performer-only, any status) and
   `ReviewHistoryAccessService` (read, completed-only, three scopes:
   performer, community, company) are siblings, a departure from
   `review-session`'s own design Decision 4's "one door" phrasing. The
   invariant that phrasing existed to protect is preserved **by the port,
   not by the service count**: `ReviewSessionRepository` still exposes no
   identifier-only read; all six history methods and `findByIdForPerformer`
   carry a performer, community or company scope as a required parameter.

3. **`MAINTENANCE_COMPANY_MANAGER` becomes operational** — `ROLE_PERMISSIONS`
   maps it to `['reviewSession:read']`, its first non-empty entry since the
   2026-08-22 addendum declared all four non-admin roles inert, and it
   delivers this ADR's Decision 1 promise of _"read access to every
   `ReviewSession` performed by any technician of their company"_. `MANAGER`
   stays `[]`; `SYSTEM_ADMIN` still holds no `reviewSession:*`; Decision 1's
   other two `MAINTENANCE_COMPANY_MANAGER` powers (scoped technician CRUD,
   onboarding/disabling) and Decision 2's `ManagerCapability` mechanism
   remain unbuilt.

4. **Attribution is frozen, not derived** — `ReviewSession.performedByCompanyId`
   snapshots the performer's maintenance company at creation, written once,
   with no update path. Decision 1's phrase _"performed by any technician of
   their company"_ is therefore implemented as _"performed **on behalf of**
   their company"_: a technician who transfers does not move their past
   reviews to the new company, nor lose them from the old one. Backfill of
   pre-existing rows is best-effort from current employment at migration
   time — stated, accepted limitation, not a mechanism this ADR promises to
   correct later.

5. **Rejected, with the reason**: adding `maintenanceCompanyId` to the
   access token. A per-request database read costs one indexed lookup and
   matches how `role`'s own staleness is already accepted; a token claim
   would instead make the token a bearer of tenant scope with no revocation
   path shorter than its full lifetime, crossing a customer boundary rather
   than merely widening which endpoints one authorized session reaches. This
   is a **deliberate divergence** from how `role` is handled (accepted as
   stale in the 2026-08-22 addendum above) — a future reader MUST NOT
   "harmonize" the two without re-deciding the company case on its own
   merits.

## Addendum (2026-09-15): review-history-manager-capability — Decision 2's first implementation, and Decision 3's text superseded

The `review-history-manager-capability` change (FR-008, fifth and last
role-based visibility slice) is the first to implement any
`ManagerCapability` member and the first to give `MANAGER` a permission of
its own. Full rationale: `openspec/changes/archive/`
(once archived) `review-history-manager-capability/design.md`, Decisions
1-7.

1. **One declared member, not six.** Decision 2's enum names six
   capabilities; this slice declares and implements exactly one —
   `VIEW_ALL_REVIEWS` — as a Prisma enum with a single label, plus
   `User.managerCapabilities ManagerCapability[] @default([])`. The other
   five (`MANAGE_COMMUNITIES`, `MANAGE_MAINTENANCE_COMPANIES`,
   `MANAGE_CHECKLIST_CONTENT`, `MANAGE_INSPECTABLE_ELEMENTS`,
   `MANAGE_ORGANIZATION_PROFILE`) remain undeclared until their own
   slices (ADR-006) — the enum's shape is Decision 2's, its population is
   each slice's own.

2. **Decision 3's text is superseded, not merely extended.** Decision 3
   says `PermissionChecker` "resolves permissions from a static
   role→permission lookup table **plus the `managerCapabilities` flags
   above**" — implying capability-awareness inside `PermissionChecker`
   itself. That is not the shape this slice ships, and the sentence is
   corrected here rather than left to silently disagree with the code:
   `PermissionChecker.can(role, permission)` stays a pure, synchronous,
   static-table lookup — no user argument, no capability parameter, no
   database read, unchanged by this slice. The capability is instead
   resolved by a **separate Layer 2 port**,
   `ManagerCapabilityChecker.hasManagerCapability(userId, role,
capability): Promise<boolean>`
   (`shared/application/authorization/manager-capability.checker.port.ts`),
   a sibling of `CompanyScopeChecker` and `CommunityScopeChecker` from the
   2026-09-08/2026-09-09 addenda above — fail-closed, exhaustive on
   `Role`, re-read per request, no cache. `ReviewHistoryAccessService`
   consults it directly in its `MANAGER` branch; `PermissionChecker` never
   sees it. This is the authoritative, current text: any future reader
   who finds Decision 3's original sentence should treat _this_ addendum
   as controlling for the capability-resolution shape.

3. **Why a boolean return, parameterized by the capability — not a list.**
   Decision 2's signature is a list (`ManagerCapability[]`); the checker
   returns a boolean instead, taking the capability as a parameter:
   `hasManagerCapability(userId, role, 'VIEW_ALL_REVIEWS')`. An empty
   array is truthy in JavaScript, so a caller who wrote `if (caps)`
   instead of `if (caps.includes(X))` would fail **open** — exactly the
   risk this slice names as its top one (an inert role becoming the
   largest unscoped reader in the system). The boolean return closes that
   failure direction structurally; ADR-011's array _shape_ is preserved by
   the `capability` **parameter**, not by the return type — each future
   capability is a new enum member and a new argument, never a second
   checker or a signature change.

4. **`MANAGER` becomes operational — one permission, capability-gated
   scope.** `ROLE_PERMISSIONS.MANAGER` becomes `['reviewSession:read']`,
   the role's first permission of any family since the 2026-08-22
   addendum declared it inert. Holding the permission grants **nothing**
   by itself: `ReviewHistoryAccessService`'s `MANAGER` branch resolves the
   capability first and returns `[]`/`null` before any repository call
   when it is absent, reusing `SYSTEM_ADMIN`'s unscoped
   `findCompletedAcrossInstallation` /
   `findCompletedByIdAcrossInstallation` pair verbatim when it is present
   — no new repository method, no new route. **Accepted, named
   consequence**: the same unconditional Layer 1 grant also widens two
   `GET` routes owned by `review-session-management` —
   `GET /review-sessions` and `GET /review-sessions/:sessionId` — from
   `403` to `200 []`/`404` for every `MANAGER`, granted or not, since
   neither route consults the capability. This is new read access nobody
   decided on before this slice's proposal; it is recorded here rather
   than silently absorbed into "the capability changes nothing outside
   review-history."

5. **Resolved fresh from the database, never the JWT.** Following the
   2026-09-09 addendum's reasoning for `maintenanceCompanyId` (and
   applying it at least as strongly to a security grant): the capability
   is read from the persisted `User` row on every request through
   `USER_REPOSITORY.findById`, which applies ADR-010's `deletedAt: null`
   filter for free. `Actor` gains no field. A revoke takes effect on the
   very next request, with no re-login and no grace period.

6. **Granting is edit-only, and clearing is stricter than
   `maintenanceCompanyId`'s.** `PATCH /users/:id` accepts an optional
   `managerCapabilities`; `POST /users` and `createUserSchema` do not, so
   a newly created `MANAGER` is always inert by construction. Unlike a
   stale `maintenanceCompanyId` (left untouched on a role change away from
   a maintenance role, per the 2026-09-08 addendum), a role change away
   from `MANAGER` **clears** `managerCapabilities` — a company is an
   identity fact the role requires; a capability is a privilege nobody
   re-consented to. No `user:grantCapability` permission exists: granting
   reuses the existing `user:update` gate, since no second trust tier
   holds `user:update` without capability-grant rights.

7. **No audit trail ships.** Consistent with Decision 5's already-deferred
   audit logging of `SYSTEM_ADMIN`/`MANAGER` writes — role changes are
   equally unaudited today, so this is existing precedent, not a new gap.

## Addendum (2026-10-06): `auth-live-user-check` — the guard re-reads the user on every request

This addendum supersedes item 1 of the 2026-08-22 addendum (role staleness
accepted) and the staleness note in the 2026-09-09 addendum (item 5, `role`
"accepted as stale"). Both described a behavior that no longer holds.

1. **`AuthenticatedGuard` now looks the user up by `payload.sub` on every
   authenticated request**, after signature verification and the denylist
   check, inside the same fail-closed `try/catch`. A missing or
   soft-deleted user, or a lookup that throws, is answered with a bare
   `401`, indistinguishable from an invalid token. `request.user` is built
   field by field (`sub`, `jti`, `exp` from the token; `email`, `role` from
   the stored user), never the entity, so `passwordHash` cannot leak.
2. **Existence, `role` and `email` are now live.** Deleting a user, changing
   their role or changing their email takes effect on their very next
   request, without waiting for the token to expire. The `role` and `email`
   JWT claims remain in the token but are advisory only.
3. **Rationale.** The guard already performs one database read per request
   (the denylist), so one more primary-key read is marginal, and it closes
   the staleness this ADR previously accepted without adding a new
   mechanism.
4. **Residual.** A request already in flight when the user is deleted still
   completes. A deleted user's own `POST /auth/logout` is answered with
   `401`.
5. **Deferred, unchanged.** The per-user invalidation epoch and refresh
   tokens (see item 1 of the 2026-08-22 addendum), a lookup cache,
   de-duplicating the capability checker's own read, dropping the token claims, and a live UI
   role refresh.
6. **Open question (web): a stale in-flight 401 after a re-login.** The web
   `AuthProvider` ends the session on any data-call `401` whenever a user is
   set. A request sent before a re-login that only returns `401` after the
   new login would therefore end the new, valid session. Likelihood is low,
   so it is deferred per ADR-006. A possible fix is a session epoch captured
   when the request starts and checked in the handler. Related: no single
   automated test covers the mid-session `401` followed by the redirect to
   `/login`; the halves are tested separately and the whole flow was
   browser-verified.

   **Resolved by `stale-401-session-guard` (TD-25).** `apiFetch` captures a
   session epoch when a request starts and skips the unauthorized handler if
   it has advanced; the caller still receives `ApiError(401)`.
   `AuthProvider` advances the epoch right after a successful login response
   (before the user is set), at the start of `logout()`, and when the
   handler ends a session; the mount-time `/auth/me` restore does not. The
   whole flow (mid-session `401`, redirect to `/login`, session-ended
   notice) is covered by `apps/web/src/auth/session-ended-flow.test.tsx`.

## Addendum (2026-10-07): `login-rate-limit` — Decision 4's rate limiting made concrete

`POST /auth/login` is now rate-limited per client IP with `@nestjs/throttler`
(pinned to `6.4.0`, the first 6.x whose peer range includes Nest 11). Only
the login handler carries the guard; no other endpoint is throttled. Defaults
are 10 attempts per 15 minutes, configurable through
`LOGIN_RATE_LIMIT_MAX_ATTEMPTS` and `LOGIN_RATE_LIMIT_WINDOW_SECONDS`. Every
attempt counts, successful or not, and an over-limit attempt gets `429` with
`Retry-After` before the body or credentials are evaluated. Counters live in
memory (single instance, ADR-001). The client IP is the socket address unless
`TRUST_PROXY=true`, which trusts exactly one proxy hop. The web login form
shows its own message on a `429`, with no countdown.

Open questions, deliberately not implemented in this slice (ADR-006):

1. **Deployment topology.** Whether production runs behind a proxy decides
   the `TRUST_PROXY` value. This does not block the change.
2. **Number of proxy hops.** With a CDN in front of a proxy (two hops),
   `TRUST_PROXY=true` resolves the CDN address, so all clients share one
   bucket; a numeric hop count may be needed. Conversely, `TRUST_PROXY=true`
   with no proxy lets a client spoof its key with a single `X-Forwarded-For`.
3. **IPv6 clients** can rotate the low 64 bits to get fresh buckets; keying on
   the `/64` prefix may be needed later.
4. **Restarts.** In-memory counters reset on every restart or redeploy.

## Addendum (2026-10-08): `representative-retained-access` — a representative keeps their own performed sessions

A `COMMUNITY_REPRESENTATIVE` can open and sign a session, so they can end up
as the performer of a completed session on a community they are no longer
assigned to. Before this change, deactivating the assignment hid that work
from them. The read scope for the role is now **actively assigned
communities, plus the completed sessions the representative performed
themselves**, re-read per request. The same rule covers the list, the
by-id read, the per-element history (own entries only when the element's
community is not assigned) and the review document, which follows the
review-history scope.

The rule is a read rule only. Writes keep requiring an active assignment:
opening a session without an active assignment is still refused (`403`, as
before), and `SessionAccessService` is unchanged. The scope cannot widen
beyond "assigned communities plus own", because
`ReviewHistoryAccessService` composes two reads that already exist and are
already integration-tested (`findCompleted…InCommunities` and the
technician's `findCompleted…ForPerformer`). No port method, adapter or
schema changed; the price is one extra query per representative request.

Deferred (ADR-006): the field-flow link from the session page to the review
document (FR-010) is not part of this change. It shipped later (EN-245, #539).

## Addendum (2026-10-12): `login-rate-limit-hardening` (PRs 1/4 and 3/4) — hop-count `TRUST_PROXY`, IPv6 `/64` client key and persistent counters

Answers open questions 2, 3 and 4 of the 2026-10-07 addendum.

**Open question 2 (proxy hops).** `TRUST_PROXY` now accepts a positive integer
N in addition to `true` (one hop) and off (unset, empty or `false`). Express
resolves `req.ip` as the address N hops back from the socket address, so
entries a client prepends to `X-Forwarded-For` cannot choose its key. Any
other value (`0`, negatives, non-integers, `loopback`, CIDR lists, `TRUE`,
padded values) throws at boot, so a typo fails fast instead of silently
sharing or spoofing keys. The default stays off; no production value is
assumed.

| Topology               | `TRUST_PROXY`                                                                      |
| ---------------------- | ---------------------------------------------------------------------------------- |
| No proxy               | unset (off)                                                                        |
| One reverse proxy      | `true` or `1`                                                                      |
| CDN plus reverse proxy | `2`                                                                                |
| PaaS (e.g. Vercel)     | confirm the platform's documented forwarding hops first; no value is asserted here |

**Open question 3 (IPv6).** The login throttle key is now derived from
`req.ip` by `toClientKey`: IPv4 as is, IPv4-mapped IPv6 (`::ffff:a.b.c.d`) as
its IPv4, any other IPv6 as its canonical `/64` prefix (zone ids stripped),
and a missing or unparsable address as one shared `unresolved` key so the
request is still counted and never errors. A `LoginThrottlerGuard` subclass
of `ThrottlerGuard` overrides only `getTracker`.

Fixed-window note: the window is fixed and anchored at the first attempt, so
up to about 2x the limit can pass around a window boundary. This matches the
spec's "fixed time window".

**Open question 4 (restarts).** Login counters are now persisted in Postgres
(PR 3/4). A `PrismaThrottlerStorage` adapter implements `ThrottlerStorage`
and is wired into `ThrottlerModule.forRootAsync` in `AuthModule`. Each
attempt is one atomic `INSERT ... ON CONFLICT DO UPDATE` on a
`ThrottleCounter` row keyed by the throttler's own SHA-256 hash of the client
key, so no raw IP is stored. All timestamps use the database clock, so
counters survive an API restart and are shared by every API instance, and
concurrent attempts are all counted. Expired rows are removed by a bounded,
best-effort cleanup when a window opens. The price is one extra database
write per login attempt. The storage fails closed: if it errors, the login
attempt is refused with a `500` rather than going uncounted. There is no
environment switch back to the in-memory store; the e2e suites, which mock
`PrismaService`, override `ThrottlerStorage` with the library's in-memory
store. The counter is a fixed window, as noted above; a sliding window or
per-email keying and lockout (TD-31) remain out of scope.

Still open:

1. **Deployment topology** (question 1 of the 2026-10-07 addendum). Whether
   production runs behind a proxy, and how many hops, still decides the
   `TRUST_PROXY` value. Nothing in this change assumes one.
2. **ADR-001 and serverless.** ADR-001 describes a single long-running API
   instance. Counters no longer depend on that assumption, but a serverless
   deployment would also change connection pooling and the cost of the
   per-attempt write. This is recorded as a question to revisit if the
   deployment target changes; ADR-001 itself is not revisited here.

## Addendum (2026-10-14): `login-account-lockout` — per-email failed-login limit (TD-31)

Resolves TD-31 (PRs #214, #215 and #216). The per-client-key
limit (2026-10-07 and 2026-10-12 addenda) cannot stop a distributed attack on
one account, because the attacker rotates client keys. A second, independent
limit now keys on the normalized email.

**Decisions.**

1. **Approach A: a counter, not a stored lock.** The limit counts failed
   attempts per email in the existing `ThrottleCounter` table. No column on
   `User`, no lock flag, no new table and no migration. A block is the counter
   state itself and expires on its own, so there is nothing for an admin to
   unlock (see EN-23).
2. **Failures only.** Only an `InvalidCredentialsError` outcome counts:
   a wrong password, an unknown email and a soft-deleted user all take the same
   path (`recordFailure`), so the limit adds no enumeration signal. Rejected
   attempts (client-key 429, email 429, validation 400) count nothing.
3. **Reset on success.** A valid credential check deletes the email's counter
   and any block. A holder of the correct password is not the threat this limit
   addresses, so a success that raced a block also clears it.
4. **Block on reaching the limit.** Unlike the per-client-key limit (block
   when `hits > limit`), the email counter blocks when `hits >= maxFailures`.
   With the default of 5, the 5th failure is evaluated and answered `401`, and
   the 6th attempt is answered `429`. The window is fixed and anchored on the
   first failure; the block lasts one window. Failures recorded while blocked
   are not counted and do not extend the block.
5. **Hashed key.** The row key is `sha256("login-email:" + normalizedEmail)`
   (hex). The raw email never reaches SQL, a row or a log, and the prefix keeps
   the namespace apart from the per-client-key rows. This is pseudonymization,
   not anonymization: anyone who can read the table or the logs can hash
   candidate emails and learn which accounts were targeted. EN-6 tracks an HMAC
   for both key families.
6. **Where it lives.** `LoginUseCase` owns the rule through the
   `LoginFailureLimiter` port: check first (a blocked email evaluates no
   credentials), record on every failure, reset on success. The shared
   `loginEmailSchema` in `@sf-manager/validation` is the only normalization, so
   the use case and the throttler guard cannot drift. A request whose email
   fails validation gets `400` and touches no counter.
7. **Same 429.** The use case throws `LoginBlockedError`; the controller maps
   it to the library's `ThrottlerException` plus `Retry-After`, so the body is
   identical to the per-client-key 429 and reveals neither which limit fired
   nor whether the email exists.
8. **Combined `Retry-After`.** When the client key blocks, `LoginThrottlerGuard`
   (which runs first) overrides `throwThrottlingException`, reads the email
   block for a valid body email and raises `Retry-After` to the larger of the
   two values. When only the email blocks, the use case answers with the
   email's value. The read writes nothing, so the cheap blocked path of TD-35
   is kept.
9. **Failure policy.** Fail closed on the check and on recording a failure in
   the use case: a storage error refuses the attempt with `500`. The guard's
   read in item 8 is advisory (the request is denied anyway), so its storage
   error logs a `warn` and the client-key `429` is kept. (2026-11-29,
   `login-throttle-g1`: a storage error now refuses the attempt with `503`
   and `Retry-After` instead of `500`, for both counter families (EN-12); the
   advisory read gives up after 500 ms, at most 10 such reads run at once,
   and its `warn` is written at most once a minute (EN-36, EN-40).) A failing reset logs a `warn`
   (no email) and the login still succeeds. The block transition is logged once
   by the adapter with the key hash only.
10. **Configuration.** `LOGIN_EMAIL_RATE_LIMIT_MAX_FAILURES` (default 5, at most 2147483647) and `LOGIN_EMAIL_RATE_LIMIT_WINDOW_SECONDS` (default 900, at most
    86400). Invalid values throw at boot.

**Accepted limitations.**

- **Check-then-verify gap.** `getBlock` runs before the argon2 verify and
  `recordFailure` after it, and they are separate statements. A concurrent burst
  from many client keys can therefore evaluate up to
  `maxFailures + (in-flight requests) - 1` passwords for one email per window
  before the block takes effect. The per-client-key limit bounds each source.
  A pessimistic reservation or a serializable transaction around the argon2
  call would close the gap; both were rejected as costlier than the bounded
  overshoot.
- **Targeted lockout DoS.** Anyone who knows an email, including a
  `SYSTEM_ADMIN` email, can keep it blocked by sending failures from rotating
  client keys. There is no trusted-device or trusted-network bypass. The denial
  is bounded (one window per block, at most 24 hours by configuration) and is
  accepted by design in the proposal's risk table. A persistent lock with an
  admin unlock (EN-23) and an audit table of blocked logins (EN-24) are
  deferred, because nothing requires them yet.
- **Dispersed and slow attacks.** An attacker staying below `maxFailures` per
  window per email is not limited; that is the usual trade-off of a counter
  limit, not a regression.
- **Fixed window.** The same boundary effect as the per-client-key limit applies
  (up to about 2x the limit around a window boundary).

The 2026-10-12 addendum's remark that per-email keying and lockout remain out
of scope is superseded by this addendum for the email limit; a persistent
account lock remains out of scope.

## Addendum (2026-10-25): `deployment` — production `TRUST_PROXY` value

Answers the deployment question left open by open question 1 of the
2026-10-07 addendum. The production stack (`docker-compose.prod.yml`, spec
`deployment`) puts exactly one proxy, Caddy, in front of the API, and Caddy
replaces any `X-Forwarded-For` a client sends with the address it sees. The
stack therefore sets `TRUST_PROXY=1`. Checked on the running stack: failed
logins, each with a different email and a different `X-Forwarded-For`, all
counted against one client key and were blocked after the tenth attempt, the
per-client limit (the per-email limit of five never applied, since no email
repeated). A CDN or a second proxy in front of Caddy changes the
value (see the topology table above).

The same stack serves the web app and the API on one origin (`/api/*` is
forwarded to the API without the prefix), which the production cookie needs:
it is `Secure` and `SameSite=Strict`, so a separate API origin would not
receive it.

## Addendum (2026-11-01): `td-5-refresh-token-rotation` — Decision 4's refresh tokens (TD-5)

Closes deviation 2 of the 2026-08-21 addendum ("a single non-rotating access
token") for the web client, in three PRs (feature document
`odd/tasks/td-5-refresh-token-rotation.md`, spec `authentication`, "Session
Refresh"). Decision 4 itself stands; this records the shape it took.

1. **Opaque refresh token, hashed at rest.** 256 random bits, base64url, in
   the `sf_refresh_token` cookie; the `RefreshToken` table stores only its
   SHA-256. Not a JWT: it is only ever checked against the table.
2. **Families with rotation.** A login starts a family; each refresh
   consumes the presented token and stores its successor in one transaction
   (a conditional `UPDATE` plus the `INSERT`, so exactly one of two
   concurrent refreshes wins and a failed insert consumes nothing).
   Revocation is a family state: any revoked row makes the whole family
   dead, including a successor a racing refresh adds after a logout.
3. **Reuse detection with a grace window.** A consumed token presented
   again after `REFRESH_TOKEN_REUSE_GRACE` (10 s) revokes the family. Inside
   the window it is honoured once, for two tabs refreshing at once; further
   attempts inside the window get 401 without revoking, so a third tab does
   not log the user out everywhere. Residual, accepted: a thief who replays
   a stolen token within 10 s of the real refresh gets that one exchange. A
   zero grace turns the window off. The web serializes refreshes across tabs
   (Web Locks, PR 3/3), which keeps legitimate overlaps rare.
4. **Lifetimes.** 8 hours idle and 7 days absolute
   (`REFRESH_TOKEN_IDLE_TTL`, `REFRESH_TOKEN_ABSOLUTE_TTL`), the user's
   choice. Consumed tokens are kept until their family expires, so a late
   reuse is still recognised; cleanup is opportunistic on login and logout,
   like the deny-list.
5. **Endpoint.** `POST /auth/refresh` is public (the access token may have
   expired), reads the user live like the guard, refuses a foreign `Origin`
   with 403 (CSRF; SameSite covers production, the check also covers
   development's `lax`), and has its own per-client-key limit, apart from
   login's (60 per minute by default), read at boot so an invalid value
   stops startup. Reading the user and signing the access token run before
   the rotation commits, so a failure there leaves the token unconsumed. A
   database error during the exchange (including Prisma's transaction
   timeout, P2028, which also signals an exhausted pool) answers 500 and
   keeps the cookie: the transaction rolled back, so a retry is a normal
   refresh, and a load spike does not log users out.
6. **Cookie scope.** The refresh cookie's path is the auth routes as the
   browser sees them: `/auth` in development, `/api/auth` behind Caddy
   (`REFRESH_TOKEN_COOKIE_PATH`), so it reaches the auth routes (refresh and
   logout among them; a cookie path matches by prefix) and no other API
   call.
7. **Logout.** Public now: once the short-lived access cookie has expired,
   only the refresh cookie may be left. It revokes the access token's `jti`
   when one verifies and the refresh family when a refresh cookie is sent;
   with neither it stays 401. This also changes item 4 of the 2026-10-06
   addendum: a deleted user's logout is no longer refused by the guard; it
   revokes what it is given.
8. **Access-token lifetime.** `JWT_EXPIRES_IN` stayed `2h` until the web
   renewed silently; PR 3/3 lowers the default to Decision 4's 15 minutes in
   the same release as the web's silent refresh (`apiFetch` refreshes once on
   a 401 and retries; one refresh at a time per tab, serialized across tabs
   with Web Locks; the mount-time session check tries a refresh first).

## Addendum (2026-11-26): `demo-instance` T1 — production `TRUST_PROXY` becomes 2

Supersedes the value of the 2026-10-25 addendum. Production now runs behind
an edge proxy (`deploy/edge`, its own Caddy), so a demo stack can share the
server's ports 80 and 443 (`odd/tasks/demo-instance.md`). Two hops stand in
front of the API: the edge proxy, which replaces any client-sent
`X-Forwarded-For` with the client's address, and the stack's Caddy, which
trusts that header from private addresses only (it publishes no port, so
only Docker networks reach it) and appends the edge proxy's address. The
stack therefore sets `TRUST_PROXY=2`. The CI smoke test pins it: a host that
used up the per-client login limit, sending a spoofed `X-Forwarded-For` with
each attempt, does not limit a login from a container on the edge network.
With `TRUST_PROXY=1`, or with the stack's Caddy trusting no proxy, every
client would share one bucket and that login would be refused.

## Alternatives Considered

- **Full granular resource×action permission matrix, admin-configurable
  roles** — not rejected outright, deferred: more implementation effort
  for a need that, at current scale (one property management company, a
  handful of managers), is satisfied by 5 named capability flags. The
  `PermissionChecker` port keeps this reachable later without a rewrite.
- **Reusing `MAINTENANCE_TECHNICIAN` with a boolean `isManager` flag** —
  rejected: conflates two roles with materially different permissions
  (CRUD on other users vs none) into one role plus a flag — exactly the
  kind of implicit branching `PermissionChecker` is meant to avoid.
- **bcrypt** — rejected in favor of argon2id, the stronger, current
  standard for this threat model.
