# Review Document UI

## Purpose

The printable page of one completed review's document (FR-010, slice 1
of 2): it renders the data returned by the `review-document` read and
lets the user print it, or save it as PDF, through the **browser's own**
print dialog — the same mechanism `element-label-printing` uses. It is
reached from two links: the read-only session view in review history
(`review-history-ui`) and the completed session view of the field flow
(`review-session-ui`, EN-245). What each role
may open is decided entirely by the server.

Shipped in the same change as its API, per ADR-006's 2026-08-25
addendum. Out of scope: the reference labels are shown as the document
returns them (frozen at completion, `review-document`). Also out of
scope: any download, email or share control. The signer's signature image
is shown since reviewer-signature (_The Signature Footer Shows the
Signature Image_).
(Previously: also out of scope were "any logo" and the signature image.)

## Requirements

### Requirement: The Document Page Is Gated on the Five History Roles

The document page MUST be restricted to authenticated users holding
`MAINTENANCE_TECHNICIAN`, `COMMUNITY_REPRESENTATIVE`,
`MAINTENANCE_COMPANY_MANAGER`, `SYSTEM_ADMIN` or `MANAGER` — the same
five-role gate as every review-history route. The `MANAGER` gate MUST be
the role alone and MUST NOT depend on `VIEW_ALL_REVIEWS`, which the
client never learns. An unauthenticated visitor MUST be redirected to
`/login`.

#### Scenario: All five history roles reach the page

- GIVEN the caller is authenticated as any of the five history roles
- WHEN they navigate to the document page of a session
- THEN the page MUST render, and the client's "not authorized" message MUST NOT appear

#### Scenario: An ungranted manager gets the server's answer

- GIVEN a `MANAGER` holding no capability
- WHEN they open an existing completed session's document page
- THEN the route MUST NOT refuse them client-side, and the page's uniform unreachable message MUST be shown

#### Scenario: Unauthenticated visitor redirected to login

- GIVEN the caller is not authenticated
- WHEN they navigate to the document page
- THEN they MUST be redirected to `/login`

### Requirement: Document Page Content

The page MUST render, in this order:

| Region           | Required content                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Letterhead       | The organization's non-blank profile fields (see _A Blank or Incomplete Profile Still Prints_)                                                                                                                                                                                                                                                                                                                                                                           |
| Session data     | Community name, localized element type, localized frequency, template name and version, start and completion dates, and the maintenance company's name when present                                                                                                                                                                                                                                                                                                      |
| Record           | Every entry, in the deterministic order the server returns them (element code ascending, entries lacking a code last; ties, including among code-less entries, broken by recorded time then entry id — `review-document`): its element's code, name and location, then each question's snapshotted wording, in the frozen template's question order, with its localized answer; or, for an unreviewed element, a localized "not reviewed" label with its recorded reason |
| Signature footer | A localized "signed by" label with the signer's name (`performedByName`, the full name frozen at signing) or, when the session has none, the performer's email, and the signing date equal to `completedAt`, rendered as **date and time** (`HH:mm`), fixed to `Europe/Madrid`; and the signature image when the session has one (_The Signature Footer Shows the Signature Image_)                                                                                      |

An entry MUST render under the code, name and location the document returns,
which are the ones frozen when the session was completed; a deactivated or
soft-deleted element renders exactly as an active one does. Only an entry
without frozen labels (`elementCode`, `elementName` and `elementLocation`
null: its element had no row when the session was completed) MUST render under
a localized neutral label, never a blank or raw identifier. If `communityName`,
`maintenanceCompanyName` or `performedByEmail` is the defensive-fallback
empty string (a frozen value that is missing, which is not expected in
practice), the page MUST render a localized placeholder there instead of
a blank cell, exactly as the neutral element label does; this is
distinct from a session carrying no company at all, which omits the
company line entirely. A completed session with zero entries MUST still
render its letterhead, session data and signature footer, with the
record region showing no entry and no error about its entries (the
photo note below may still appear there). The page MUST NOT hide,
re-sort or truncate entries, and MUST NOT render a signer name other than
the frozen `performedByName` or, when it is `null`, the email: the signer
MUST NOT be a name read live from the user. (Previously: the signer was
always the email; also MUST NOT render a signature image.)

