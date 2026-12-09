# Review Document

## Purpose

The signed record of one completed review (FR-010, slice 1 of 2): a
single scoped, read-only request that returns **as data** everything a
printable review document needs — the organization letterhead, the
session's reference data, the recorded record and the signature — for
one `completed` session. Who may open it is **exactly** who may open the
same session in review history (`review-history`, five scopes); nothing
is widened and no new permission exists.

Signing itself is not a new operation: a session is signed by completing
it (`review-session-management`, _Completion Is the Signing Act_). The
printable page is owned by `review-document-ui`.

The text reference labels it shows are the ones frozen on the session when it
was completed (_Reference Labels Are Frozen at Completion_). Out of scope: any
PDF, file, download or email. The organization logo is shown through the
document since organization-logo (_The Document Carries the Organization
Logo_), and the signer's signature image since reviewer-signature (_The
Document Carries the Session Signature_).
(Previously: also out of scope were "any logo" and the signature image.)

## Requirements

### Requirement: Read the Review Document of One Completed Session

The system MUST let an authorized caller read the review document of one
`completed` session by its identifier. A successful response MUST carry
four parts, returned as structured data:

| Part            | Required content                                                                                                                                                                                                                                                                    |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Letterhead      | The `name`, `legalName`, `taxId`, `address`, `phone` and `email` of the organization profile frozen on the session at completion, verbatim — blank values as empty strings, no substitution and no completeness flag — and `hasLogo` (_The Document Carries the Organization Logo_) |
| Session data    | The community's name as frozen at completion, the template's element type, frequency, name and version, the session's `startedAt` and `completedAt`, and the attributed maintenance company's name as frozen at completion when the session carries one                             |
| Recorded record | Every entry the history read-back returns for that session — each with its element's `code`, `name` and `location` as frozen at completion, its answers paired with the snapshotted question wording, and, for an unreviewed element, its recorded reason                           |
| Signature       | The signer, identified by the performer's email and by the full name, both frozen at completion (`performedByName`, _The Document Carries the Signer's Name_), the signing date, equal to `completedAt`, and `hasSignature` (_The Document Carries the Session Signature_)          |

The recorded record MUST match _Scoped Read-Back of One Historical
Session_ for the same session in its **entry set, answers, snapshotted
wording and unreviewed reasons** — no reduced, added or role-specific
variant. **Element identity deliberately differs**: the history read-back
resolves codes from the currently active elements only and shows the
neutral label for a deactivated or soft-deleted element, whereas the
document shows the code, name and location frozen on each entry (below).

Its **order** MUST be deterministic: entries by their frozen element code
ascending, entries lacking a code **last**; ties — including among
code-less entries — broken by the entry's recorded time, then by its
identifier; each entry's answers by the frozen template's question
`order`. Only the document read applies this ordering; the history
read-back's content and order MUST be unchanged by this change. The read
MUST NOT mutate any persisted state.

Reference data MUST NOT disappear because its owner changed or was removed
after completion: the community, maintenance company, performer email and
element labels come from the values frozen on the session and its entries
(_Reference Labels Are Frozen at Completion_), whatever later happens to
their owners. The neutral "unknown element" label is a defensive fallback
only, for an entry whose element had no row when the session was completed.
A session with no attributed company MUST return no company, not an
error.

#### Scenario: The document carries all four parts

- GIVEN a `completed` session with answered elements, one unreviewed element with a reason, and an attributed company
- WHEN an in-scope caller reads its document
- THEN the response MUST be 2xx and MUST carry the letterhead, the session data, every entry with snapshotted wording or its reason, and the signer's email with `completedAt` as the signing date

#### Scenario: The recorded record matches the history read-back

- GIVEN a caller who can open session S in review history
- WHEN they read S's document and S's history detail
- THEN both MUST carry the same set of entries keyed by `inspectableElementId`, with identical answers per `questionId` (order excepted: the document orders them by question order), snapshotted wording and unreviewed reasons

