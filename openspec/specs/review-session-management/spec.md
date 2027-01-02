# Review Session Management

## Purpose

Performing a review (FR-007): a `MAINTENANCE_TECHNICIAN` or
`COMMUNITY_REPRESENTATIVE` opens a session against one community and one
frozen `active` review template, walks the building resolving each element
by the `code` printed on its label, records that element's answers,
optionally leaves elements unreviewed with a stated reason, pauses and
resumes, and finally completes the session. Answers are durable the moment
they are recorded — there is no atomic end-of-walk submit. A session in
`draft` is mutable; a `completed` session is permanently immutable and
undeletable by every role. Access control (who holds the permissions, and
the community-assignment scope rule) is owned by the `authorization` spec.
The per-performer, per-community and per-company completed-session reads
(FR-008) now exist, owned by the separate `review-history` capability —
not by this one; this capability still owns the write flow only, and
still introduces no history surface of its own. What this capability owns
directly is a **write-path fact**: a session records the maintenance
company on whose behalf it was performed, frozen at performance time. Out
of scope here: global visibility, per-element history filtering,
scheduling / due dates / reminders (FR-009), offline operation, camera
scanning on the server side (a code scanned in the web app reaches the API
exactly like a typed one; see `review-session-ui`), attachments other
than review photos (EN-164, see _Photos of a Draft Review Session_),
per-answer notes, defect records, and
notifications. Signing is completion itself (see _Completion Is the
Signing Act_); the printable review document is owned by
`review-document` and `review-document-ui`, not by this capability; a
signature image and signer full name are FR-010 slice 2.

## Requirements

### Requirement: Completion Is the Signing Act

Completing a session MUST be the act of signing it. The signer of a
`completed` session MUST be its performer (`performedById`) and the
signing date MUST be its `completedAt`. Signing MUST NOT introduce a new
operation or status: the completion write path and its resulting
`completed` status MUST be unchanged, and no `signed` status MUST exist.
(Previously: signing also introduced no field, column or write; it now adds
the signature precondition and the signature copy below.)

Completion MUST require the performer's own registered signature
(`reviewer-signature`). The checks MUST run in this order, and the first
that fails MUST decide the response: the session is the caller's and is a
`draft` (_Completed Sessions Are Immutable_), the performer's role may
perform it (_Annual Reviews Are Reserved for Maintenance Technicians_),
every active element is covered (_Complete a Session With Explained Gaps
Only_), then the signature. A performer with no registered signature, or
whose recorded signature file cannot be read, MUST be rejected with 409 and
`{ code: SIGNATURE_REQUIRED }`; the session MUST remain a `draft` and
nothing MUST be stored. When the file is missing, the performer's signature
MUST be read again once, because a replacement that is still being recorded
removes the old file: the new file is used when the recorded signature
changed meanwhile.

On success the performer's current signature image MUST be copied, byte for
byte, to a session-owned storage key `review-signatures/<sessionId>-<id>.<ext>`
(`<ext>` being the signature's own format: `png`, `jpg` or `webp`; `<id>`
fresh for each signing attempt, so an attempt that loses a race never
removes the copy another attempt recorded), and
that key MUST be recorded on the session (`signatureStorageKey`, unique,
never returned by any response) in the same write that sets
`status = completed` and `completedAt`, guarded by `status = draft` like
the rest of completion. The copy is the session's own: replacing or
re-uploading the performer's signature afterwards MUST NOT change it, so a
document already signed never changes. When that write finds the session
no longer a `draft`, the copy MUST be deleted again (a failure to delete it
MUST NOT replace the error the caller gets) and the existing error
behaviour MUST be unchanged. When that write fails with an error, the copy
MUST be kept and the caller MUST get that error: the write may have
committed with only its reply lost, so the session may record the copy,
and a copy no session records is removed by the orphan signature copy
sweep (_Orphan Photo and Signature Files Are Swept_ below).

Every `completed` session — including every session completed before
this change — MUST count as signed by its performer at its
`completedAt`. A session completed before the signature existed has no
signature copy (`signatureStorageKey` is null) and MUST NOT be given one.

The performer's full name MUST be frozen on the session as well: in the same
write that sets `status = completed`, `completedAt` and `signatureStorageKey`,
guarded by `status = draft`, the session MUST record the performer's current
full name (`performerName`), so a session never becomes `completed` without
it. A draft MUST have none. A later change to the user's full name MUST NOT
change it. The migration that adds `performerName` MUST fill it, for every
session already `completed`, with its performer's full name at that moment
(soft-deleted performers included); drafts MUST stay without one.
(Previously: signing recorded no name and no backfill ran; the signer's name
was always read from the live user.)

The reference labels the review document shows MUST be frozen on the session
as well: in that same write (one transaction, guarded by `status = draft`),
the session MUST record the organization letterhead in force (`name`,
`legalName`, `taxId`, `address`, `phone`, `email`), the key of the
organization logo in force (null when there is none; the file is shared, not
copied, and a later logo upload or removal keeps it), the community's name, the maintenance company's name (null when the
session has no `performedByCompanyId`), the performer's email, and, for every
entry present when that write runs (including one recorded just before it),
the element's `code`, name and location, read in the same transaction. The
session-level values (letterhead, logo key, community, company and performer
email) MUST be read before the signature copy is written, so a failed read
leaves no copy and no write. Names MUST be read regardless of soft-delete or deactivation. A
missing community, company or performer row MUST be recorded as an empty
string; an element with no row MUST leave its entry without labels. A draft
MUST have none of them, and a later rename, soft-delete or logo change MUST
NOT change them. The migration that adds them MUST fill them, for every
session already `completed` and its entries, with the current values (the
ones its document shows at that moment, soft-deleted rows included), and the
logo key with the current `logoAssetId`; drafts MUST stay without them.
(Previously: these labels were always read live when the document was shown.)

Signing MUST NOT open any path to reopen, unsign, re-sign or amend a
completed session, for any role, `SYSTEM_ADMIN` included. _Completed
Sessions Are Immutable_ MUST hold unchanged; a correction is a new
session.

#### Scenario: The performer signs at completion time

- GIVEN technician U completes a session at instant T
- WHEN the session is read afterwards
- THEN its signer MUST be U and its signing date MUST be T, its `completedAt`

#### Scenario: A session completed before this change counts as signed

- GIVEN a session completed before this change was deployed
- WHEN its signer and signing date are resolved
- THEN they MUST be its performer and its `completedAt`
- AND it MUST have no signature copy

#### Scenario: Completion freezes the performer's name

- GIVEN technician U, whose full name is `Ana Garcia`, completes a session
- WHEN the session is read afterwards
- THEN its `performerName` MUST be `Ana Garcia`, recorded by the same write that completed it

#### Scenario: Renaming the user does not change a completed session

- GIVEN a `completed` session whose `performerName` is `Ana Garcia`
- WHEN an administrator changes that user's full name to `Ana Garcia-Lopez`
- THEN the session's `performerName` MUST still be `Ana Garcia`

#### Scenario: A draft has no performer name

- GIVEN a session still in `draft`, or one whose completion was rejected
- WHEN it is read
- THEN it MUST have no `performerName`

#### Scenario: Completion freezes the reference labels