Each entry MUST also show the photos of its element in that session
(`review-history` _Photos of a Completed Review Are Read Through the
History Guards_), after its answers or reason, oldest first, each about
5 cm wide in print, whole (not cropped), never split across two pages, and
with a text alternative naming its number and the element ("Photo 1 of
AA1", or the neutral element label). An entry without photos MUST show
none. The photos MUST be plain images, not links. They MUST be requested
only once the document itself has loaded, from the review history photo
routes, which have exactly the document's scope; the document read itself
is unchanged. When they cannot be loaded, the document MUST still render
in full, and one note saying the photos of the review could not be loaded
MUST appear in the record region and MUST be printed, so a printed
document never leaves its photos out silently. While the photo list has
not been answered yet, one note saying the photos of the review are
loading MUST appear in the record region and MUST be printed, and it MUST
go once the list is answered or fails, because the browser's own print
command can print the page while the print control is still disabled
(EN-231). A photo whose element has
no entry in the record (the element left the session's set of elements
between the upload and the completion) MUST be printed in one "Other
photos" group after the entries, oldest first, as a plain image with the
text alternative "Other photo N", also when the record has no entry; there
is no such group when every photo has its entry (EN-228).
(Previously, before EN-227: the document showed no photos.)

#### Scenario: A completed session's document renders all regions

- GIVEN a completed session with answered elements, one unreviewed element and an attributed company
- WHEN an in-scope user opens its document page
- THEN the letterhead, session data, every entry with its answers or reason, and the signature footer with the signer and signing date MUST be shown

#### Scenario: A session with no company omits the company line

- GIVEN a completed session with no attributed company
- WHEN its document page renders
- THEN no company line MUST be shown, and no empty label or error MUST appear

#### Scenario: A defensive-fallback empty value renders a placeholder, not a blank cell

- GIVEN a document response whose `communityName`, `maintenanceCompanyName` or `performedByEmail` is the defensive-fallback empty string
- WHEN the page renders that field
- THEN it MUST show a localized placeholder, never a blank cell

#### Scenario: A completed session with zero entries still renders

- GIVEN a `completed` session with no recorded entries
- WHEN its document page renders
- THEN the letterhead, session data and signature footer MUST render, and the record region MUST show no entry and no error

#### Scenario: The footer shows the signer's frozen name

- GIVEN a document whose `performedByName` is `Ana Garcia` and whose `performedByEmail` is `tech@example.com`
- WHEN its page renders
- THEN the signature footer's "signed by" line MUST show `Ana Garcia` and MUST NOT show the email

#### Scenario: The footer falls back to the email without a frozen name

- GIVEN a document whose `performedByName` is `null`
- WHEN its page renders
- THEN the "signed by" line MUST show the performer's email, as before

#### Scenario: A decommissioned or soft-deleted element renders its real identity

- GIVEN an entry whose element was deactivated or soft-deleted after completion
- WHEN the page renders
- THEN it MUST show the code, name and location the document returns for that element with the entry's answers or reason

#### Scenario: An entry without frozen labels renders a neutral label

- GIVEN an entry whose `elementCode`, `elementName` and `elementLocation` are null
- WHEN the page renders
- THEN it MUST show a localized neutral label with the entry's answers or reason

#### Scenario: Each element's photos print inside its entry

- GIVEN a completed session with two photos of element AA1 and one of element ZZ9
- WHEN its document page renders
- THEN AA1's entry MUST show its two photos in order and ZZ9's entry its one photo, as plain images with the text alternatives "Photo 1 of AA1", "Photo 2 of AA1" and "Photo 1 of ZZ9", and an entry without photos MUST show none

#### Scenario: A photo without an entry prints under "Other photos"

- GIVEN a completed session with a photo whose element has no entry in the record
- WHEN its document page renders and is printed
- THEN that photo MUST appear in one "Other photos" group after the entries, as a plain image with the text alternative "Other photo 1"

#### Scenario: A photo failure is printed, not hidden

- GIVEN a completed session whose photos cannot be loaded
- WHEN its document page renders and is printed
- THEN every entry MUST still render, and one note saying the photos could not be loaded MUST appear in the printed output

#### Scenario: A pending photo list is printed as loading

- GIVEN a document page whose photo list has not been answered yet
- WHEN it is printed through the browser's own print command
- THEN one note saying the photos are loading MUST appear in the printed output, and it MUST be gone once the photo list is answered or fails

#### Scenario: Entries are rendered in the server's deterministic order

- GIVEN the server returns entries ordered by element code, and their answers ordered by the frozen template's question order
- WHEN the page renders
- THEN every entry and every answer MUST be shown in that order, none hidden, re-sorted or re-ordered client-side

### Requirement: A Blank or Incomplete Profile Still Prints

The page MUST remain printable whatever the profile's state. Blank
profile fields MUST be omitted from the letterhead, with no empty label.
When **every** field is blank and no logo is shown, no letterhead MUST
render at all (_The Letterhead Shows the Organization Logo_). When
**at least one** field is blank, the page MUST show an on-screen warning
that the organization profile is incomplete; that warning MUST NOT
appear in the printed output. When all six fields hold a value, no
warning MUST render.
(Previously: "When **every** field is blank, no letterhead MUST render at
all", before the letterhead could show a logo.)

#### Scenario: A fully blank profile prints without letterhead

- GIVEN a session whose frozen letterhead has every field blank and no logo
- WHEN the document page renders and is printed
- THEN the screen MUST show the warning, and the print output MUST contain no letterhead and no warning

#### Scenario: A partially filled profile prints its filled fields

- GIVEN some profile fields hold values and at least one is blank
- WHEN the document page renders and is printed
- THEN only the filled fields MUST appear in the letterhead, and the warning MUST appear on screen only

#### Scenario: A complete profile shows no warning

- GIVEN all six profile fields hold values
- WHEN the document page renders
- THEN the full letterhead MUST render and no warning MUST be shown

### Requirement: The Letterhead Shows the Organization Logo

When the document's letterhead carries `hasLogo: true`, the page MUST
show the organization logo at the head of the letterhead content,
before the filled text fields (the on-screen incomplete-profile warning,
when shown, stays above it), read from
`GET /review-history/:sessionId/document/logo`, with a localized
alternative text, on screen **and** in the printed output. When
`hasLogo` is `false`, no logo MUST render. A logo that fails to load
MUST be dropped without an error message, and the rest of the document
MUST be unaffected. The logo does not change the incomplete-profile
warning, which depends only on the six text fields.

#### Scenario: The logo heads the letterhead

- GIVEN the document's letterhead carries `hasLogo: true`
- WHEN the document page renders and is printed
- THEN the logo MUST appear before the letterhead's text fields on screen and in the print output, and at the top of the letterhead in print

#### Scenario: No logo recorded

- GIVEN the document's letterhead carries `hasLogo: false`
- WHEN the document page renders
- THEN no logo MUST render

#### Scenario: A logo that fails to load is dropped

- GIVEN the letterhead carries `hasLogo: true` and the logo read fails
- WHEN the document page renders
- THEN no logo and no error message MUST be shown, and the letterhead's filled fields MUST still render

#### Scenario: A blank profile with a logo

- GIVEN a session whose frozen letterhead has every text field blank and a logo
- WHEN the document page renders
- THEN the letterhead MUST show the logo alone, and the incomplete-profile warning MUST still be shown on screen only

### Requirement: The Signature Footer Shows the Signature Image

When the document carries `hasSignature: true`, the page MUST show the
session's signature image in the signature footer, before the "signed by"
line, read from `GET /review-history/:sessionId/document/signature`, with
a localized alternative text, on screen **and** in the printed output, at
a size that keeps the footer a signature block (at most about 60 px tall
on screen). When `hasSignature` is `false`, no image and no placeholder
MUST render and the footer MUST be as before. An image that fails to load
MUST be dropped without an error message, and the rest of the footer and
the document MUST be unaffected.

#### Scenario: The signature heads the footer

- GIVEN the document carries `hasSignature: true`
- WHEN the document page renders and is printed
- THEN the signature image MUST appear in the footer before the "signed by" line on screen and in the print output

#### Scenario: No signature recorded

- GIVEN the document carries `hasSignature: false`
- WHEN the document page renders
- THEN no signature image MUST render, and the "signed by" and signing date lines MUST be shown as before

#### Scenario: A signature that fails to load is dropped

- GIVEN the document carries `hasSignature: true` and the signature read fails
- WHEN the document page renders
- THEN no image and no error message MUST be shown, and the "signed by" and signing date lines MUST still render

### Requirement: Print Through the Browser, Document Only

The page MUST offer exactly **one** print control, which MUST open the
browser's print dialog — from which the user may also save as PDF. The
control MUST stay disabled until the photo list has been answered (with
photos, none, or a failure), so the document is never printed before its
photos are known (EN-227). The
printed output MUST contain only the document: the global navigation,
the print control, the incomplete-profile warning and every other
screen-only control MUST NOT appear in it. Conformance MUST be
established against a real print preview on a running application, not
only by a test asserting a print rule exists. On screen, the page MUST
render the global navigation normally.

#### Scenario: Printing waits for the photo list

- GIVEN a document page whose photo list has not been answered yet
- WHEN the print control renders
- THEN it MUST be disabled, and it MUST become enabled once the photo list is answered or fails

#### Scenario: The print control opens the browser print dialog

- GIVEN an in-scope user on a document page
- WHEN they activate the print control
- THEN the browser's print dialog MUST open, and no request for a file MUST be made

#### Scenario: Print output excludes application chrome

- GIVEN the document page rendered inside the global navigation
- WHEN its print preview is inspected on a running application
- THEN no navigation item, logout control, print control or warning MUST appear, and the document content MUST be fully visible

#### Scenario: The navigation still shows on screen

- GIVEN a user viewing the document page without printing
- WHEN the page renders
- THEN the global navigation MUST be present, as on every authenticated page

### Requirement: Loading and Unreachable States

The page MUST show an explicit loading state while the request is in
flight. For a `404` response — whether the session does not exist, is
out of scope, or is a `draft` — the page MUST show one uniform localized
unreachable message, selected from `ApiError.status`/`.code`, never from
a server-supplied English message, and never implying the session
exists. A network error or a `5xx` response MUST be handled exactly as
`ReviewHistoryDetailPage` handles it, through `mapApiErrorToMessageKey`
in `apps/web/src/review-session/error-messages.ts` — it MUST NOT be
folded into the uniform 404 message. Neither state MUST be a blank page.

#### Scenario: Every 404 cause shows the same message

- GIVEN the user opens, in turn, the document page of a nonexistent session, an out-of-scope session and a draft
- WHEN each `404` rejection is shown
- THEN the message MUST be identical in all three cases

#### Scenario: A network error or 5xx is not folded into the uniform message

- GIVEN the document request fails with a network error or a `5xx` response
- WHEN the failure is shown
- THEN it MUST use `mapApiErrorToMessageKey` from `apps/web/src/review-session/error-messages.ts`, not the uniform 404 message

#### Scenario: A loading state renders while in flight

- GIVEN the document request has not resolved
- WHEN the page renders
- THEN an explicit loading indication MUST be shown, not a blank page

### Requirement: Two Entry Links Reach the Document Page

The document page MUST be reachable without a hand-typed URL through
exactly two "View document" links:

| Link            | Host                                                               | Reached by              |
| --------------- | ------------------------------------------------------------------ | ----------------------- |
| History link    | The read-only historical session view (`review-history-ui`)        | All five history roles  |
| Field-flow link | The completed session view of the field flow (`review-session-ui`) | The session's performer |

The field-flow view is read only by the session's performer, and a
performer can always read the document of a session they performed
(`review-document` _Document Visibility Is Exactly the Review-History
Scope_), so the field-flow link never leads to a `404` for its reader.
Completing a session MUST NOT open the document page automatically. No
other page MUST link to it, and no `draft` session MUST offer the link.
(Previously: exactly one link, on the history view; the field flow offered
none, because a representative unassigned from the community could not
read the document of a session they performed (superseded proposal
question 3, decided 2026-09-23). `review-document` has since kept that
access, and EN-245 added the field-flow link.)

#### Scenario: The history view reaches its session's document

- GIVEN any of the five history roles on a completed session's read-only view
- WHEN they activate "View document"
- THEN that session's document page MUST be reached

#### Scenario: The field flow reaches the document of a signed session

- GIVEN a performer who has just signed and closed a session
- WHEN they activate "View document" on the resulting read-only view in the field flow
- THEN that session's document page MUST be reached

#### Scenario: A link already shown survives the representative's unassignment

- GIVEN a `COMMUNITY_REPRESENTATIVE` who signed and closed a session on community C, with that session's field-flow view already open, whose assignment to C is then deactivated
- WHEN they activate "View document" on that open view
- THEN that session's document page MUST be reached, not a `404`; a field-flow view loaded after the deactivation is itself not found, so it shows no link

#### Scenario: Signing does not auto-open the document

- GIVEN a performer confirms "Sign and close"
- WHEN completion succeeds
- THEN the document page MUST NOT open by itself, and no print dialog MUST open

### Requirement: The Document Page Offers No Other Action

The page MUST offer no control that edits, reopens, answers, completes,
discards, deletes, re-signs, downloads, emails or shares. Its only
controls MUST be the print control and ordinary navigation.

#### Scenario: Only print and navigation controls render

- GIVEN the document page of a completed session
- WHEN its controls are enumerated
- THEN none MUST mutate the session or download, email or share the document

### Requirement: Internationalization Coverage

The document page MUST contain zero hardcoded UI strings. Every label,
the warning, the unreachable and loading messages and the "View
document" link labels MUST come from translation keys with real values
in `en`, `es` and `ca`, enforced by the existing locale parity test. In
addition, every key this change introduces MUST be listed in a
`REQUIRED_REVIEW_DOCUMENT_KEY_PATHS` existence list in
`apps/web/src/i18n/locales.test.ts` (following the file's existing
required-key-list convention), so a key silently dropped from all three
locale files — not just made inconsistent between them — fails the
suite.
Element type, frequency, answer values and the unreviewed state MUST be
rendered through localized labels, and dates through locale-aware
formatting, never raw.

#### Scenario: Every new key is translated in all three locales

- GIVEN the translation keys this change introduces
- WHEN `en`, `es` and `ca` are compared by the locale parity test
- THEN every key MUST have a real, non-placeholder value in all three

#### Scenario: Every new key is asserted to exist, not only to be consistent

- GIVEN `REQUIRED_REVIEW_DOCUMENT_KEY_PATHS` in `locales.test.ts`
- WHEN a key this change introduces is removed from all three locale files
- THEN the existence-list assertion MUST fail, independently of the parity test

#### Scenario: Enum values are never rendered raw

- GIVEN an element type, frequency or answer value on the document
- WHEN it is rendered
- THEN it MUST show a localized label, not the raw enum string

#### Scenario: Dates render in a fixed time zone regardless of the viewer's own

- GIVEN a session with a known `completedAt`, viewed by users whose devices are set to different time zones
- WHEN each views the document page
- THEN every rendered date MUST be formatted in the fixed `Europe/Madrid` time zone and MUST be identical across viewers, in each of `en`, `es` and `ca`

#### Scenario: The signing date shows both date and time

- GIVEN a session with a known `completedAt`
- WHEN the signature footer renders
- THEN the signing date MUST show both the date and the time (`HH:mm`), fixed to `Europe/Madrid`