#### Scenario: Element identity may differ from the history read-back

- GIVEN a `completed` session S one of whose elements was deactivated after completion
- WHEN a caller reads S's history detail and S's document
- THEN the history detail MUST show that entry under the neutral label, exactly as before this change, while the document MUST identify it by the `code`, `name` and `location` frozen at completion

#### Scenario: Entries and answers are returned in a deterministic order

- GIVEN a `completed` session whose elements were recorded in an arbitrary order and whose template defines a question order
- WHEN its document is read twice
- THEN both responses MUST list entries ordered by element code ascending, with entries lacking a code last (ties, including among code-less entries, broken by recorded time then entry id), and each entry's answers ordered by the template's question `order`, identically on both reads

#### Scenario: The history read-back is unchanged

- GIVEN the same session's history detail read before and after this change
- WHEN the two are compared
- THEN its content and its order MUST be identical

#### Scenario: A session without an attributed company has no company

- GIVEN a `completed` session carrying no performing-company attribution
- WHEN an in-scope caller reads its document
- THEN the response MUST be 2xx and MUST carry no maintenance company

#### Scenario: Deleted context still labels the document

- GIVEN a `completed` session whose community, attributed company and performer were soft-deleted after completion
- WHEN a `SYSTEM_ADMIN` reads its document
- THEN the community and company MUST still be named and the signer MUST still be identified by email, with the values frozen at completion

#### Scenario: A decommissioned or soft-deleted element still labels its entry

- GIVEN a `completed` session one of whose elements was deactivated, and another of whose elements was soft-deleted, after completion
- WHEN its document is read
- THEN both entries MUST still be returned with their answers or reason, each identified by the `code`, `name` and `location` frozen at completion

#### Scenario: An entry with no frozen labels falls back to the neutral label

- GIVEN a `completed` session one of whose entries has no frozen labels, because its element had no row when the session was completed
- WHEN its document is read
- THEN that entry MUST still be returned with its answers or reason, and its element identity MUST be the neutral "unknown element" label

#### Scenario: A blank profile does not block the document

- GIVEN the organization profile has never been edited
- WHEN an in-scope caller reads any completed session's document
- THEN the response MUST be 2xx with all six letterhead fields as empty strings and no completeness flag

#### Scenario: A session completed before this change is signed by its performer

- GIVEN a session completed before this change was deployed
- WHEN its document is read
- THEN the signer MUST be its performer and the signing date its `completedAt`, with no backfill having run

#### Scenario: Reading the document changes nothing

- GIVEN a `completed` session
- WHEN its document is read any number of times
- THEN its status, entries, answers and observations MUST be byte-for-byte unchanged

### Requirement: Document Visibility Is Exactly the Review-History Scope

The document read MUST be reachable **if and only if** the history
detail read of the same session is reachable by the same caller, across
all five scopes (`review-history`): a `MAINTENANCE_TECHNICIAN` for the
sessions they performed, a `COMMUNITY_REPRESENTATIVE` for sessions on
communities they are actively assigned to **and for sessions they
performed themselves, with or without an active assignment**, a
`MAINTENANCE_COMPANY_MANAGER` for sessions attributed to their own
company, a `SYSTEM_ADMIN` for any, and a `MANAGER` holding
`VIEW_ALL_REVIEWS` for any.
(Previously: a `COMMUNITY_REPRESENTATIVE` only for sessions on communities they are actively assigned to.)

A session that is out of scope, nonexistent, or not `completed` MUST be
rejected with `404 REVIEW_SESSION_NOT_FOUND`, identical in status, code
and message to the history detail read's rejection. A `MANAGER` without
the capability MUST receive that `404` for every session, before any
review-session data access.

