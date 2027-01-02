# Domain Model — Inspections

Implements the decisions from [ADR-011](../adr/ADR-011-expanded-roles-and-auth-architecture.md)
(scoped RBAC, supersedes ADR-005) and [ADR-008](../adr/ADR-008-element-type-extensibility-typed-catalog.md)
(typed element catalog). All names are English per
[ADR-007](../adr/ADR-007-i18n-multilanguage-ui-english-codebase.md).

## Overview

The original paper workflow was: one printed form per review visit, with a
single generic checklist for the whole installation. This model replaces
that with a checklist **per physical element**, nested inside a review
session that still carries the same header data the original form had
(community, review type, date).

```
ReviewTemplate (elementType, frequency, name, version, status)
 └── ReviewTemplateQuestion (curated, ordered selection from the ChecklistQuestion pool)

ReviewSession (community, template, performer, startedAt, completedAt)
 └── ElementReviewEntry (one per physical element checked)
      └── QuestionAnswer (one per templated question, YES/NO/NA)
```

Field workflow: open a `ReviewSession` against a community's currently
`active` `ReviewTemplate` for an element type, scan an element's `code` to
resolve it and create its `ElementReviewEntry`, answer that element's
questions (from the template), then scan the next element. No new entity
needed for the scan-and-answer loop — it's just the order
`ElementReviewEntry` records get created within a session.

`ChecklistQuestion` is a **pool of available questions**; `ReviewTemplate`
is what actually determines what gets asked in a given review — see below
for why this split exists.

## Conventions

Every entity's `id` is a **UUIDv7** primary key ([ADR-009](../adr/ADR-009-primary-key-strategy-uuidv7.md))
— internal, never printed or exposed as a scannable identifier.
`InspectableElement.code` (below) is the one exception: a separate, short,
human/QR-facing public identifier, deliberately _not_ time-ordered, distinct
from `id` on purpose. `ReviewerSignature` has no `id`: its primary key is
`userId`.

Every **reference/master-data** entity — `Community`, `MaintenanceCompany`,
`User`, `InspectableElement`, `ChecklistQuestion`, `ReviewTemplate` — also
has `deletedAt: Date | null` ([ADR-010](../adr/ADR-010-soft-delete-strategy.md)),
omitted from the per-entity field lists below to avoid repeating it six
times. This is separate from any domain-state field an entity already has
(e.g. `InspectableElement.deactivatedAt`, corrected below —
`review-session/design.md` Decision 3). `ReviewSession`/`ElementReviewEntry`/
`QuestionAnswer` deliberately do **not** get `deletedAt` — see ADR-010's
stricter rule for those. `ReviewPhoto` and `ReviewerSignature` have no
`deletedAt` either.

**Correction (`review-session` PR 8)**: this list previously also named
`CommunityMaintenanceAssignment`. That entity was never shipped — see the
correction under "Community-to-technician scope" below for what actually
exists in its place.

## Entities

### PropertyManagementCompany (`OrganizationProfile` in the code)