- GIVEN technician U completes a session of community `Residences North` performed for company `Fire Safety A`, while the organization letterhead is named `SF Manager` with logo key `logos/current.png`, and one entry records element `CODE0000A1`, `Extinguisher #1`, `Lobby`
- WHEN the session is read afterwards
- THEN it MUST carry that letterhead, logo key, community name, company name, U's email and the entry's element code, name and location, recorded by the same write that completed it

#### Scenario: Later changes do not alter the frozen labels

- GIVEN a `completed` session carrying the labels above
- WHEN the community is renamed, the company is soft-deleted, the element is renamed or deactivated, or the organization letterhead or logo changes
- THEN the session's frozen labels MUST be unchanged

#### Scenario: A session without a company or a logo freezes none

- GIVEN a session with no `performedByCompanyId`, completed while the organization has no logo
- WHEN the session is read afterwards
- THEN its company name and logo key MUST be null

#### Scenario: A failed label read stores nothing

- GIVEN a draft whose labels cannot be read at completion
- WHEN it is completed
- THEN the call MUST fail, the session MUST remain `draft`, and no file MUST be stored under `review-signatures/`

#### Scenario: A draft or a rejected completion has no labels

- GIVEN a session still in `draft`, or one whose completion was rejected
- WHEN it is read
- THEN it MUST have none of the frozen labels

#### Scenario: The migration freezes the labels of the sessions already completed

- GIVEN `completed` sessions (with entries) and drafts exist before the migration runs
- WHEN the migration that adds the frozen labels runs
- THEN each `completed` session and its entries MUST carry the current letterhead, logo key, community name, company name, performer email and element identities, soft-deleted rows included, and each draft MUST carry none

#### Scenario: The migration names the sessions already completed

- GIVEN `completed` sessions and drafts exist before the migration runs
- WHEN the migration that adds `performerName` runs
- THEN each `completed` session MUST carry its performer's full name, and each draft MUST carry none

#### Scenario: A performer without a signature cannot sign

- GIVEN a technician with no registered signature and a draft whose gaps are all explained
- WHEN they complete the session
- THEN the response MUST be 409 with `{ code: SIGNATURE_REQUIRED }`, the session MUST remain `draft` and no file MUST be stored under `review-signatures/`

#### Scenario: A representative without a signature cannot sign either

- GIVEN a community representative with no registered signature and a draft whose gaps are all explained
- WHEN they complete the session
- THEN the response MUST be 409 with `{ code: SIGNATURE_REQUIRED }` and the session MUST remain `draft`

#### Scenario: A recorded signature whose file is gone cannot sign

- GIVEN a technician whose recorded signature file no longer exists, and who has not replaced it since
- WHEN they complete the session
- THEN the response MUST be 409 with `{ code: SIGNATURE_REQUIRED }` and the session MUST remain `draft`

#### Scenario: A signature replaced during the read is still found

- GIVEN a technician whose recorded signature file vanished because a replacement was recorded just before the read
- WHEN they complete the session
- THEN the new signature MUST be read once more and used, and the session MUST complete

#### Scenario: Signing copies the current signature to the session

- GIVEN a technician with a registered signature image of B bytes
- WHEN they complete a session S
- THEN the response MUST be 2xx, the recorded file under `review-signatures/<S.id>-` MUST hold exactly B and its key MUST be recorded on S

#### Scenario: Replacing the signature later leaves the signed session's copy unchanged

- GIVEN session S signed with the technician's signature B
- WHEN the technician uploads a different signature
- THEN the copy of S MUST still hold exactly B and its recorded key MUST be unchanged

#### Scenario: A write that lost the race removes the copy

- GIVEN the copy of the signature was stored and the completing write then finds the session no longer a draft
- WHEN the request ends
- THEN the copy MUST be deleted, the session MUST be unchanged by this request and the caller MUST get the error completion gave before this change

#### Scenario: A failed write keeps the copy

- GIVEN the copy of the signature was stored and the completing write then fails with an error
- WHEN the request ends
- THEN the copy MUST still be stored, unchanged, and the caller MUST get that error

#### Scenario: A gap is reported before a missing signature

- GIVEN a draft with an unexplained gap, completed by a performer with no signature
- WHEN they complete the session
- THEN the response MUST be 409 `UNREVIEWED_ELEMENTS_WITHOUT_REASON`, not `SIGNATURE_REQUIRED`

#### Scenario: The status is unchanged and no signed status exists

- GIVEN the status enum and the domain entity after this change
- WHEN they are inspected
- THEN no `signed` status and no `signedAt`/`signedById` field MUST exist, and a signed session MUST have the status `completed`
  (Previously: _The completion contract is unchanged_ and _No signed status or signature field exists_ stated that the request, its preconditions and the schema were identical before and after signing and that no signature column existed; the signature precondition and the `signatureStorageKey` column are the deliberate exception.)

#### Scenario: Not even an admin can reopen a signed session

- GIVEN a `completed` session
- WHEN a `SYSTEM_ADMIN` attempts to reopen, unsign or re-sign it by any available means
- THEN no such operation MUST exist or succeed, and the session MUST remain `completed` and unchanged

### Requirement: Open a Review Session Against a Community and a Specific Template

The system MUST allow an authorized user to open a review session by
choosing a community and a specific `active` **frozen** review template
(the caller identifies the template directly, not just its element type —
see "Element type resolves to exactly one template" below, since one
element type MAY have more than one `active` template across different
frequency lineages). The session MUST be bound to exactly one community
and exactly one such template. The session MUST start in `draft` status.
The session's element type and frequency MUST be derived from its bound
template and MUST NOT be stored as independent, separately settable
session inputs. When the named template is not currently `active`, or no
`active` template exists for the intended element type, the request MUST
be rejected with a clear, identifiable error and no session MUST be
persisted.

#### Scenario: A technician opens a session for an assigned community

- GIVEN a `MAINTENANCE_TECHNICIAN` is actively assigned to community C and an `active` frozen template exists for element type T
- WHEN they open a session for C and T
- THEN the response MUST be 2xx, a session MUST exist in `draft` status, and it MUST reference C and that template

#### Scenario: A representative opens a session through the identical flow

- GIVEN a `COMMUNITY_REPRESENTATIVE` is actively assigned to community C and an `active` frozen template that is not `ANNUAL` exists for element type T
- WHEN they open a session for C and that template using the same operation a technician uses
- THEN the response MUST be 2xx and the resulting session MUST be indistinguishable in shape from a technician-opened session

#### Scenario: No active template for the element type

- GIVEN no `active` template exists for element type T
- WHEN an authorized user attempts to open a session for community C and T
- THEN the request MUST be rejected with an identifiable error and no session row MUST be created

#### Scenario: A draft template can never back a session

- GIVEN element type T has a `draft` template and no `active` one
- WHEN an authorized user attempts to open a session for T
- THEN the request MUST be rejected and no session MUST reference the `draft` template

#### Scenario: Element type and frequency are derived, not supplied

- GIVEN a session bound to a template
- WHEN the session's element type and frequency are read
- THEN they MUST equal the template's, and no operation MUST allow setting them independently of the template

#### Scenario: Element type resolves to exactly one template

- GIVEN more than one `active` template exists for element type T across different frequency lineages
- WHEN a user opens a session for T
- THEN the system MUST NOT choose one arbitrarily; the requester MUST identify which template applies, or the request MUST be rejected

### Requirement: A Review Needs an Active Element of Its Type

