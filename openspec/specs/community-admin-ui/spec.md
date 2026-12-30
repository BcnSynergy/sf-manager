# Community Admin UI

## Purpose

The `SYSTEM_ADMIN`-gated web surface for managing communities: route
gating, active-community list, create/edit forms, confirmed
soft-delete, the community detail view with both assignment sections
(representatives, technicians), the assignment lifecycle actions
(assign by picking an eligible user, deactivate, reactivate), and the
`ApiError` → localized-message contract. Validates the existing
`community` API against a real consumer (ADR-006 course-correction
slice, second and final retrofit). Reached from the global navigation's
Communities item, offered to `SYSTEM_ADMIN` on every authenticated page
(`app-navigation`). No user search/autocomplete beyond the
eligible-user picker, cross-community assignment views, community-scoped authorization,
pagination/filtering/sorting, restore of soft-deleted communities, or
audit-log UI.

## Requirements

### Requirement: Role-Gated Route Access

The system MUST restrict all `/communities` routes to authenticated
users holding the `SYSTEM_ADMIN` role. An authenticated
non-`SYSTEM_ADMIN` who reaches any `/communities` route MUST see an
explicit "not authorized" message, not a silent redirect. An
unauthenticated visitor MUST be redirected to `/login`.

#### Scenario: Admin reaches the communities section

- GIVEN the caller is authenticated as `SYSTEM_ADMIN`
- WHEN they navigate to `/communities`
- THEN the active-community list MUST be shown

#### Scenario: Non-admin denied with an explicit message

- GIVEN the caller is authenticated but not `SYSTEM_ADMIN`
- WHEN they navigate to any `/communities` route
- THEN an explicit "not authorized" message MUST be shown, not a
  silent redirect

#### Scenario: Unauthenticated visitor redirected to login

- GIVEN the caller is not authenticated
- WHEN they navigate to any `/communities` route
- THEN they MUST be redirected to `/login`

### Requirement: List Active Communities

The system MUST display active communities (`name`, `address`,
`locale`) to a `SYSTEM_ADMIN`, with distinct loading, empty, and
error states. Soft-deleted communities MUST NOT appear.

#### Scenario: Admin views a populated list

- GIVEN one or more active communities exist
- WHEN the `SYSTEM_ADMIN` opens the communities list
- THEN each community's `name`, `address`, and `locale` MUST be shown

#### Scenario: Empty state

- GIVEN no active communities exist
- WHEN the `SYSTEM_ADMIN` opens the communities list
- THEN a distinct empty-state message MUST be shown, not a blank
  screen

#### Scenario: Error state on fetch failure

- GIVEN the list request fails
- WHEN the `SYSTEM_ADMIN` opens the communities list
- THEN a distinct error state MUST be shown, not a blank or loading
  screen

#### Scenario: Soft-deleted communities never shown

- GIVEN a soft-deleted community exists alongside active ones
- WHEN the `SYSTEM_ADMIN` opens the communities list
- THEN the soft-deleted community MUST NOT appear

### Requirement: Create Community

The system MUST let a `SYSTEM_ADMIN` create a community by submitting
`name`, `address`, and `locale`. Client-side validation against
`createCommunitySchema` MUST run before any network request. On
success, the new community MUST appear in the list without a manual
page reload. When the API rejects the details with 400, the form MUST ask
for valid community details, without mentioning a user.

#### Scenario: Valid submission creates and lists the community

- GIVEN the `SYSTEM_ADMIN` submits a valid `name`, `address`, and
  `locale`
- WHEN the request succeeds
- THEN the new community MUST appear in the list without a manual
  reload

#### Scenario: Invalid submission rejected before any network call

- GIVEN the `SYSTEM_ADMIN` submits a field that fails
  `createCommunitySchema`
- WHEN they submit the create form
- THEN the form MUST show a validation error
- AND no network request MUST be sent

#### Scenario: The API rejects details the form accepted