Singleton — exactly one per deployment
([ADR-001](../adr/ADR-001-deployment-model-single-instance-per-property-manager.md)),
holding the company's own corporate data used on report headers/branding
([ADR-012](../adr/ADR-012-property-management-company-profile-entity.md)):
`id`, `name`, `legalName`, `taxId`, `address`, `phone`, `email`,
`logoAssetId?` (key of the file behind the `FileStorage` port, today a local
volume — not a config value or a DB blob; see ADR-012's addenda). No `deletedAt` — the row must always exist for
reports to render; not a deletable record. No direct relationships to
other entities (implicitly "the company running this instance," not
foreign-keyed from elsewhere) — omitted from the ER diagram below for that
reason.

### Community

A residential building managed under this installation. `id`, `name`,
`address`, `locale` (meant as the default UI language for this community's
users; it is stored and shown, but the app does not use it to choose a
language: each browser keeps its own choice, ADR-007's addendum).

### MaintenanceCompany

`id`, `name`, `taxId`, `contactInfo`.

> Per [RIPCI Anexo II](../compliance/ripci-extinguisher-maintenance-program.md),
> `ANNUAL`/`QUINQUENNIAL`-tier operations may legally be performed by the
> manufacturer as an alternative to a maintenance company. Not modeled as a
> separate entity — not how this app's actual users work in practice (a
> manufacturer servicing a residential community directly is an edge case,
> not the norm); revisit if it ever comes up for real.

### Community-to-technician scope (correction, `review-session` PR 8 — `CommunityMaintenanceAssignment` never shipped)

This doc previously documented a `CommunityMaintenanceAssignment` join
entity (`communityId`, `maintenanceCompanyId`, `active`) as the mechanism
that resolves a `MAINTENANCE_TECHNICIAN`'s access scope. **That entity was
never built** — it does not exist anywhere in the shipped schema or
codebase. The real, shipped mechanism is a direct `(communityId, userId)`
assignment, one row per technician per community:

```prisma
model CommunityTechnician {
  id            String    @id @db.Uuid
  communityId   String    @db.Uuid
  userId        String    @db.Uuid
  deactivatedAt DateTime? // NULL = active
  @@unique([communityId, userId])
}
```

Exposed through `CommunityTechnicianRepository` (`findByCommunityAndUser`,
`findActiveByUser`, `listByCommunity`, `create`, `setDeactivatedAt` — no
`deletedAt`, no assignment history kept; deactivating overwrites any prior
timestamp). `COMMUNITY_REPRESENTATIVE` mirrors this exactly via the sibling
`CommunityRepresentative`/`CommunityRepresentativeRepository` pair, already
correctly documented on `User` below. There is no company-to-community
assignment at all: a technician's scope is a set of communities _that
technician_ is individually assigned to, not a set inherited from their
`MaintenanceCompany` having a company-wide assignment to that community.

At request time, `review-session/design.md` Decision 4's
`CommunityScopeChecker.isAssignedTo(userId, role, communityId)` reuses this
same `findByCommunityAndUser` method — fail-closed per role, so any role
other than the two operational ones (`MAINTENANCE_TECHNICIAN`,
`COMMUNITY_REPRESENTATIVE`) is always denied — and returns `true` iff a row
exists with `deactivatedAt === null`. Deactivating an assignment therefore
removes access on the very next request, with no cache to invalidate.

This also corrects [ADR-011](../adr/ADR-011-expanded-roles-and-auth-architecture.md),
which previously pointed at ADR-005's `CommunityMaintenanceAssignment`
scoping model — `review-session/design.md`'s own text flagged the same
drift and deferred the fix as a separate, user-confirmed step. That step
is now done: ADR-011's Decision 1 is corrected in place and its
**Addendum (2026-09-08)** records the shipped `CommunityScopeChecker`
mechanism in full.

> Open question, carried over unresolved: should a technician's assignment
> be scoped to specific element types (e.g. one technician only handles
> extinguishers, another handles BIEs)? Not decided — starting without that
> granularity, revisit if needed.

### User

`id`, `fullName`, `email`, `passwordHash`, `role` (`SYSTEM_ADMIN` | `MANAGER` |
`MAINTENANCE_COMPANY_MANAGER` | `MAINTENANCE_TECHNICIAN` |
`COMMUNITY_REPRESENTATIVE` — [ADR-011](../adr/ADR-011-expanded-roles-and-auth-architecture.md)),
plus the role-dependent fields below. A per-user `locale` is still an open
question in ADR-007, not a field.

- `SYSTEM_ADMIN` — no extra field, scope is global, unrestricted.
- `MANAGER` — `managerCapabilities` (set of `MANAGE_COMMUNITIES` |
  `MANAGE_MAINTENANCE_COMPANIES` | `MANAGE_CHECKLIST_CONTENT` |
  `MANAGE_INSPECTABLE_ELEMENTS` | `MANAGE_ORGANIZATION_PROFILE` |
  `VIEW_ALL_REVIEWS`) — user management is deliberately not an assignable
  capability, `SYSTEM_ADMIN`-only. **Only `VIEW_ALL_REVIEWS` is built**; each
  of the others arrives with its own slice (FR-001 to FR-005b, FR-013).
- `MAINTENANCE_COMPANY_MANAGER` — `maintenanceCompanyId` (fixed scope).
  Read access to every completed review that was opened while its performer
  belonged to that company (`performedByCompanyId`). CRUD over its `MAINTENANCE_TECHNICIAN` users is decided but
  not built yet (FR-003).
- `MAINTENANCE_TECHNICIAN` — `maintenanceCompanyId` (fixed, for company
  membership); the scope for _performing_ reviews is resolved dynamically,
  per community, via the direct `CommunityTechnician` `(communityId,
userId)` assignment — **correction**: not via `CommunityMaintenanceAssignment`,
  which was never shipped; see "Community-to-technician scope" above.
  Review **visibility** is narrower — only sessions where
  `performedById = self`.
- `COMMUNITY_REPRESENTATIVE` — no extra field: the scope is the set of
  communities assigned through `CommunityRepresentative`
  `(communityId, userId)` rows, like a technician's. For reading only, it
  also includes the completed sessions they performed themselves (ADR-011,
  addendum of 2026-10-08).
  This is a resident designated by the community (owner/occupant of record,
  president, vice-president...) on record as responsible in the
  community's meeting minutes — not a property management company
  employee.

### ElementType (code-level enum, ADR-008)

`EXTINGUISHER`, `BIE`, `CONTROL_PANEL`, `MANUAL_CALL_POINT`, `SIREN` and
`DETECTOR` today; `EMERGENCY_LIGHTING`, `FIRE_DOOR`, ... added by development
as needed. Not a database table: a TypeScript union. No type has detail
attributes of its own yet (ADR-006); they are added, strongly typed, when a
slice needs them.

### InspectableElement

Base fields shared by every element type: `id`, `communityId`,
`elementType`, `name`, `description?`, `location` (free text, e.g. "planta
baja, pasillo"), `installedAt`.

**`deactivatedAt: Date | null`** (added `review-session`, design.md
Decision 3 — **correction**: this doc previously speculated a boolean
`active` flag; the shipped field is `deactivatedAt`, following the
`CommunityTechnician`/`CommunityRepresentative` precedent, `NULL` = active,
not a boolean). Orthogonal to `deletedAt` (ADR-010) — two independent
columns for two different audiences:

| Column          | Meaning                         | Effect on reads                                                                         |
| --------------- | ------------------------------- | --------------------------------------------------------------------------------------- |
| `deletedAt`     | administrative delete (ADR-010) | Hides the row from **every** read                                                       |
| `deactivatedAt` | domain state: decommissioned    | Hides it from review eligibility only; stays in the admin list so it can be reactivated |

Review eligibility (whether an element is due for review, and whether a
scanned `code` resolves at all) is `deletedAt IS NULL AND deactivatedAt IS
NULL`. A soft-deleted element cannot be reactivated — the update path
already 404s on it. Set/unset reuses the existing `inspectableElement:update`
permission via the element's `PATCH` body (`{ "deactivated": true | false }`),
so no new permission was added for this.

**Identification**: the field workflow is scan → identify element → answer
its questions → move to the next element. The manufacturer's serial number
is unreliable for this (often hard to locate/read on the physical unit), so
identification is driven by an **app-generated `code`** instead:

- `code`: a short (10-character), random, non-sequential public identifier
  generated by the app when the element is registered — **not** the raw
  `id` UUID. Uses an alphabet that excludes visually ambiguous characters
  (no `0`/`O`, `1`/`I`/`L`), since it must also work as a manual fallback
  someone reads and types by hand off a printed label. Unique across the
  whole installation (app-generated, so global uniqueness is trivial and
  avoids ambiguity if an element is ever reassigned between communities).
  Rendered as a QR code encoding the bare `code` string itself (not a
  URL), with the `code` also printed as plain text under the QR for the
  manual fallback. Scanning looks the code up directly: the web app
  reads the QR with the device camera (EN-163), and the same code also
  works as a manually entered/pasted lookup value. `code` is immutable
  once generated: it is never accepted on create (server-generated, like `id`) or on update (stripped by the
  write contract before reaching the use case), so there is no
  regeneration/reassignment endpoint. Printing today is single-element
  only, one label per print action; a batch/multi-element print sheet is
  explicitly deferred (see `label-printing` change, FR-006) until a real
  need for it shows up.
- `serialNumber?`: kept as **informational only** for now — not used for
  lookup, not enforced unique. May become a real identifier later if
  needed.

**`lastInspectedAt` is intentionally not a stored field** — it's derived by
querying the most recent `ElementReviewEntry` for that element. Storing it
denormalized would risk drifting from the actual history for no benefit at
this scale; revisit only if read performance ever requires a cached
projection.

**Hydrostatic test** (quinquennial pressure retest — RIPCI's own term is
"retimbrado", but the regulation itself glosses it as the hydraulic/
hydrostatic pressure test verifying structural integrity; naming the field
in English per the project's naming convention, see
[compliance doc](../compliance/ripci-extinguisher-maintenance-program.md))
is designed to be tracked on `InspectableElement` directly, since it's a
per-element clock, not a community-scheduled `ReviewSession`. **Not built
yet** (EN-268): neither the fields below nor the rules about them exist in
the schema or the code.

- `lastHydrostaticTestAt?`: date of the most recent test.
- `hydrostaticTestCount`: how many times it's been done (default 0).

The 5-year interval and the 3-test cap are **not** stored fields — they're
fixed by the Reglamento de Equipos a Presión (RD 809/2021), so they live as
code-level constants, same reasoning as `ElementType`/`ReviewFrequency`
(ADR-008): regulation-defined constants, not per-record configuration.
`hydrostaticTestCount >= 3` is a business-rule signal that the extinguisher
is due for retirement rather than another test — computed from the
constant, not stored as a flag.

Type-specific details, one shape per `ElementType` (illustrative and **not
built**: extinguishers shipped with the base fields only):

- `ExtinguisherDetails`: `weightKg`, `agentType`
  (`POWDER`/`CO2`/`FOAM`/`WATER`), `efficacyRating`.
- Other types: not yet designed — added when first needed.

### ReviewFrequency (code-level enum, ADR-008)

`MONTHLY` | `QUARTERLY` | `SEMIANNUAL` | `ANNUAL` (M/T/S/A from the
original form).

### ChecklistQuestion

The **pool** of available questions an admin can draw from — not, by
itself, what gets asked in any given review (see `ReviewTemplate`).
`id`, `elementType`, `frequencies` (**set** of `ReviewFrequency` — an
informational tag used to suggest candidate questions when building a
template for a given frequency; RIPCI's own tables show checks shared
between periodicities, so a question can be tagged for more than one),
`text` (**correction, `checklist-management` PR 11**: free, runtime
admin-editable text — NOT an i18n key. Originally documented here as an
i18n key during this doc's exploration phase, before `checklist-management`
settled the question. As shipped, `text` is a plain `string` column
(`ChecklistQuestion.text`), rendered verbatim and never parsed, translated,
or passed through `t()` — see design.md Decision 7 of that change),
`deletedAt` (ADR-010 soft delete — retire without deleting history; this
replaces the `active` flag speculated here before the change shipped).

For `EXTINGUISHER` + `QUARTERLY`, the actual question set is sourced from
RIPCI Anexo II Tabla I — see the
[compliance doc](../compliance/ripci-extinguisher-maintenance-program.md)
for the cited list. For `EXTINGUISHER` + `ANNUAL`, RIPCI itself defers to
UNE 23120 (not public) — **the maintenance company provides the actual
question set** their technicians need answered for the review to be valid
and certifiable by them.

### ReviewTemplate

**Why this entity exists**: with only `ChecklistQuestion` (queried live by
`elementType` + `frequency` at review time), there's no explicit record of
"exactly which questions constituted the quarterly review in March 2026"
versus now — it has to be reconstructed indirectly from old
`QuestionAnswer` rows. For a RIPCI-regulated, 5-year-retention domain, that
indirection is a weaker audit posture than it needs to be. A
`ReviewTemplate` makes "what was asked, as of when" an explicit, named,
versioned, immutable-once-used object instead.

A named, versioned, curated bundle of questions — the actual repository of
report templates ("revisión trimestral", "revisión anual") the admin
manages. `id`, `elementType`, `frequency`, `name`, `version` (integer,
starting at 1, incrementing per `(elementType, frequency)` lineage —
**correction, `checklist-management` PR 11**: `version` is nullable and
stays `NULL` for the lifetime of a `draft`; it is assigned exactly once,
at activation, so a draft that is discarded without ever activating never
consumes a version number and the sequence has no gaps — see "Snapshot on
freeze" below), `status` (`draft` | `active` | `retired` —
**correction**: shipped as a `ReviewTemplateStatus` Postgres
enum/domain-union pair, the same treatment as `ReviewFrequency`; an
`active`-boolean-flag design was considered and explicitly rejected in
favor of this three-value status, because "not active" is ambiguous
between "still being drafted" and "superseded" and the audit trail needs
to distinguish them), `createdAt`, `deletedAt`
(ADR-010 — for a template created by mistake and never used; a normal
version supersession uses `retired`, not `deletedAt`, since retired
templates stay fully visible for historical sessions that reference them).

Only one `active` template per `(elementType, frequency)` at a time.
Creating a new version (selecting questions from the `ChecklistQuestion`
pool) and activating it automatically retires the previous one — retiring
does not touch any `ReviewSession` that already references it.

**Snapshot on freeze (correction, `checklist-management` PR 11 — closes
the wording-change open question below)**: a draft's live, editable
selection and a frozen version's permanent record are **two different
fields on two different tables**, not one join entity that gradually
"becomes" the audit record:

- `ReviewTemplate.draftQuestionIds` (`UUID[]`) — the **draft-only**,
  ordered list of pool question ids currently selected. Live: resolved
  against the current `ChecklistQuestion.text` on every read, so editing a
  pool question's wording is reflected immediately in every draft that
  selected it. Reset to `{}` the moment the template activates — it is
  never the audit record.
- `ReviewTemplateQuestion.questionText` (`TEXT NOT NULL`) — the frozen
  wording, copied from the pool **once, inside the activation
  transaction**, and never re-read, re-synced, or repaired afterward. Rows
  in this table exist **only** for `active`/`retired` versions; a `draft`
  has none. Because the column is `NOT NULL` and only ever written at
  activation, "an activated version with a missing snapshot" is
  structurally unrepresentable rather than merely test-guarded.

Consequently: editing a `ChecklistQuestion.text` after a template froze it
changes what every draft shows (via `draftQuestionIds`) but leaves every
already-frozen version's rendered wording byte-for-byte unchanged (via
`ReviewTemplateQuestion.questionText`) — including if the question is
later soft-deleted, since the frozen read path never touches the pool
table at all.

### ReviewTemplateQuestion

Join entity: the curated, ordered selection for one **frozen** template
version only (**correction, `checklist-management` PR 11**: this table is
NOT the draft's live selection — that moved to
`ReviewTemplate.draftQuestionIds`, see "Snapshot on freeze" above. Rows
here are written once, at activation, and never for a `draft`). `id`,
`templateId`, `questionId` (provenance link back to the pool only — never
the source of displayed wording), `order`, `questionText` (the frozen
wording snapshot, `NOT NULL`).

### ReviewSession

One review visit. `id`, `communityId`, `templateId`, `performedById`
(User), `status` (`draft` | `completed` — binary, per `review-session/
design.md` Decision 8; no `signed` value, no separate `date` field —
`startedAt: Date` and `completedAt: Date | null` replace it, timestamping
when the visit began and, if finalized, when it was completed).
`elementType`/`frequency` are derived from the referenced `ReviewTemplate`,
not duplicated as separate fields — the template is the single source of
truth for both "what kind of review this is" and "what questions apply."
Scoped to a single template per session — mirrors the original
one-document-per-review-type structure. Covers every active
`InspectableElement` of that `elementType` in the community.

**Signing is completion, not a separate state (`review-export` PR 1).**
Completing a session is presented to the user as **Sign and close** — the
confirmation warns that the review will be closed and can no longer be
modified. There is no `signed` status and no separate signing step or
timestamp: the signer is the performer (`performedById`) and the signing
date is `completedAt`. A session completed before this change is treated
as signed by its performer at its existing `completedAt` — no backfill.

**Immutable once finalized** ([ADR-010](../adr/ADR-010-soft-delete-strategy.md)):
a `ReviewSession` with `status != draft`, and its `ElementReviewEntry`/
`QuestionAnswer` children, cannot be deleted — soft or hard — by any role,
enforced at the domain layer. Only `draft` sessions may be hard-deleted.
This protects RIPCI's 5-year documentary retention minimum.

**Frozen when it completes** (FR-010): the same write that completes the
session stores what its document shows, so a later rename, deletion or
upload never alters it: a copy of the performer's signature
(`signatureStorageKey`), `performerName`, `performerEmail`,
`communityName`, `maintenanceCompanyName` and the letterhead (the
`letterhead*` fields, logo included). They are all empty in a draft, and the
signature is also empty in sessions completed before signatures existed.
`performedByCompanyId` is frozen earlier, when the session is opened: it
records the performer's company, which decides what a
`MAINTENANCE_COMPANY_MANAGER` can read.

**Review scheduling policy** (verified against
[RIPCI Anexo II](../compliance/ripci-extinguisher-maintenance-program.md)):

- Every calendar quarter needs exactly one `ReviewSession` per
  `(community, elementType)` — no gaps.
- Which quarter uses an `ANNUAL`-frequency template (vs `QUARTERLY`) is
  **not fixed** to a particular quarter — it shifts year to year based on
  the maintenance company's actual availability.
- The only hard constraint: the gap between two consecutive
  `ANNUAL`-frequency sessions for the same `(community, elementType)` must
  not exceed 12 months. There is **no minimum** — a community could, in
  principle, have every quarter done by a technician if no resident takes
  on the representative role. The 12-month clock resets from the actual
  date of the last `ANNUAL` session, not from any originally-expected
  quarter.
- This is application-layer logic (a scheduling/compliance-calendar domain
  service reading a community's `ReviewSession` history), not new persisted
  state. The due calculation is built (`review-schedule`,
  `review-due.policy.ts`); the reminders of FR-009 are not.

### ElementReviewEntry

`id`, `reviewSessionId`, `inspectableElementId`, `recordedAt`. One row per
physical element checked in that session. `elementCode`, `elementName` and
`elementLocation` are frozen when the session completes, like the session's
own labels above.

**`observations: string | null`** (`review-session/design.md` Decision 1
— placement settled during that slice's own design, not upfront). Lives on
the entry, not on `ReviewSession` as session-level free text, because the
mandatory-reason rule is per unreviewed **element**: one free-text blob
could not be attributed to one element. An entry is valid iff exactly one
of these holds:

- `answers.length > 0 && observations === null` — the element was reviewed
- `answers.length === 0 && observations !== null` — the element was not
  reviewed, and this is why

Enforced in three layers on purpose, not one: the domain entity has no
public constructor (`ElementReviewEntry.reviewed(props)` /
`.unreviewed(props)` are the only factories; `unreviewed('')`/whitespace
throws), the wire schema in `packages/validation` rejects a body carrying
both keys or neither before the use case runs, and a hand-written Postgres
`CHECK ("observations" IS NULL OR btrim("observations") <> '')` backstops
the intra-row half (it cannot see sibling `QuestionAnswer` rows, so it
guards only what a table constraint honestly can).

### QuestionAnswer

`id`, `elementReviewEntryId`, `questionId`, `answer`
(`YES` | `NO` | `NOT_APPLICABLE`).

### ReviewPhoto

A photo of one element within one session (EN-164, at most three per
element). `id`, `reviewSessionId`, `inspectableElementId`, `storageKey` (the
file, behind the `FileStorage` port), `sizeBytes`, `createdAt`. It hangs from
the session and the element, not from `ElementReviewEntry`, because a photo
can be added before the element has an entry. It lives as long as the
review: only the performer changes photos, only while the session is a draft,
and discarding the draft deletes them.

### ReviewerSignature

The signature image a reviewer registers for themselves, at most one per
user: `userId` (primary key), `storageKey`, `updatedAt`. Signing requires it.
Each completed session keeps its own copy, so replacing it later does not
change documents already signed.

## Entity relationships

```mermaid
erDiagram
    Community ||--o{ InspectableElement : has
    Community }o--o{ User : "representatives (CommunityRepresentative)"
    Community }o--o{ User : "technician assignment (CommunityTechnician)"
    MaintenanceCompany |o--o{ User : "managers and technicians"
    MaintenanceCompany |o--o{ ReviewSession : "performer's company when opened"
    Community ||--o{ ReviewSession : "reviewed in"
    InspectableElement ||--o{ ElementReviewEntry : "checked in"
    ReviewTemplate ||--o{ ReviewTemplateQuestion : bundles
    ChecklistQuestion ||--o{ ReviewTemplateQuestion : "included in"
    ReviewTemplate ||--o{ ReviewSession : "used by"
    ReviewSession ||--o{ ElementReviewEntry : contains
    ElementReviewEntry ||--o{ QuestionAnswer : contains
    ChecklistQuestion ||--o{ QuestionAnswer : answered_by
    User ||--o{ ReviewSession : performs
    User ||--o| ReviewerSignature : registers
    ReviewSession ||--o{ ReviewPhoto : contains
    InspectableElement ||--o{ ReviewPhoto : "shown in"
```

## Open questions

- Maintenance-company assignment granularity by element type (see above).
- Whether `ReviewSession` should ever cover more than one `elementType` in
  a single visit — current design keeps it single-type for fidelity to the
  original per-review-type document; revisit if it becomes friction in
  practice.
- Exact `ExtinguisherDetails` fields — still a placeholder: the extinguisher
  slices shipped without needing them.
- The hydrostatic test is designed but not built, and it has no workflow
  yet (who records `lastHydrostaticTestAt`, from where) — deferred (EN-268),
  see compliance doc.
- ~~If a `ChecklistQuestion`'s _text_ changes (not just which questions
  are bundled), should that force a new template version too, or edit the
  question in place (which would retroactively change the wording shown
  for old, already-answered sessions referencing it)?~~ **Closed,
  `checklist-management` PR 11**: editing a question's `text` never forces
  a new template version and never retroactively changes an already-frozen
  version's wording. `ReviewTemplateQuestion.questionText` snapshots the
  wording once, at activation, into its own `NOT NULL` column — see
  "Snapshot on freeze" under `ReviewTemplate` above. A pool edit is
  reflected only in `draft` templates (via the live `draftQuestionIds`
  read path) and in the pool listing itself; every `active`/`retired`
  version keeps rendering exactly what it froze, forever.