A session MUST NOT be opened or completed when its community has no active
element of the template's element type. An element is active when it is
neither decommissioned nor soft-deleted. The request MUST be rejected with 409
and `{ code: NO_ACTIVE_ELEMENTS }`. Otherwise a signed review of nothing would
cover the quarter for elements added later (`review-schedule`).

When opening, the check MUST run after the community scope, `active` template
and annual review checks, and no session MUST be persisted. When completing,
it MUST run after the annual review check and before the signature check; the
session MUST remain a `draft`, nothing MUST be stored, and discarding it MUST
stay allowed.

#### Scenario: A type the community does not have cannot be reviewed

- GIVEN community C whose only active elements are extinguishers, and an `active` `BIE` template
- WHEN an assigned technician attempts to open a session for C and that template
- THEN the response MUST be 409 with `{ code: NO_ACTIVE_ELEMENTS }` and no session MUST be persisted

#### Scenario: Decommissioned and soft-deleted elements do not count

- GIVEN community C whose only elements of type T are decommissioned or soft-deleted
- WHEN an assigned technician attempts to open a session for C and a template of type T
- THEN the response MUST be 409 with `{ code: NO_ACTIVE_ELEMENTS }`

#### Scenario: The last element is decommissioned during the review

- GIVEN a `draft` session for community C and type T, whose only active element is then decommissioned
- WHEN the performer attempts to complete it, even with that element reviewed
- THEN the response MUST be 409 with `{ code: NO_ACTIVE_ELEMENTS }`, the session MUST remain a `draft` and no file MUST be stored under `review-signatures/`
- AND they MUST still be able to discard it

### Requirement: Annual Reviews Are Reserved for Maintenance Technicians

Only a `MAINTENANCE_TECHNICIAN` MUST be able to open or complete a session
whose template's frequency is `ANNUAL`, because RIPCI's Tabla II reserves
that tier for the manufacturer's or a maintenance company's staff, never
the owner or occupant
(`docs/compliance/ripci-extinguisher-maintenance-program.md`). Any other
role that can reach either operation MUST be rejected with 403 and
`{ code: ANNUAL_REVIEW_NOT_ALLOWED }`. One domain rule MUST decide both
operations and the templates that `GET /review-scope` offers, which MUST
NOT include an `ANNUAL` template for a role that cannot perform it. Other
frequencies MUST NOT be restricted by this rule.

When opening, the check MUST run after the community scope and the
`active` template checks, and no session MUST be persisted. When
completing, it MUST run where _Completion Is the Signing Act_ places it;
the session MUST remain a `draft` and nothing MUST be stored. Discarding
such a draft MUST stay allowed, and this rule MUST NOT restrict recording
answers or reasons on it.
(Previously: a `COMMUNITY_REPRESENTATIVE` could open and complete a
session for any `active` template. Changed by TD-57.)

#### Scenario: A technician performs an annual review

- GIVEN a `MAINTENANCE_TECHNICIAN` actively assigned to community C, with a registered signature, and an `active` `ANNUAL` template
- WHEN they open a session for C and that template, and complete it with every active element covered
- THEN both responses MUST be 2xx and the session MUST be `completed`

#### Scenario: A representative cannot open an annual review

- GIVEN a `COMMUNITY_REPRESENTATIVE` actively assigned to community C and an `active` `ANNUAL` template
- WHEN they attempt to open a session for C and that template
- THEN the response MUST be 403 with `{ code: ANNUAL_REVIEW_NOT_ALLOWED }` and no session MUST be persisted

#### Scenario: The opening checks run in order

- GIVEN a `COMMUNITY_REPRESENTATIVE` and an `ANNUAL` template
- WHEN they attempt to open a session for that template, either for a community they are not assigned to, or for their own community while the template is not `active`
- THEN the response MUST be 403 `COMMUNITY_NOT_IN_SCOPE` in the first case and 404 `ACTIVE_TEMPLATE_NOT_FOUND` in the second, never `ANNUAL_REVIEW_NOT_ALLOWED`

#### Scenario: A completed annual session stays not editable

- GIVEN a `completed` session of a `COMMUNITY_REPRESENTATIVE` bound to an `ANNUAL` template
- WHEN they attempt to complete it again
- THEN the response MUST be 409 `REVIEW_SESSION_NOT_EDITABLE`, not `ANNUAL_REVIEW_NOT_ALLOWED`

#### Scenario: A representative cannot sign an existing annual draft

- GIVEN a `draft` session of a `COMMUNITY_REPRESENTATIVE` bound to an `ANNUAL` template, with an unexplained gap
- WHEN they attempt to complete it
- THEN the response MUST be 403 with `{ code: ANNUAL_REVIEW_NOT_ALLOWED }`, not `UNREVIEWED_ELEMENTS_WITHOUT_REASON`, the session MUST remain `draft` and no file MUST be stored under `review-signatures/`
- AND they MUST still be able to discard it

#### Scenario: Annual templates are offered only to technicians

- GIVEN one `active` `QUARTERLY` template and one `active` `ANNUAL` template
- WHEN a `COMMUNITY_REPRESENTATIVE` and a `MAINTENANCE_TECHNICIAN` each request `GET /review-scope`
- THEN the representative MUST receive only the `QUARTERLY` template and the technician MUST receive both

### Requirement: A Session Records the Company on Whose Behalf It Was Performed

Every review session MUST carry the maintenance company of the user
performing it, recorded by the system **when the session is opened** and
never re-derived afterwards. The value MUST be a snapshot of the
performer's maintenance company at that moment, not a live reference to
it: once written it MUST be immutable for the life of the session, and a
later change to the performer's employment MUST NOT alter it.

The system MUST record it in the session's own creation path, not by
asking each caller to supply it: no route, client or use-case caller MUST
be able to set, override or omit it, and a session MUST NOT be created
carrying an attribution that differs from the performer's company at that
moment.

The value MAY be absent when the performing user has no maintenance
company, because that association is itself optional. An absent
attribution MUST be treated as "attributed to no company" by every
consumer — never as a wildcard (see `review-history`).

Pre-existing `completed` sessions MUST be attributed by a **one-time data
migration** using each performer's maintenance company at migration time.
This is explicitly best-effort: sessions whose performer had already
changed employer MUST be accepted as wrongly attributed, and the system
MUST NOT grow an employment-history mechanism, an attribution version
history or a correction path to repair them. No application code path
MUST write this column on a session whose status is not `draft`; the
backfill MUST occur as a migration only, and MUST NOT weaken _Completed
Sessions Are Immutable_.

#### Scenario: A newly opened session carries the performer's company

- GIVEN a `MAINTENANCE_TECHNICIAN` employed by company X opens a session for community C
- WHEN the created session is inspected
- THEN it MUST record X as the company on whose behalf it was performed

#### Scenario: A representative-opened session is attributed the same way

- GIVEN a `COMMUNITY_REPRESENTATIVE` opens a session through the identical flow
- WHEN the created session is inspected
- THEN it MUST record that user's maintenance company by the same rule, or no company if they have none

#### Scenario: The attribution never changes after the fact

- GIVEN a session opened by a technician employed by company X
- WHEN that technician is later reassigned to company Y, and the session is subsequently completed and read
- THEN the session MUST still record X, in `draft` and in `completed` alike

#### Scenario: No caller can supply or override the attribution

- GIVEN the request contracts, routes and use cases of the session write flow after this change
- WHEN they are inspected
- THEN none MUST accept a company identifier as input, and none MUST expose an operation that sets or changes a session's recorded performing company