The read MUST be gated by the existing `reviewSession:read` permission.
No permission, `Permission` member, `ROLE_PERMISSIONS` grant or
capability MUST be added **by this read**.
(Previously: "MUST be added", unqualified. Later slices, such as the
review-schedule read, add their own permission; this requirement governs the
review-document read only.)

#### Scenario: Each of the five scopes reads an in-scope document

- GIVEN a technician, a representative, a company manager, a `SYSTEM_ADMIN` and a `MANAGER` holding `VIEW_ALL_REVIEWS`, each with a `completed` session in their history scope
- WHEN each reads that session's document
- THEN each response MUST be 2xx

#### Scenario: Document and history detail agree for every caller

- GIVEN any caller and any session identifier
- WHEN the caller requests the session's history detail and its document
- THEN both MUST produce the identical outcome

#### Scenario: Out-of-scope, nonexistent and draft are indistinguishable

- GIVEN a `completed` session outside the caller's scope, an identifier matching no session, and a `draft` in the caller's own scope
- WHEN the caller reads the document of each
- THEN all three MUST be `404 REVIEW_SESSION_NOT_FOUND`, identical in status, code and message

#### Scenario: An ungranted manager reads no document

- GIVEN a `MANAGER` holding no capability and any `completed` session
- WHEN they read its document
- THEN the response MUST be `404 REVIEW_SESSION_NOT_FOUND` and no review-session repository read MUST be issued

#### Scenario: A deactivated representative loses the document of sessions others performed

- GIVEN a representative whose assignment to community C was deactivated
- WHEN they read the document of a `completed` session on C performed by someone else
- THEN the response MUST be `404 REVIEW_SESSION_NOT_FOUND`
  (Previously: "A deactivated representative loses the document", for any `completed` session on C.)

#### Scenario: A representative who signed keeps the document after reassignment