- GIVEN the `SYSTEM_ADMIN` submits details that pass the client-side
  validation, in the create or the edit form
- WHEN the request fails with 400
- THEN a message asking for valid community details MUST be shown,
  distinct from the assignment actions' message about a user
- AND the entered values MUST stay in the form

### Requirement: Edit Community

The system MUST let a `SYSTEM_ADMIN` edit an existing community's
`name`, `address`, and/or `locale`, validated with
`updateCommunitySchema`, prefilled from already-known community data.
On success, the change MUST be visible on return to the list. When the
API answers 404, the form MUST say that the community no longer exists,
and when it answers 400, it MUST ask for valid community details, in both
cases without mentioning a user.

#### Scenario: Admin edits a community's fields

- GIVEN the `SYSTEM_ADMIN` opens the edit form for an existing
  community
- WHEN the form is shown
- THEN it MUST be prefilled with that community's current `name`,
  `address`, and `locale`

#### Scenario: Saved edit is visible without a manual reload

- GIVEN the `SYSTEM_ADMIN` submits a valid change to `name`,
  `address`, and/or `locale`
- WHEN the request succeeds
- THEN the updated value(s) MUST be visible on the communities list

#### Scenario: Saving a community that was deleted meanwhile

- GIVEN the edit form is open for a community that another admin has
  since soft-deleted
- WHEN the `SYSTEM_ADMIN` submits a valid change and the request fails
  with 404
- THEN a message that the community no longer exists MUST be shown,
  distinct from the assignment actions' generic not-found message
- AND the entered values MUST stay in the form

### Requirement: Soft-Delete Community

The system MUST let a `SYSTEM_ADMIN` soft-delete a community only
after an explicit confirmation step. On success, the row MUST
disappear from the list without a manual page reload. When the API
answers 404, the list page MUST say that the community no longer
exists, without mentioning a user, and its row MUST disappear too.
After any other failure the row MUST stay. While a community's deletion is
running, until the list has been updated or the request has failed, its
Delete button MUST be disabled; other rows' buttons are not affected. When
several deletions overlap, a list response that arrives after a newer one
has been shown MUST be ignored, so a deleted row does not come back. The row
of a community that answered 404 MUST NOT come back either.
Keyboard focus follows `web-focus-management`.

#### Scenario: Confirmed soft-delete removes the community from the list

- GIVEN the `SYSTEM_ADMIN` triggers soft-delete for an active
  community and confirms
- WHEN the soft-delete succeeds
- THEN that community MUST no longer appear in the list, without a
  manual reload
- AND keyboard focus MUST be on the page heading, unless the user has moved
  to another control

#### Scenario: Soft-delete requires confirmation

- GIVEN the `SYSTEM_ADMIN` triggers soft-delete for a community
- WHEN the confirmation step is shown
- THEN the deletion MUST NOT proceed until explicitly confirmed

#### Scenario: Delete is disabled while the row's deletion runs

- GIVEN the list shows two communities
- WHEN the `SYSTEM_ADMIN` confirms the deletion of one and the request has
  not finished
- THEN the Delete button of that row MUST be disabled
- AND the Delete button of the other row MUST stay enabled
- AND if the request fails and the row stays, its button MUST be enabled
  again

#### Scenario: A late list response does not bring a deleted row back

- GIVEN the `SYSTEM_ADMIN` has deleted two communities one right after the
  other, and each deletion requested the list again
- WHEN the newer list response arrives first, and then the older one, which
  still has the second community or is a failure
- THEN the page MUST keep showing the newer response, even if that one is
  the load error

#### Scenario: An older list response that arrives first is shown

- GIVEN the same two overlapping requests for the list
- WHEN the older response arrives first
- THEN the first community MUST no longer appear in the list
- AND the second one, if it still appears, MUST keep its Delete button
  disabled until the newer response arrives

#### Scenario: Deleting a community that was already deleted

- GIVEN the list still shows a community that another admin has since
  soft-deleted
- WHEN the `SYSTEM_ADMIN` confirms its deletion and the request fails
  with 404