#### Scenario: A performer with no company yields an absent attribution

- GIVEN a user with no maintenance company opens a session
- WHEN the created session is inspected
- THEN its recorded performing company MUST be absent, and the session MUST still be created successfully

#### Scenario: Pre-existing completed sessions are backfilled once

- GIVEN completed sessions that existed before this change
- WHEN the migration has been applied
- THEN each MUST carry its performer's maintenance company as of migration time, and no runtime code path MUST have written it

#### Scenario: Immutability of completed sessions is not weakened

- GIVEN a `completed` session after this change
- WHEN every application write path is enumerated
- THEN none MUST write, clear or change its recorded performing company, and every mutation attempt MUST still be refused by the domain layer

### Requirement: At Most One Open Draft Per Community, Template and User

The system MUST allow a user to hold at most **one** `draft` session for a
given (community, template) pair. An attempt to open a second one MUST be
rejected with an identifiable error, MUST NOT create a second session, and
MUST leave the existing draft untouched. The rule is per user: a different
user MAY hold their own draft for the same pair, and the same user MAY
hold drafts for different communities or different templates at once.

#### Scenario: A second draft for the same pair is rejected

- GIVEN user U holds a `draft` session for community C and template V
- WHEN U attempts to open another session for C and V
- THEN the request MUST be rejected with an identifiable error, no second session MUST be created, and U's existing draft MUST be unchanged

#### Scenario: Another user may hold their own draft for the same pair

- GIVEN user U holds a `draft` session for community C and template V, and user W is also actively assigned to C
- WHEN W opens a session for C and V
- THEN the request MUST succeed and W MUST hold a separate `draft` session

#### Scenario: The same user may hold drafts for different pairs

- GIVEN user U holds a `draft` session for community C and template V
- WHEN U opens a session for a different community, or for a different template of C
- THEN the request MUST succeed

#### Scenario: Completing frees the pair

- GIVEN user U's session for community C and template V is `completed`
- WHEN U opens a new session for C and V
- THEN the request MUST succeed

### Requirement: Only the Opener May Resume a Draft Session

The system MUST allow the user who opened a `draft` session — and only
that user — to resume it, with every previously recorded answer and
unreviewed-element reason intact. Any other user, including one actively
assigned to the same community, MUST be rejected. Handover of a session
between users is out of scope for this slice.

#### Scenario: The opener resumes with all prior work intact

- GIVEN user U opened a session and recorded answers for two elements before leaving
- WHEN U resumes that session later
- THEN the response MUST be 2xx and both elements' recorded answers MUST be returned unchanged

#### Scenario: Another assigned user cannot resume someone else's draft

- GIVEN user U holds a `draft` session for community C, and user W is also actively assigned to C
- WHEN W attempts to resume U's session
- THEN the request MUST be rejected and the session MUST be unchanged

#### Scenario: No handover operation exists

- GIVEN the API surface and use cases after this change
- WHEN they are inspected
- THEN none MUST transfer a session's ownership from one user to another

### Requirement: Own Session Reads Name Their Context

Each item of `GET /review-sessions` and the body of
`GET /review-sessions/:sessionId` MUST carry the community's name
(`communityName`), the bound template's name (`templateName`) and its
review frequency (`frequency`). Each recorded entry of the by-id read MUST
also carry its element's `elementCode` and `elementName`, including when
the element was decommissioned after it was recorded. A value that cannot
be resolved, such as the name of a soft-deleted community or element, MUST
be `null` and MUST NOT fail the read or drop the row. An element's code and
name MUST be `null` together or not at all.

`GET /review-sessions` still returns the caller's own drafts whatever
their current assignments are, but it MUST resolve a community's name only
while the caller is actively assigned to that community; otherwise
`communityName` MUST be `null`. The by-id read keeps its own rule: without
an active assignment it is rejected as a whole. These fields are only
added to the two reads: which sessions they return MUST NOT change, and
the `POST /review-sessions` response MUST NOT carry them. The names MUST
NOT be resolved through the review document's name lookup
(`review-document`).

#### Scenario: The list and the by-id read name the community, the template and the frequency

- GIVEN user U, actively assigned to community C, holds a `draft` session for C bound to a `QUARTERLY` template
- WHEN U reads their session list and that session by id
- THEN both MUST carry C's name, the template's name and `QUARTERLY`

#### Scenario: A recorded element is named

- GIVEN U recorded two elements in a session, and one of them was decommissioned afterwards
- WHEN U reads the session by id
- THEN both entries MUST carry their element's code and name

#### Scenario: The list does not name a community the caller is no longer assigned to

- GIVEN U holds a `draft` session for community C, and U's assignment to C has since been deactivated
- WHEN U reads their session list
- THEN the draft MUST still be listed, with `communityName` set to `null`

#### Scenario: What cannot be resolved is null

- GIVEN a draft whose community was soft-deleted while the caller's assignment to it stays active, with a recorded element that was soft-deleted
- WHEN the caller reads the session list and that session by id
- THEN both reads MUST succeed, the community name MUST be `null` in both, and the by-id read's entry MUST carry a `null` code and name

#### Scenario: Opening a session does not return the names

- GIVEN a user who may open a session
- WHEN `POST /review-sessions` succeeds
- THEN the response MUST NOT contain `communityName`, `templateName` or `frequency`

### Requirement: Discard a Draft Session

The system MUST allow the user who opened a `draft` session to discard it.
A discarded session MUST NOT be resumable and MUST free its (community,
template) pair for a new draft. Only a `draft` session MAY be discarded —
see _Completed Sessions Are Immutable_.

#### Scenario: The opener discards their draft

- GIVEN user U holds a `draft` session for community C and template V
- WHEN U discards it
- THEN the response MUST be 2xx, the session MUST NOT be resumable, and U MUST be able to open a new session for C and V

#### Scenario: Another user cannot discard someone else's draft

- GIVEN user U holds a `draft` session and user W is also actively assigned to the same community
- WHEN W attempts to discard U's session
- THEN the request MUST be rejected and the session MUST remain resumable by U

### Requirement: Photos of a Draft Review Session