- GIVEN a `COMMUNITY_REPRESENTATIVE` who signed and closed a session on community C as its performer, then had their assignment to C deactivated
- WHEN they read that session's document
- THEN the response MUST be 2xx with the same document an actively assigned reader receives
  (Previously: "A representative who signed loses the document after reassignment (accepted for slice 1)" — the response was `404 REVIEW_SESSION_NOT_FOUND`, because document visibility was carried entirely by the review-history scope, which did not yet retain the performer's own sessions for representatives.)

#### Scenario: A document read by an unassigned representative is limited to their own sessions

- GIVEN a deactivated representative R, session S1 on C performed by R, and session S2 on C performed by technician W
- WHEN R reads the document of S1 and then of S2
- THEN S1 MUST be 2xx and S2 MUST be `404 REVIEW_SESSION_NOT_FOUND`, identical to a nonexistent session

#### Scenario: No permission is added

- GIVEN the `Permission` union and `ROLE_PERMISSIONS`
- WHEN the review-document read is inspected
- THEN the read MUST have added no `Permission` member, no `ROLE_PERMISSIONS` grant and no capability, and it MUST be gated by the existing `reviewSession:read` alone
  (Previously: the union and the table "before and after this change" MUST be identical, which cannot hold once the review-schedule change adds `reviewSchedule:read` to both.)

### Requirement: Inclusive Name Lookups Run Only Inside the Scope Gate

The document read MUST issue no community, company, element or user lookup:
every text label comes from the loaded session and its entries (_Reference
Labels Are Frozen at Completion_), and the session MUST be loaded through the
history scope gate before anything else is read. The soft-delete-inclusive
lookups that name the community and the maintenance company, and the
soft-delete- and deactivation-inclusive lookup that identifies elements, are
used only when a session is completed (`review-session-management`, _Completion
Is the Signing Act_). They MUST NOT be reachable from any other route or use
case: the port that declares them MUST stay local to the review-session module
and MUST NOT be exported to any other module.
(Previously: the document read called them after the scope gate, keyed by the
loaded session's identifiers.)

#### Scenario: A rejected read issues no lookup

- GIVEN a caller for whom the session is out of scope, nonexistent or a `draft`
- WHEN they read its document
- THEN the response MUST be `404 REVIEW_SESSION_NOT_FOUND` and no template or organization-profile lookup MUST have been issued

#### Scenario: A document read issues no name lookup

- GIVEN an in-scope `completed` session
- WHEN its document is read
- THEN no community, company, element or user lookup MUST be issued

#### Scenario: The lookup port is not exported

- GIVEN the review-session module after this change
- WHEN its exports are inspected
- THEN the inclusive name-lookup binding MUST NOT be among them, and no other module MUST inject it

### Requirement: The Organization Profile Gains One Reader, Not a Wider Endpoint

The document read MUST be the only read of the profile outside the
capability's own endpoint, together with the document logo read below.
It MUST expose only the six letterhead fields and `hasLogo` — never the
profile's `id` or `logoAssetId`. `GET /organization-profile`,
`PATCH /organization-profile` and the profile's own logo routes MUST keep
their exact current permissions: a non-admin role MUST obtain letterhead
data and the logo only through a document it may already open.
(Previously: exactly the six letterhead fields, with no logo.)

#### Scenario: The profile endpoint stays admin-only

- GIVEN a `MAINTENANCE_TECHNICIAN` who can read a document
- WHEN they call `GET /organization-profile`
- THEN the response MUST be `403`, exactly as before this change

#### Scenario: The document exposes only the letterhead fields

- GIVEN any successful document response
- WHEN its letterhead is inspected
- THEN it MUST carry exactly the six text fields and the boolean `hasLogo`, and no `id` or `logoAssetId`
  (Previously: exactly the six text fields.)

### Requirement: The Document Carries the Organization Logo

The letterhead MUST carry `hasLogo`: `true` when a logo was frozen on the
session at completion, `false` otherwise. The storage key MUST NOT appear
anywhere in the response. A later logo upload or removal MUST NOT change
`hasLogo` or the logo of a completed session.

`GET /review-history/:sessionId/document/logo` MUST return the bytes of
the logo frozen on the session at completion (`review-session-management`) with its content type (`image/png`,
`image/jpeg`, `image/webp` or `image/svg+xml`), `Cache-Control: no-store`,
`Content-Security-Policy: default-src 'none'; sandbox` and
`X-Content-Type-Options: nosniff`, like the profile's logo read. It MUST be
gated by `reviewSession:read` and MUST run the same scope check as the
document read **before** reading the logo: it MUST be reachable if and
only if the document read of the same session is reachable by the same
caller, and a session that is out of scope, nonexistent or not
`completed` MUST be rejected with the document read's
`404 REVIEW_SESSION_NOT_FOUND`. A malformed `sessionId` MUST be rejected
with `400 INVALID_SESSION_ID`. When the session has no frozen logo, or its
file is missing, the route MUST answer `404`; it never serves the
profile's current logo. No `organizationProfile:*` permission MUST be
needed or granted.
(Previously: the route served the organization's current logo.)

#### Scenario: A technician sees the logo of their own document

- GIVEN a `MAINTENANCE_TECHNICIAN` holding no `organizationProfile:*` permission performed a `completed` session while the organization had a logo
- WHEN they read that session's document and its logo
- THEN the letterhead MUST carry `hasLogo: true` and no storage key, and the logo read MUST return the logo's bytes with its content type and `Cache-Control: no-store`

#### Scenario: An unreachable document has no logo

- GIVEN a session the caller cannot open as a document: out of scope, nonexistent or a draft
- WHEN they read its logo
- THEN the response MUST be `404 REVIEW_SESSION_NOT_FOUND`, exactly as for the document read, and no image MUST be returned

#### Scenario: No logo to show

- GIVEN a `completed` session with no frozen logo (the organization had none when it was completed), or whose frozen file is missing
- WHEN a caller reads the logo of a document they may open
- THEN the response MUST be `404`, and the document itself MUST still be returned, with `hasLogo: false` when no logo was frozen

#### Scenario: A later logo change does not alter a signed document

- GIVEN a `completed` session with a frozen logo, and an organization logo that is then replaced by a new upload or removed
- WHEN a caller reads that session's document and its logo
- THEN the letterhead MUST carry `hasLogo: true` and the logo read MUST return the originally frozen bytes, while `GET /organization-profile/logo` serves the new logo or answers 404

### Requirement: The Document Carries the Session Signature

The document MUST carry `hasSignature`: `true` when the session has a
signature copy recorded at signing (`review-session-management`,
_Completion Is the Signing Act_), `false` otherwise, as for a session
signed before signatures existed. The storage key MUST NOT appear
anywhere in the response.

`GET /review-history/:sessionId/document/signature` MUST return the
session's own signature copy, never the performer's current registered
signature, with the content type of the copy (`image/png`, `image/jpeg` or
`image/webp`), `Cache-Control: no-store`,
`Content-Security-Policy: default-src 'none'; sandbox` and
`X-Content-Type-Options: nosniff`. It MUST be gated by `reviewSession:read`
and MUST run the same scope check as the document read **before** reading
the file: it MUST be reachable if and only if the document read of the same
session is reachable by the same caller, and a session that is out of
scope, nonexistent or not `completed` MUST be rejected with the document
read's `404 REVIEW_SESSION_NOT_FOUND`. A malformed `sessionId` MUST be
rejected with `400 INVALID_SESSION_ID`. When the session has no copy, or its
recorded file is missing, the route MUST answer `404`.
(Previously: the document carried no signature image.)

#### Scenario: A reader sees the signature of a document they may open

- GIVEN a `completed` session signed with a signature, and a caller who may open its document (the performer, an assigned representative, the performer's company manager, a granted manager or an administrator)
- WHEN they read the document and its signature
- THEN the document MUST carry `hasSignature: true` and no storage key, and the signature read MUST return the copy's bytes with its content type and the three headers above

#### Scenario: An unreachable document has no signature

- GIVEN a session the caller cannot open as a document: out of scope, nonexistent or a draft
- WHEN they read its signature
- THEN the response MUST be `404 REVIEW_SESSION_NOT_FOUND`, exactly as for the document read, and no image MUST be returned

#### Scenario: A session signed before the signature existed

- GIVEN a `completed` session with no signature copy
- WHEN a caller who may open it reads its document and its signature
- THEN the document MUST be returned with `hasSignature: false`, and the signature read MUST answer `404`

#### Scenario: The recorded copy is missing

- GIVEN a session whose recorded signature file is missing from storage
- WHEN a caller who may open it reads its signature
- THEN the response MUST be `404`, and the document itself MUST still be returned with `hasSignature: true`

#### Scenario: Replacing the signature does not alter a signed document

- GIVEN a `completed` session signed with a signature, and its performer later registers a different signature
- WHEN a caller reads the session's signature
- THEN the response MUST be the image the performer had when signing

### Requirement: The Document Carries the Signer's Name

The document MUST carry `performedByName`, the performer's full name as it
was frozen on the session when it was completed (`review-session-management`,
_Completion Is the Signing Act_), alongside the unchanged `performedByEmail`.
It MUST be `null` for a session that has none, and the read MUST NOT
substitute the user's current name. Every other field of the document MUST be
unchanged, and the scope gate MUST be the same one that guards the rest of
the document.

#### Scenario: A reader sees the name frozen at signing

- GIVEN a `completed` session whose performer was named `Ana Garcia` when it was completed, and who has since been renamed
- WHEN a caller who may open its document reads it
- THEN the document MUST carry `performedByName: "Ana Garcia"` and the performer's `performedByEmail`

#### Scenario: A session without a frozen name

- GIVEN a `completed` session with no `performerName`
- WHEN a caller who may open its document reads it
- THEN the document MUST carry `performedByName: null` and every other field as before

### Requirement: Reference Labels Are Frozen at Completion

The letterhead text (`name`, `legalName`, `taxId`, `address`, `phone`,
`email`), the community name, the maintenance company name, the performer's
email and each entry's element `code`, `name` and `location` MUST be the
values frozen on the session when it was completed (`review-session-management`,
_Completion Is the Signing Act_). A document read after any of them changes
MUST show the frozen value. A frozen value that is missing MUST NOT be
replaced by a live read: a missing community name, company name (for a
session that has a company), performer email or letterhead field renders as
an empty string, and an entry without labels keeps the neutral "unknown
element" fallback (`elementCode`, `elementName` and `elementLocation` null).
The response shape MUST NOT change.

Answers, snapshotted question wording, unreviewed reasons, the performer's
identity, the template version, `startedAt` and `completedAt` MUST NOT change
between reads. The logo follows the same rule: `hasLogo` and the logo read
use the logo frozen on the session (_The Document Carries the Organization
Logo_).
(Previously: these labels were read live, an accepted slice-1 behaviour.)

#### Scenario: A renamed community keeps its frozen name

- GIVEN a `completed` session on community C, whose name is changed after completion
- WHEN the session's document is read again
- THEN it MUST show C's name as it was at completion, and its recorded record MUST be unchanged

#### Scenario: A renamed company keeps its frozen name

- GIVEN a `completed` session attributed to a maintenance company, which is renamed after completion
- WHEN the session's document is read again
- THEN it MUST show the company's name as it was at completion

#### Scenario: An edited letterhead does not change an old document

- GIVEN a `completed` session, then the organization profile text updated
- WHEN the document is read again
- THEN the letterhead text MUST be the one in force at completion

#### Scenario: A changed performer email does not change the document

- GIVEN a `completed` session whose performer's email is changed after completion
- WHEN the document is read again
- THEN `performedByEmail` MUST be the email at completion

#### Scenario: A renamed element keeps its frozen labels

- GIVEN a `completed` session with an entry for element E, whose `code`, name or location is changed after completion
- WHEN the document is read again
- THEN the entry MUST show E's `code`, name and location as they were at completion, and the entry order MUST be unchanged

#### Scenario: An entry without labels keeps the neutral label

- GIVEN a `completed` session with an entry whose element had no row when the session was completed
- WHEN the document is read
- THEN that entry MUST carry `elementCode`, `elementName` and `elementLocation` as null, sorted after every coded entry, and no live lookup MUST fill them

### Requirement: No Server-Generated Document Artifact and No Delivery

The document MUST be delivered as data only, and printing MUST be done
by the browser (`review-document-ui`). The system MUST NOT expose an
endpoint returning the document as a PDF, image or other downloadable
file, MUST NOT store a generated document, MUST NOT send it by email or
any other channel, and MUST NOT introduce a PDF-generation,
headless-browser or mailer dependency. No schema change and no data
migration MUST ship. The document logo read
(_The Document Carries the Organization Logo_) returns the session's frozen
logo as uploaded, never a generated rendering of the document,
and is not such an endpoint.

#### Scenario: No file-returning endpoint exists

- GIVEN the API surface after this change
- WHEN it is inspected
- THEN no endpoint MUST return a review document as a PDF, image or file

#### Scenario: No PDF, headless-browser or mailer dependency is added

- GIVEN every dependency manifest before and after this change
- WHEN they are compared
- THEN no PDF-generation, headless-browser or mail-sending dependency MUST have been added

#### Scenario: No sending path exists

- GIVEN the routes, use cases and web controls after this change
- WHEN they are searched for sending a document
- THEN no email, share or send operation MUST exist

#### Scenario: The schema is unchanged

- GIVEN `schema.prisma` and the migration directory before and after this change
- WHEN they are compared
- THEN no table, column, enum or migration MUST have been added