- THEN a message that the community no longer exists MUST be shown,
  distinct from the assignment actions' generic not-found message
- AND that community MUST no longer appear in the list, without a
  manual reload, not even if a list response requested earlier arrives later
- AND keyboard focus MUST be on the page heading, unless the user has moved
  to another control

#### Scenario: Any other failed deletion keeps the row

- GIVEN the `SYSTEM_ADMIN` confirms the deletion of a community that
  still has active inspectable elements
- WHEN the request fails with 409
- THEN the mapped error message MUST be shown
- AND that community MUST stay in the list

### Requirement: Community Detail View

The system MUST show a community's fields plus two clearly separated
sections — Representatives and Technicians — on `CommunityDetailPage`.
Each section MUST list both active and deactivated assignment rows
with a visible status, identifying the assigned person by email. The
email comes from `GET /users`, whatever the user's current role, or from
`GET /users/deactivated`; a deactivated user MUST also be marked as such,
apart from the assignment's own status. When both lists loaded and neither
has the user of a row that was in the section's first load, the user's
personal data is taken as erased (`user-management`) and the row MUST show
a "deleted user" text. Any other row whose user is unknown falls back to its
`userId`: a list is still loading or failed, or the row first appeared after
an action, so its user may be newer than the lists. The page MUST request
`GET /users/deactivated` once per visit, after `GET /users` has answered or
failed, so that a user deactivated meanwhile is not missing from both. Its
failure MUST NOT affect the pickers. (Modified by EN-312.)

#### Scenario: Detail page shows both assignment sections

- GIVEN a community with representative and technician assignments
  exists
- WHEN the `SYSTEM_ADMIN` opens its detail page
- THEN a Representatives section and a Technicians section MUST both
  be shown, each listing that community's assignments

#### Scenario: Deactivated assignment rows remain visible

- GIVEN a community has at least one deactivated representative or
  technician assignment
- WHEN the `SYSTEM_ADMIN` views the relevant section
- THEN the deactivated row MUST still be listed, with a visible
  deactivated status, not hidden

#### Scenario: Assignment rows identify the user by email

- GIVEN a community has one or more assignment rows
- WHEN the `SYSTEM_ADMIN` views a Representatives or Technicians
  section
- THEN each row whose user `GET /users` returns MUST display that user's
  email, not the raw `userId`

#### Scenario: A user who no longer has the section's role is still named

- GIVEN a Representatives row whose user is active but is now a `MANAGER`
- WHEN the `SYSTEM_ADMIN` views that section
- THEN the row MUST display that user's email
- AND the picker MUST NOT offer them

#### Scenario: A deactivated user is named and marked

- GIVEN an assignment row whose user was deactivated and not erased
- WHEN the `SYSTEM_ADMIN` views that section
- THEN the row MUST display that user's email with a mark that the account
  is deactivated
- AND the picker MUST NOT offer them

#### Scenario: A user whose personal data was erased

- GIVEN an assignment row whose user's personal data was erased
- WHEN the `SYSTEM_ADMIN` views that section
- THEN the row MUST display a "deleted user" text, not the raw `userId`

#### Scenario: A user created during the visit is not shown as deleted

- GIVEN the `SYSTEM_ADMIN` has a community detail page open
- AND another admin creates a user and assigns them to that community
- WHEN an action in that section brings the new user's row
- THEN that row MUST display the raw `userId`, not the "deleted user" text

#### Scenario: The deactivated users cannot be loaded

- GIVEN `GET /users/deactivated` fails and a row's user is not returned by
  `GET /users`
- WHEN the `SYSTEM_ADMIN` views that section
- THEN that row MUST display the raw `userId`
- AND the pickers MUST still work

### Requirement: Reactivate Is Offered Only When It Can Succeed