The system MUST let the performer of a `draft` session attach photos to an
element of that session and delete them while the session is a `draft`.
The performer MUST be able to list and read the photos of their own
session in any status. A photo MUST belong to one element within one session (the
pair of session and element), never to an element's recorded entry, so
re-recording the element's answers MUST NOT change its photos. A photo
MUST only be added to an element the session could record an entry for (see
_Resolve an Element by Code Within the Session's Scope_); adding one to any
other element MUST be rejected as not found. Listing the photos of any other
element MUST return none, and a completed session's photos MUST stay
listable after their element is deactivated or deleted.

Only the session's performer MAY add, list, read or delete its photos,
through the same scope checks as every other session operation: an unknown
session, another user's session and a since-deactivated assignment MUST be
indistinguishable (not found). Add and delete MUST be refused once the
session is `completed`; a completed session's photos are fixed, but its
performer MAY still list and read them here (reading by everyone else who
may see a completed review belongs to `review-history`). Photos
MUST live as long as their session: nothing deletes them automatically,
and discarding a `draft` session MUST delete its photos, stored files
included.

The system MUST accept only JPEG images, decided by the content of the file
and not by its name or declared type, of at most 2 MiB (2 097 152 bytes),
and at most 3 photos per element per session. These limits MUST hold under
concurrent uploads: when several uploads for one element race, the number
of stored photos MUST NOT exceed 3, and a refused upload MUST leave no
stored file behind. No response MUST carry the storage key of a photo; a
photo is identified by its id and creation time only. A photo MUST be
served as `image/jpeg` with caching disabled, `nosniff` and a sandboxing
content security policy.

#### Scenario: The performer attaches a photo to an element

- GIVEN user U performs a `draft` session and element E is reviewable in it
- WHEN U uploads a JPEG of at most 2 MiB for E
- THEN the response MUST be 201 with the photo's id and creation time and no storage key, the file MUST be stored, and listing E's photos MUST return it

#### Scenario: The fourth photo of an element is refused

- GIVEN E already has 3 photos in the session
- WHEN U uploads another JPEG for E
- THEN the response MUST be 409 REVIEW_PHOTO_LIMIT_REACHED, E MUST still have exactly 3 photos, and no file MUST remain stored for the refused upload

#### Scenario: The limit counts per element

- GIVEN E has 3 photos in the session and element F has none
- WHEN U uploads a JPEG for F
- THEN the response MUST be 201

#### Scenario: Concurrent uploads never exceed the limit

- GIVEN E has no photos in the session
- WHEN several uploads for E arrive at the same time
- THEN exactly 3 MUST succeed, the others MUST be refused with REVIEW_PHOTO_LIMIT_REACHED, and E MUST have exactly 3 photos and 3 stored files

#### Scenario: A file that is not a JPEG is refused

- GIVEN U performs a `draft` session
- WHEN U uploads a PNG, even one declared as `image/jpeg`
- THEN the response MUST be 400 REVIEW_PHOTO_UNSUPPORTED_FORMAT and nothing MUST be stored

#### Scenario: A file over 2 MiB is refused

- GIVEN U performs a `draft` session
- WHEN U uploads a JPEG larger than 2 MiB
- THEN the response MUST be 413 REVIEW_PHOTO_TOO_LARGE and nothing MUST be stored, while a JPEG of exactly 2 MiB MUST be accepted

#### Scenario: A request without a usable file is refused

- GIVEN U performs a `draft` session
- WHEN U sends no file in the `file` field, or a malformed form
- THEN the response MUST be 400 (REVIEW_PHOTO_FILE_MISSING or REVIEW_PHOTO_UPLOAD_INVALID) and nothing MUST be stored

#### Scenario: An element outside the session's scope is refused

- GIVEN U performs a `draft` session for community C
- WHEN U uploads a photo for an element of another community, a decommissioned element, a soft-deleted element or an unknown id
- THEN every response MUST be 404 ELEMENT_NOT_FOUND and nothing MUST be stored

#### Scenario: Another user cannot reach someone else's photos

- GIVEN user U performs a `draft` session with photos and user W is also actively assigned to the same community
- WHEN W adds, lists, reads or deletes photos of U's session
- THEN every response MUST be 404 REVIEW_SESSION_NOT_FOUND and U's photos and files MUST be unchanged

#### Scenario: A photo is read only through its own session

- GIVEN U has a photo in session S1 and another `draft` session S2
- WHEN U reads that photo through S2, or reads an unknown photo id
- THEN the response MUST be 404 REVIEW_PHOTO_NOT_FOUND

#### Scenario: The performer reads a photo

- GIVEN U has a photo in a `draft` session
- WHEN U reads it
- THEN the response MUST be 200 `image/jpeg` with the stored bytes, `Cache-Control: no-store`, `X-Content-Type-Options: nosniff` and `Content-Security-Policy: default-src 'none'; sandbox`

#### Scenario: The performer deletes a photo from a draft

- GIVEN U has a photo in a `draft` session
- WHEN U deletes it
- THEN the response MUST be 204, the photo and its file MUST be gone, and deleting it again MUST be 404 REVIEW_PHOTO_NOT_FOUND

#### Scenario: A completed session's photos are fixed

- GIVEN U has a photo in a session that has been completed
- WHEN U uploads another photo or deletes that one
- THEN each response MUST be 409 REVIEW_SESSION_NOT_EDITABLE and the photo and its file MUST be unchanged

#### Scenario: The performer still reads a completed session's photos

- GIVEN U has a photo in a session that has been completed
- WHEN U lists that element's photos or reads the photo
- THEN each response MUST be 200 with the photo

#### Scenario: Listing photos of an element outside the session's scope returns none

- GIVEN U performs a session for community C
- WHEN U lists the photos of an element of another community or an unknown id
- THEN the response MUST be 200 with an empty list

#### Scenario: A completed session's photos stay listable after their element is deactivated

- GIVEN U has a photo of element E in a completed session, and E is then deactivated
- WHEN U lists E's photos in that session
- THEN the response MUST be 200 with the photo

#### Scenario: Discarding a draft deletes its photos and files

- GIVEN U has a `draft` session with photos, and another session with photos
- WHEN U discards the draft
- THEN the response MUST be 2xx, the discarded session's photos and stored files MUST be gone, and the other session's photos and files MUST be unchanged

### Requirement: Orphan Photo and Signature Files Are Swept

A photo's stored file can outlive its row: the process can stop between
storing the file and inserting the row, and a file delete after a photo
delete or a discard can fail (it is logged, never thrown). The system MUST
therefore delete, on its own, every stored file under `review-photos/` that
no `ReviewPhoto` row references and that was stored more than one hour
earlier. The hour keeps an upload in progress (file stored, row not yet
inserted) safe. A file that a row references MUST NEVER be deleted by the
sweep, whatever its age. The sweep MUST run a few minutes after the API
starts and then every 24 hours, MUST NOT delay start-up or requests, and
MUST log how many files it deleted. A file it cannot delete, or a sweep that
fails, MUST be logged and MUST NOT stop later sweeps. When old files exist
but there is no `ReviewPhoto` row at all, the sweep MUST delete nothing and
MUST log a warning: that state points at a database that does not match the
files (for example an empty one after a failed restore), and deleting would
wipe every photo.

The sweep MUST also delete what a photo write interrupted before it finished
leaves under `review-photos/` (the process stopped while storing the file),
once that write started more than one hour earlier, and MUST log how many it
deleted. Such a leftover is never a photo, so it MUST be deleted even when no
`ReviewPhoto` row exists at all. A failure to delete these leftovers MUST be
logged and MUST NOT stop the rest of the sweep. A complete stored file MUST
NOT be treated as such a leftover. (Added by EN-234.)

The sweep MUST also cover `review-signatures/`. Signing a session stores the
session-owned copy of the performer's signature there before the write that
completes the session, so the process can stop between the two, a copy
whose completing write failed with an error is kept, and a copy whose
completion lost a race is deleted again only on a best-effort basis.
A file under `review-signatures/` that no `ReviewSession` records as its
signature copy, and that was stored more than one hour earlier, MUST be
deleted; a recorded copy MUST NEVER be deleted, whatever its age. Every rule
above applies to that directory on its own: the one-hour age, the logged
count, a failed delete logged without stopping the others, the interrupted
writes, and the guard, which compares against sessions that record a
signature copy: when old files exist under `review-signatures/` but no
session records a signature copy at all, nothing there MUST be deleted and a
warning MUST be logged. The two directories MUST be swept one after the
other, and a failed sweep of one MUST be logged and MUST NOT stop the sweep
of the other. (Added by EN-244.)

#### Scenario: An old file with no row is deleted

- GIVEN a file under `review-photos/` stored two hours ago
- AND no `ReviewPhoto` row references it
- WHEN the sweep runs
- THEN the file MUST be deleted

#### Scenario: A recent file with no row is kept

- GIVEN a file under `review-photos/` stored ten minutes ago, with no row
- WHEN the sweep runs
- THEN the file MUST be kept

#### Scenario: A file with a row is kept

- GIVEN a photo stored a year ago whose row still exists
- WHEN the sweep runs
- THEN its file MUST be kept

#### Scenario: Nothing is deleted when no photo row exists

- GIVEN files under `review-photos/` stored days ago
- AND no `ReviewPhoto` row exists at all
- WHEN the sweep runs
- THEN no file MUST be deleted and a warning MUST be logged

#### Scenario: A failed delete does not stop the sweep

- GIVEN two orphan files, the first of which cannot be deleted
- WHEN the sweep runs
- THEN the failure MUST be logged and the second file MUST still be deleted

#### Scenario: An old interrupted photo write is deleted

- GIVEN a photo write under `review-photos/` that started two hours ago and
  never finished
- AND another that started ten minutes ago
- WHEN the sweep runs
- THEN the first MUST be deleted and the second MUST be kept
- AND the number deleted MUST be logged

#### Scenario: Interrupted writes are deleted even with no photo row

- GIVEN an interrupted photo write that started two hours ago
- AND no `ReviewPhoto` row exists at all
- WHEN the sweep runs
- THEN the interrupted write MUST be deleted
- AND stored files MUST NOT be deleted

#### Scenario: An old signature copy no session records is deleted

- GIVEN a file under `review-signatures/` stored two hours ago
- AND no `ReviewSession` records it as its signature copy
- AND another session records a signature copy
- WHEN the sweep runs
- THEN the file MUST be deleted

#### Scenario: A recorded signature copy is kept

- GIVEN a session signed a year ago whose signature copy is under
  `review-signatures/`
- WHEN the sweep runs
- THEN its signature copy MUST be kept

#### Scenario: No signature copy is deleted when no session is signed

- GIVEN files under `review-signatures/` stored days ago
- AND no `ReviewSession` records a signature copy at all
- WHEN the sweep runs
- THEN no file under `review-signatures/` MUST be deleted and a warning MUST
  be logged

#### Scenario: A failed photo sweep does not stop the signature copy sweep

- GIVEN the sweep of `review-photos/` fails
- WHEN the sweep runs
- THEN the failure MUST be logged
- AND the sweep of `review-signatures/` MUST still run

### Requirement: Resolve an Element by Code Within the Session's Scope

Within a `draft` session, the system MUST resolve a submitted element
`code` to exactly one element and present that element's questions. The
resolution MUST succeed only when the element belongs to the session's
community, is of the session's element type, is active (not
decommissioned), and is not soft-deleted. Every other outcome MUST be
rejected under _Rejected Codes Are Indistinguishable_. A failed resolution
MUST persist nothing and MUST leave the session untouched.