A deactivated assignment row MUST offer Reactivate only when, as far as the
loaded user lists tell, the API can accept it: the user's account is active
and has the section's eligible role. The row MUST NOT offer it for a user
who lost that role, a deactivated account or a deleted user. When the user
is unknown (shown by raw `userId`), the row MUST still offer it, and the
API decides. Deactivate MUST stay available on every active row. (Added by
EN-313.)

A deactivated row that does not offer Reactivate MUST say why beside the
user. For an active user who lost the section's role, the row MUST show a
mark saying that they no longer have that role, in the active language; a
deactivated account or a deleted user keeps its mark or text from "Community
Detail View". An active row MUST NOT show the lost-role mark.
(Added by EN-314.)

#### Scenario: A user who lost the role cannot be reactivated from the row

- GIVEN a deactivated Representatives row whose user is active but is now a
  `MANAGER`
- WHEN the `SYSTEM_ADMIN` views that section
- THEN the row MUST NOT offer Reactivate
- AND the row MUST say that the user no longer has the representative role

#### Scenario: An active row does not mention the lost role

- GIVEN an active Representatives row whose user is active but is now a
  `MANAGER`
- WHEN the `SYSTEM_ADMIN` views that section
- THEN the row MUST NOT show the lost-role mark
- AND the row MUST offer Deactivate

#### Scenario: A deactivated or deleted user cannot be reactivated from the row

- GIVEN a deactivated assignment row whose user's account is deactivated, or
  whose personal data was erased
- WHEN the `SYSTEM_ADMIN` views that section
- THEN the row MUST NOT offer Reactivate

#### Scenario: Reactivate stays when the user is unknown

- GIVEN a deactivated assignment row whose user is unknown because a user
  list failed
- WHEN the `SYSTEM_ADMIN` views that section
- THEN the row MUST offer Reactivate
- AND the row MUST NOT show the lost-role mark

### Requirement: Eligible-User Picker

Each assignment section MUST assign by selecting a user from a list,
not by typing a `userId`. The list MUST show each user by email and
MUST offer only users whose global role is eligible for that section
(`COMMUNITY_REPRESENTATIVE` for Representatives,
`MAINTENANCE_TECHNICIAN` for Technicians). It MUST leave out every
user who already has an assignment row, active or deactivated, in that
section; a deactivated row is reactivated from the row itself, when that
row offers it. The
community detail page MUST request `GET /users` once per visit and
share that list between both sections; an assignment action MUST NOT
request it again. The picker MUST refresh together with the section's
rows after every assignment action. Submitting with no user selected
MUST NOT send a request; a selected user that the refreshed picker no
longer offers counts as no selection. The API's own eligibility check
still applies.

#### Scenario: The user list is requested once

- GIVEN the `SYSTEM_ADMIN` opens a community detail page
- WHEN they assign a user in one section
- THEN `GET /users` MUST have been requested exactly once
- AND the section's assignment list MUST be requested again

#### Scenario: The picker offers only eligible users by email

- GIVEN users with roles `COMMUNITY_REPRESENTATIVE`,
  `MAINTENANCE_TECHNICIAN` and `SYSTEM_ADMIN` exist
- WHEN the `SYSTEM_ADMIN` opens a community detail page
- THEN the Representatives picker MUST list only the
  `COMMUNITY_REPRESENTATIVE` user and the Technicians picker only the
  `MAINTENANCE_TECHNICIAN` user, each shown by email

#### Scenario: Users who already have a row are not offered

- GIVEN a section has an active row for user A and a deactivated row
  for user B, and user C is eligible with no row
- WHEN the `SYSTEM_ADMIN` opens the picker in that section
- THEN only user C MUST be offered

#### Scenario: Nothing is sent without a selection

- GIVEN no user is selected in the picker
- WHEN the `SYSTEM_ADMIN` submits the assignment
- THEN no assignment request MUST be sent

#### Scenario: A selection the refresh no longer offers is dropped

- GIVEN the `SYSTEM_ADMIN` selected user A in a picker
- WHEN a refresh of that section brings a row for user A
- THEN the picker MUST show no selection
- AND submitting MUST NOT send an assignment request