#### Scenario: A valid in-scope code resolves and presents questions

- GIVEN a `draft` session for community C and element type T, and an active element E in C of type T with `code` X
- WHEN the user submits X
- THEN the response MUST be 2xx, MUST identify E, and MUST present the session template's questions for E

#### Scenario: A rejected code persists nothing

- GIVEN a `draft` session with two elements already answered
- WHEN the user submits a code that cannot be resolved in scope
- THEN the request MUST be rejected, and the session's status and recorded answers MUST be byte-for-byte unchanged

#### Scenario: No bare global code lookup is exposed

- GIVEN the API surface after this change
- WHEN it is inspected
- THEN no operation MUST return an element from a `code` alone, without a session scope or an equivalent community-and-element-type constraint

### Requirement: Rejected Codes Are Indistinguishable

This is a security requirement, not a UX preference: `code` is globally
unique across the installation, so a distinguishable "exists, but not
yours" response would let any authorized user enumerate other companies'
communities and elements by guessing codes.

The system MUST reject **all** of the following with the _same_ HTTP
status and the _same_ error code and message, carrying no field, hint or
payload difference between them:

| Rejected input                               |
| -------------------------------------------- |
| A code matching no element at all            |
| A code of an element in another community    |
| A code of an element of another element type |
| A code of a decommissioned element           |
| A code of a soft-deleted element             |

No distinct error code MUST exist for any of these cases, and no response
MUST disclose that the code exists elsewhere in the installation. No audit
or logging mechanism for failed lookups is introduced by this slice.

#### Scenario: A foreign-community code behaves exactly like a nonsense code

- GIVEN a `draft` session for community C, and an active element E in a different community with `code` X
- WHEN the user submits X, and separately submits a well-formed code matching no element
- THEN both responses MUST have the identical status, identical error code and identical message

#### Scenario: A wrong-element-type code behaves exactly like a nonsense code

- GIVEN a `draft` session for community C and element type T, and an element in C of a different element type with `code` X
- WHEN the user submits X, and separately submits a well-formed code matching no element
- THEN both responses MUST be identical in status, error code and message

#### Scenario: A decommissioned element's code behaves exactly like a nonsense code

- GIVEN a `draft` session for community C and element type T, and a decommissioned element in C of type T with `code` X
- WHEN the user submits X, and separately submits a well-formed code matching no element
- THEN both responses MUST be identical in status, error code and message

#### Scenario: A soft-deleted element's code behaves exactly like a nonsense code

- GIVEN a soft-deleted element in the session's community and element type with `code` X
- WHEN the user submits X, and separately submits a well-formed code matching no element
- THEN both responses MUST be identical in status, error code and message

#### Scenario: No "exists but not yours" error code exists

- GIVEN the application's declared error codes after this change
- WHEN they are inspected
- THEN none MUST distinguish an out-of-scope element from an unknown code

#### Scenario: No failed-lookup audit trail is introduced

- GIVEN the schema and use cases after this change
- WHEN they are inspected
- THEN no table, record or logging mechanism MUST capture rejected code lookups

### Requirement: Sessions Render the Template's Frozen Snapshot

The questions a session presents — their wording, their set and their
order — MUST come from the bound template's activation snapshot, never
from the live `ChecklistQuestion` pool. Editing, soft-deleting or
reordering pool questions after a session opens MUST NOT change what that
session presents, at any later point in its life, including after it is
completed.

#### Scenario: Editing the live pool does not change an open session

- GIVEN a `draft` session bound to template V whose snapshot contains question Q with wording W
- WHEN a `SYSTEM_ADMIN` edits Q's live wording to W2 and the user then resolves an element in that session
- THEN the presented wording for Q MUST still be W

#### Scenario: Soft-deleting a pool question does not shrink an open session

- GIVEN a `draft` session bound to template V whose snapshot contains question Q
- WHEN a `SYSTEM_ADMIN` soft-deletes Q from the live pool and the user then resolves an element in that session
- THEN Q MUST still be presented, in its snapshotted position

#### Scenario: A completed session reads back as it was answered

- GIVEN a `completed` session and subsequent edits to the live question pool
- WHEN the session's recorded answers are read afterwards
- THEN each answer MUST still be paired with the snapshotted wording that was answered

### Requirement: Record an Element's Answers