#### Scenario: The user list cannot be loaded

- GIVEN `GET /users` fails
- WHEN the `SYSTEM_ADMIN` opens a community detail page
- THEN each assignment section MUST still show its rows, each by its raw
  `userId` and with its deactivate or reactivate action, unless
  `GET /users/deactivated` returned the user: that row shows their email
  and offers no Reactivate
- AND each section MUST show an error in place of its picker and offer
  no assignment

### Requirement: Representative Assignment Lifecycle

The system MUST let a `SYSTEM_ADMIN` assign a representative to a
community by picking an eligible user, deactivate an active representative
behind confirmation, and reactivate a deactivated one. The UI MUST
make the server's single-active-representative exclusivity rule
observable: after an assignment or reactivation that activates one
representative, the refetched section MUST show any previously-active
representative for that same community as deactivated, not removed.
The UI MUST NOT surface the multi-community representative warning
field, even when the API response includes one.

#### Scenario: Assigning a representative from the picker

- GIVEN the `SYSTEM_ADMIN` selects an eligible user in the
  representative picker
- WHEN the assignment succeeds
- THEN the new representative MUST appear active in the section
  without a manual reload

#### Scenario: Exclusivity is observable after assigning a second representative

- GIVEN community C has representative A currently active
- WHEN the `SYSTEM_ADMIN` assigns representative B to C
- THEN the refreshed Representatives section MUST show B as active
  and A as deactivated, not removed

#### Scenario: Deactivating a representative requires confirmation

- GIVEN the `SYSTEM_ADMIN` triggers deactivation for an active
  representative row
- WHEN the confirmation step is shown and confirmed
- THEN the row MUST move to deactivated status, not disappear

#### Scenario: Reactivation also makes exclusivity observable

- GIVEN community C has representative B currently active and
  representative A currently deactivated
- WHEN the `SYSTEM_ADMIN` reactivates A
- THEN the refreshed section MUST show A as active and B as
  deactivated

#### Scenario: Multi-community warning is deliberately not surfaced

- GIVEN an assignment or reactivation response includes a
  `warning: { code: 'REPRESENTATIVE_IN_MULTIPLE_COMMUNITIES', ... }`
  field
- WHEN the `SYSTEM_ADMIN` views the result of that action
- THEN the UI MUST NOT display any banner, message, or indicator
  derived from that warning field — this is deferred by design, not a
  gap

### Requirement: Technician Assignment Lifecycle

The system MUST let a `SYSTEM_ADMIN` assign a technician to a
community by picking an eligible user, deactivate an active technician
behind confirmation, and reactivate a deactivated one, applying no
exclusivity: multiple technicians MUST remain active simultaneously.

#### Scenario: Two technicians remain active simultaneously

- GIVEN eligible technicians A and B
- WHEN the `SYSTEM_ADMIN` assigns both to the same community
- THEN both MUST appear active in the Technicians section
  simultaneously

#### Scenario: Deactivating one technician does not affect another

- GIVEN technicians A and B are both active in the same community
- WHEN the `SYSTEM_ADMIN` deactivates A (with confirmation)
- THEN A MUST move to deactivated status and B MUST remain active,
  unaffected

#### Scenario: Reactivating a technician has no effect on others

- GIVEN a deactivated technician assignment exists alongside an
  active one in the same community
- WHEN the `SYSTEM_ADMIN` reactivates the deactivated one
- THEN it MUST become active and the other technician's status MUST
  be unaffected

### Requirement: Cause-Specific Assignment 409 Messaging

The system MUST show a distinct message for each of the three
assignment 409 causes — already assigned (active or deactivated),
ineligible global role, and transaction conflict — read from the
response's `code` field. These three messages MUST be distinguishable
from each other. A transaction-conflict message MUST NOT trigger an
automatic retry anywhere in the web app.

#### Scenario: Already-assigned shown distinctly, telling the admin to reactivate

- GIVEN the `SYSTEM_ADMIN` assigns a user that already has an
  assignment (active or deactivated) for that role in that community
- WHEN the request fails with 409
- THEN a message telling the admin to reactivate the existing record
  MUST be shown, distinguishable from the ineligible-role and
  transaction-conflict messages

#### Scenario: Ineligible role shown distinctly

- GIVEN the `SYSTEM_ADMIN` assigns a user whose current global
  role does not match the target assignment type
- WHEN the request fails with 409
- THEN a specific ineligible-role message MUST be shown,
  distinguishable from the already-assigned and transaction-conflict
  messages

#### Scenario: Transaction conflict shown without automatic retry

- GIVEN a representative assign or reactivate request fails with 409
  due to a transaction conflict
- WHEN the failure is shown to the `SYSTEM_ADMIN`
- THEN a distinct "please try again" message MUST be shown
- AND no automatic retry MUST occur

### Requirement: Generic Not-Found Handling on Assignment Actions

The system MUST show one generic, honest message for a 404 on any
assign, deactivate, or reactivate action — covering an unknown
community, an unknown or ineligible user, or a stale
assignment reference — without attempting to distinguish the cause.

#### Scenario: 404 on assign shows a generic message

- GIVEN the `SYSTEM_ADMIN` submits an assignment action that fails
  with 404
- WHEN the failure is shown
- THEN a single generic "not found" message MUST be shown, not a
  cause-specific one

### Requirement: No Server-Message String Coupling

Client code MUST NOT select UI behavior or messaging by comparing a
server-supplied English error message string. Cause disambiguation
MUST rely only on `ApiError.status` and `.code`.

#### Scenario: Error handling does not branch on English message text

- GIVEN any client code path in the community admin UI that maps an
  API error to a UI message
- WHEN that code selects which message or behavior to apply
- THEN it MUST NOT do so by comparing against an English message
  string returned by the server

### Requirement: Internationalization Coverage

The community admin UI MUST contain zero hardcoded UI strings. All
user-facing text MUST be sourced from `community.*`/`common.*`
translation keys with real (non-placeholder) translations present in
`en`, `es`, and `ca`.

#### Scenario: All visible text is translated in every configured locale

- GIVEN the community admin UI (list, create, edit, detail, both
  assignment sections) is rendered
- WHEN the active locale is `en`, `es`, or `ca`
- THEN every visible string MUST come from a translation key with a
  real value for that locale, not a placeholder or English fallback

### Requirement: Enum Value Label Mapping

No enum-like value MUST be rendered raw anywhere in the community
admin UI. The community's `locale` field and each assignment row's
status (`active`/`deactivated`) MUST be displayed through an i18n
label map, in table cells and `<select>` option labels alike. The raw
enum value MAY only back `<option value>` attributes and API payloads.

#### Scenario: Locale value rendered through a label map

- GIVEN a community with a `locale` value is displayed in the list, a
  form, or the detail view
- WHEN that value is rendered as visible text
- THEN it MUST show the localized label for that `locale`, not the
  raw stored value

#### Scenario: Assignment status rendered through a label map

- GIVEN an assignment row with status `active` or `deactivated`
- WHEN that status is rendered as visible text
- THEN it MUST show the localized label for that status, not the raw
  enum value

### Requirement: Navigation to Inspectable Elements

The system MUST show a link from `CommunityDetailPage` to that
community's inspectable elements. The inspectable-elements pages MUST
be reachable only through a valid community id carried from that link
— not by a standalone, community-independent URL.

#### Scenario: Admin navigates to a community's elements from its detail page

- GIVEN the `SYSTEM_ADMIN` is viewing an existing community's detail page
- WHEN they follow the inspectable-elements link
- THEN they MUST land on that community's elements list, scoped to its id

#### Scenario: Elements pages require a valid community id

- GIVEN no valid community id backs the current inspectable-elements route
- WHEN the `SYSTEM_ADMIN` reaches that route
- THEN the system MUST NOT render an elements list for an unresolved or invalid community