Within a `draft` session, the system MUST record an answer of `YES`, `NO`
or `NOT_APPLICABLE` for every question in the session template's frozen
snapshot for a resolved element. The recording MUST be durable
immediately, independently of whether the session is ever completed. A
session MUST hold at most one review record per element. A recording MUST
be rejected when it omits a snapshot question, when it carries a question
that is not in the snapshot, or when it carries a value outside the three
declared ones. Recording MUST be possible only while the session is
`draft`.

#### Scenario: An element's answers are durable immediately

- GIVEN a `draft` session with element E resolved
- WHEN the user records answers for every snapshot question of E and the session is never completed
- THEN reading the session afterwards MUST return E's answers exactly as recorded

#### Scenario: Re-recording corrects rather than duplicating

- GIVEN element E already has recorded answers in a `draft` session
- WHEN the user records answers for E again in that session
- THEN the session MUST still hold exactly one review record for E, carrying the latest values

#### Scenario: An incomplete answer set is rejected

- GIVEN a `draft` session with element E resolved and a snapshot of N questions
- WHEN the user submits answers for fewer than N of them
- THEN the request MUST be rejected and no partial record MUST be persisted for E

#### Scenario: An unknown question is rejected

- GIVEN a `draft` session with element E resolved
- WHEN the user submits an answer for a question that is not in the session template's snapshot
- THEN the request MUST be rejected and nothing MUST be persisted

#### Scenario: An out-of-range answer value is rejected

- GIVEN a `draft` session with element E resolved
- WHEN the user submits any answer value other than `YES`, `NO` or `NOT_APPLICABLE`
- THEN the request MUST be a 4xx validation error and nothing MUST be persisted

### Requirement: An Unreviewed Element Requires a Recorded Reason

The system SHALL require and record a non-empty reason whenever an element
within a session's scope is left unreviewed. A request to leave an element
unreviewed without a reason MUST be rejected and MUST persist nothing.
Recording a reason MUST NOT count the element as reviewed.

This requirement is stated in terms of observable behaviour only. The
reason is persisted on the per-element review record
(`ElementReviewEntry.observations`), settled by `sdd-design`.

#### Scenario: An element is left unreviewed with a reason

- GIVEN a `draft` session for community C and element type T, containing active element E
- WHEN the user marks E unreviewed with the reason "sealed room, no access"
- THEN the response MUST be 2xx, and reading the session MUST report E as unreviewed together with that reason

#### Scenario: An empty or missing reason is rejected

- GIVEN a `draft` session containing active element E
- WHEN the user attempts to mark E unreviewed with no reason, or with a blank one
- THEN the request MUST be rejected and nothing MUST be persisted for E

#### Scenario: An unreviewed element is not counted as reviewed

- GIVEN element E is marked unreviewed with a reason
- WHEN the session's reviewed elements are read
- THEN E MUST NOT appear among them

### Requirement: Complete a Session With Explained Gaps Only

The system MUST allow completing a `draft` session **without** having
reviewed every active element of its community and element type — locked
rooms and blocked access are the field reality. Completion MUST be
rejected when any active, non-soft-deleted element of the session's
community and element type is neither reviewed nor carries a recorded
unreviewed reason. Completion MUST transition the session to `completed`.
Decommissioned and soft-deleted elements MUST NOT be required for
completion. Before the coverage rule, completion checks that the
performer's role may perform the review (_Annual Reviews Are Reserved for
Maintenance Technicians_) and that the community still has an active element
of the type (_A Review Needs an Active Element of Its Type_). It also requires the performer's registered
signature, checked after the coverage rule (_Completion Is the Signing
Act_).
(Previously: completion had no signature precondition.)

#### Scenario: A partial session with explained gaps completes

- GIVEN community C has 5 active elements of type T, 3 reviewed in the session and 2 marked unreviewed with reasons
- WHEN the user completes the session
- THEN the response MUST be 2xx and the session's status MUST be `completed`

#### Scenario: An unexplained gap blocks completion

- GIVEN community C has 5 active elements of type T and the session has 3 reviewed and 2 with neither answers nor a reason
- WHEN the user attempts to complete the session
- THEN the request MUST be rejected with an identifiable error and the session MUST remain `draft`

#### Scenario: A fully reviewed session completes

- GIVEN every active element of the session's community and element type has recorded answers
- WHEN the user completes the session
- THEN the response MUST be 2xx and the status MUST be `completed`

#### Scenario: Decommissioned and soft-deleted elements do not block completion

- GIVEN community C has active elements all reviewed, plus a decommissioned element and a soft-deleted one of the same type
- WHEN the user completes the session
- THEN the response MUST be 2xx, and no reason MUST be required for the decommissioned or soft-deleted elements

### Requirement: Completed Sessions Are Immutable

A session whose status is not `draft` MUST be permanently immutable. No
role — **including `SYSTEM_ADMIN`** — MUST be able to edit it, reopen it,
record further answers or unreviewed reasons against it, discard it,
soft-delete it or hard-delete it. This MUST be enforced by the domain
layer, so that it holds regardless of which route, use case or repository
method is used to reach the session.

#### Scenario: Answering a completed session is rejected

- GIVEN a `completed` session
- WHEN any user attempts to record answers for an element in it
- THEN the request MUST be rejected with an identifiable error and the session MUST be unchanged

#### Scenario: Reopening a completed session is rejected

- GIVEN a `completed` session
- WHEN any user attempts to transition it back to `draft`
- THEN the request MUST be rejected and the status MUST remain `completed`

#### Scenario: A SYSTEM_ADMIN cannot delete a completed session

- GIVEN a `completed` session
- WHEN a `SYSTEM_ADMIN` attempts to delete or discard it by any available means
- THEN the request MUST be rejected and the session MUST still exist with its answers intact

#### Scenario: Discarding is refused for a completed session

- GIVEN a `completed` session
- WHEN its opener attempts to discard it
- THEN the request MUST be rejected

#### Scenario: Immutability holds below the controller

- GIVEN the domain layer is exercised directly, bypassing routes and guards
- WHEN a mutation is attempted against a session whose status is not `draft`
- THEN the domain MUST refuse it

### Requirement: Review Records Carry No Deletion Path

Review records are compliance evidence: the system MUST NOT provide a soft
delete or a hard delete for a review session, an element's review record,
or an answer. No `deletedAt` column MUST exist on any of the three new
review tables (ADR-010's stricter rule for review records). Removing a
`draft` session is the only removal path that exists, either because its
opener discards it or because a system admin erases the personal data of the
deactivated user who opened it (`user-management`, _Erase the Personal Data
of a Deactivated User_). It MUST NOT be reachable for any other status.

#### Scenario: No deletedAt exists on the review tables

- GIVEN the migrated schema
- WHEN the three review tables are inspected
- THEN none MUST carry a `deletedAt` column

#### Scenario: Erasing a user removes only their drafts

- GIVEN a deactivated user with a `draft` session that has a photo, and a `completed` session
- WHEN a system admin erases that user's personal data
- THEN the draft, its photo and the photo's file MUST be deleted
- AND the `completed` session, its records, photos and signature copy MUST stay unchanged

#### Scenario: No delete operation is exposed

- GIVEN the API surface, use cases and repository ports after this change
- WHEN they are inspected
- THEN none MUST delete an element's review record or an individual answer

### Requirement: Adjacent Review Capabilities Are Not Introduced

Sessions existing makes history, scheduling and signing feel adjacent.
Reading completed sessions ships in the separate `review-history`
capability — now for the per-performer, per-community, per-company,
installation-wide **and capability-gated manager** scopes — and is
therefore no longer deferred wholesale. Signing now ships as completion
itself (_Completion Is the Signing Act_), and the printable review
document ships in the separate `review-document` and
`review-document-ui` capabilities. The read-only due and overdue list
(FR-009 slice 1) ships in the separate `review-schedule` and
`review-schedule-ui` capabilities. Everything below still MUST NOT be
introduced, and none of it MUST be introduced by **this** capability,
which still owns the write flow only and whose own reads MUST stay
byte-unchanged, apart from the fields that _Own Session Reads Name Their
Context_ adds.
(Previously: its own reads had to stay byte-unchanged, with no
exception.)
(Previously: the FR-008 row deferred global review visibility for
`MANAGER` — any `ManagerCapability` / `User.managerCapabilities` /
`VIEW_ALL_REVIEWS` mechanism and any `MANAGER` review visibility rule —
which `review-history` now implements, leaving only per-element history
deferred. The FR-010 row forbade any code path to `signed` and **any**
document, PDF or export generation anywhere. It is narrowed, not
deleted: a `signed` status stays forbidden, and document generation is
forbidden **in this capability** only, the review document now being a
read-only data request owned by `review-document`, itself barred from
producing any PDF, file or email. The FR-008 row's capability clause and
the FR-009 row are now narrowed in the same way, see below.)

| Deferred to                                                                             | Must not exist                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| --------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| FR-008 (closed — per-element history shipped in `review-history` / `review-history-ui`) | Per-element history — any query, route, page or use case in **this** capability's own routes, use cases or repository reads returning one inspectable element's past reviews; that surface belongs to `review-history` and `review-history-ui` instead. Any cross-session query in **this** capability's own routes, use cases or repository reads, including any company-scoped, installation-wide or capability-gated one. Any `managerCapabilities` or `VIEW_ALL_REVIEWS` reference inside this capability: the manager capability MUST affect the `review-history` read and the `review-schedule` read only, and MUST grant nothing on this capability's write flow |
| FR-009                                                                                  | Within **this** capability's own routes, use cases and repository reads: scheduling service, due dates, overdue lists, cadence rules or reminders. The read-only due and overdue list belongs to `review-schedule`; reminders, notifications and any scheduled job remain deferred everywhere                                                                                                                                                                                                                                                                                                                                                                           |
| FR-010                                                                                  | Any `signed` status or any code path transitioning a session to it; any signing operation other than completion; any document read, PDF, file or export generation in **this** capability's own routes, use cases or repository reads — the review document belongs to `review-document`; any email or sending path; a signature image or signer name (slice 2)                                                                                                                                                                                                                                                                                                         |
| —                                                                                       | Attachments other than review photos (EN-164), per-answer free-text notes, defect or incident records, corrective actions, notifications                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |

(Previously, FR-008 row: "the manager capability MUST affect the
`review-history` read only". FR-009 row: "Scheduling service, due dates,
overdue lists, cadence rules or reminders", unqualified, forbidding them
anywhere.)

#### Scenario: The one installation-wide read lives in review-history, not here

- GIVEN this capability's own routes, pages, use cases and repository reads after this change
- WHEN they are inspected
- THEN none MUST contain a review read unscoped across the installation — the single such read MUST belong to `review-history` and MUST be reachable only by a `SYSTEM_ADMIN` or a `MANAGER` whose `VIEW_ALL_REVIEWS` capability resolved affirmatively

#### Scenario: No capability mechanism reaches this capability

- GIVEN the routes, pages, use cases and repository queries of this capability after this change
- WHEN they are searched for `ManagerCapability`, `managerCapabilities` or `VIEW_ALL_REVIEWS`
- THEN none MUST be found — the capability MUST live in the users, review-history and review-schedule capabilities only, and `MANAGER` MUST hold no write access here, granted or not
  (Previously: "the users and review-history capabilities only".)

#### Scenario: This capability's two GET routes widen to MANAGER as an accepted, unrelated consequence

- GIVEN `GET /review-sessions` (the draft-resume list) and `GET /review-sessions/:sessionId` (the performer-scoped read), both gated by `reviewSession:read` and both belonging to this capability, not to `review-history`
- WHEN an authenticated `MANAGER` — granted or ungranted, since neither route consults `VIEW_ALL_REVIEWS` — calls either route
- THEN the response MUST be `200`/`404` rather than `403`; this is an accepted, named consequence of `authorization`'s unconditional `reviewSession:read` grant to `MANAGER` (see the `authorization` delta's _The Manager Becomes Operational…_ requirement), not a capability-gated read, and it MUST NOT be treated as license to add a capability check, a company scope, or any cross-session query to either route — they remain performer-scoped and status-agnostic exactly as shipped

#### Scenario: The company scope lives in review-history, not here

- GIVEN this capability's own routes, use cases and repository reads after this change
- WHEN they are inspected
- THEN none MUST contain a company-scoped review query — this capability's only contact with the performing company MUST be writing the attribution when a session is opened

#### Scenario: The per-element review history read lives in review-history, not here

- GIVEN this capability's own routes, pages, use cases and repository queries after this change
- WHEN they are searched for a query, route, page or use case returning the past reviews of a single inspectable element
- THEN none MUST be found there — the per-element read MUST belong to `review-history` and `review-history-ui` instead, reached through the routes and page shipped there
  (Previously: _No per-element review history surface exists_ — unqualified, forbidding the feature outright. Per-element history shipped as part of `review-history-per-element`, deliberately outside this capability's own surface, which is what this scenario now asserts.)

#### Scenario: This capability's own surface adds no cross-session query

- GIVEN the routes, use cases and repository reads belonging to the field write flow after this change
- WHEN they are inspected
- THEN each MUST still read at most the caller's own session — the shipped performer-scoped, status-agnostic by-id read keeps its scope exactly as it is, and _Own Session Reads Name Their Context_ only adds names to it — and every read of a session the caller did not perform, and every cross-session list of completed sessions, MUST live in the `review-history` capability instead

#### Scenario: No scheduling or due-date logic exists in this capability

- GIVEN this capability's own routes, use cases and repository reads after this change
- WHEN they are searched for due dates, overdue detection, cadence or reminders
- THEN none MUST be found — the due and overdue computation MUST belong to `review-schedule`, and no reminder, notification or scheduled job MUST exist anywhere
  (Previously: "the shipped code", anywhere, with no qualifier; the title read "No scheduling or due-date logic exists".)

#### Scenario: No path reaches a signed session

- GIVEN the session status transitions implemented after this change
- WHEN they are enumerated
- THEN no reachable code path MUST transition a session to `signed`, and this capability's own routes, use cases and repository reads MUST contain no document read, export or document generation
  (Previously: also required that no export or document generation exist anywhere; the review document now exists, owned by `review-document`.)

#### Scenario: The review document lives in review-document, not here

- GIVEN this capability's own routes, use cases and repository reads after this change
- WHEN they are searched for a read returning a review document, letterhead or organization-profile data
- THEN none MUST be found — that read MUST belong to `review-document`

#### Scenario: No per-answer attachments or notes exist

- GIVEN the answer contract after this change
- WHEN it is inspected
- THEN it MUST carry an answer value only, with no photo, attachment or free-text note field (review photos belong to the element within the session, never to an answer; see _Photos of a Draft Review Session_)
