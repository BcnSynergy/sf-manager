# User Admin UI

## Purpose

The `SYSTEM_ADMIN`-gated web surface for managing users: route
gating, active-user list, create form, edit form, confirmed
deactivation, the erasure of a deactivated user's personal data,
self-action guards, and the API-error → localized-message contract. Validates the existing `users` API
against a real consumer (ADR-006 course-correction slice). No
pagination/filtering/search, bulk actions, avatars, self-service
password flows, restore of deactivated users, or audit-log UI
(proposal Out of Scope).

## Requirements

### Requirement: Role-Gated Route Access

The system MUST restrict the `/users` route section to authenticated
users holding the `SYSTEM_ADMIN` role. An authenticated
non-`SYSTEM_ADMIN` who reaches `/users` MUST see an explicit "not
authorized" message, not a silent redirect. An unauthenticated
visitor who reaches `/users` MUST be redirected to `/login`.

#### Scenario: Admin reaches the users section

- GIVEN the caller is authenticated as `SYSTEM_ADMIN`
- WHEN they navigate to `/users`
- THEN the active-user list MUST be shown

#### Scenario: Non-admin denied with an explicit message

- GIVEN the caller is authenticated but not `SYSTEM_ADMIN`
- WHEN they navigate to `/users`
- THEN an explicit "not authorized" message MUST be shown
- AND they MUST NOT be silently redirected elsewhere

#### Scenario: Unauthenticated visitor redirected to login

- GIVEN the caller is not authenticated
- WHEN they navigate to `/users`
- THEN they MUST be redirected to `/login`

### Requirement: List Active Users

The system MUST display active users (`email`, `role`, and —
when applicable — the associated maintenance company's `name`) to a
`SYSTEM_ADMIN`, with distinct loading, empty, and error states. The list
MUST NOT show the user's internal `id`.
Deactivated users MUST NOT appear in the list.
(Previously: also displayed the `id`.)

#### Scenario: Admin views a populated list

- GIVEN one or more active users exist
- WHEN the `SYSTEM_ADMIN` opens the users list
- THEN each active user's `email` and `role` MUST be shown
- AND the internal `id` MUST NOT be shown

#### Scenario: Empty state

- GIVEN no active users exist
- WHEN the `SYSTEM_ADMIN` opens the users list
- THEN a distinct empty-state message MUST be shown, not a blank screen

#### Scenario: Error state on fetch failure

- GIVEN the list request fails
- WHEN the `SYSTEM_ADMIN` opens the users list
- THEN a distinct error state MUST be shown, not a blank or loading screen

#### Scenario: Deactivated users never shown

- GIVEN a deactivated user exists alongside active users
- WHEN the `SYSTEM_ADMIN` opens the users list
- THEN the deactivated user MUST NOT appear

#### Scenario: Maintenance-role user's company name is shown in the list

- GIVEN an active user has role `MAINTENANCE_COMPANY_MANAGER` or `MAINTENANCE_TECHNICIAN` with a set `maintenanceCompanyId`
- WHEN the `SYSTEM_ADMIN` opens the users list
- THEN that user's row MUST show the associated company's `name`

### Requirement: Role-Conditional Company Selector

The create and edit user forms MUST show a maintenance-company
`<select>`, populated from `GET /maintenance-companies`, only when
the currently selected role is `MAINTENANCE_COMPANY_MANAGER` or
`MAINTENANCE_TECHNICIAN`. The field MUST be required client-side
whenever shown, and MUST disappear (and stop being submitted) the
moment the role changes away from those two values. The UI's
show/require behavior is a UX convenience only — the server remains
the sole source of truth for the invariant (per proposal, the client
performs no company-liveness check and no client-side validation
authority).

#### Scenario: Selector appears for a maintenance role

- GIVEN the `SYSTEM_ADMIN` is on the create or edit user form
- WHEN they select role `MAINTENANCE_COMPANY_MANAGER` or `MAINTENANCE_TECHNICIAN`
- THEN the company selector MUST appear and become required

#### Scenario: Selector disappears when role changes away

- GIVEN the company selector is shown because a maintenance role is selected
- WHEN the `SYSTEM_ADMIN` changes the role to `SYSTEM_ADMIN`, `MANAGER`, or `COMMUNITY_REPRESENTATIVE`
- THEN the selector MUST disappear and MUST NOT be submitted with the request

#### Scenario: Selector is populated from live companies

- GIVEN one or more active maintenance companies exist
- WHEN the company selector is shown
- THEN it MUST offer those companies as options, sourced from `GET /maintenance-companies`

### Requirement: Maintenance Company Rendered By Name

Every surface that displays a user's maintenance company (users list,
user detail, edit form prefill) MUST render the company's `name`,
never the raw `maintenanceCompanyId` UUID.

#### Scenario: Users list shows the company name, not the id

- GIVEN a user with a set `maintenanceCompanyId` is shown in the users list
- WHEN that user's row is rendered
- THEN it MUST display the associated company's `name`
- AND it MUST NOT display the raw `maintenanceCompanyId` value anywhere in that row

#### Scenario: Edit form prefill shows the company name in the selector

- GIVEN a maintenance-role user with a set `maintenanceCompanyId` is opened for editing
- WHEN the edit form is shown
- THEN the company selector MUST be preselected to that company, displayed by its `name`

### Requirement: Create User

The system MUST let a `SYSTEM_ADMIN` create a user by submitting
email, full name, role, and an initial password. The full name field MUST
be required. Client-side validation against the shared
`createUserSchema`/`passwordSchema` MUST run before any network request,
and a blank or over-long full name MUST be marked on its own field like
the other fields' errors. On success, the new user MUST appear in the list
without a manual page reload.

#### Scenario: Valid submission creates and lists the user

- GIVEN the `SYSTEM_ADMIN` submits a valid email, full name, role, and a
  password meeting the strength policy
- WHEN the request succeeds
- THEN the new user MUST appear in the list without a manual reload

#### Scenario: Blank full name rejected before any network call

- GIVEN the `SYSTEM_ADMIN` leaves the full name empty or whitespace-only
- WHEN they submit the create form
- THEN no network request MUST be made
- AND the full name field MUST be marked with its own error message

#### Scenario: Weak password rejected before any network call

- GIVEN the `SYSTEM_ADMIN` enters a password that fails
  `passwordSchema`
- WHEN they submit the create form
- THEN the form MUST show a validation error
- AND no network request MUST be sent

#### Scenario: Password rules are stated before submission

- GIVEN the `SYSTEM_ADMIN` opens the create user form
- WHEN no submission has been made yet
- THEN the password rules (at least 10 characters, at least one letter,
  at least one digit) MUST be shown under the password field

#### Scenario: Validation error names the failing field

- GIVEN the `SYSTEM_ADMIN` submits the create form with one or more of
  the email, the password, or the required maintenance company invalid
- WHEN client-side validation rejects it
- THEN each failing field, and only those, MUST show its own error next
  to it, in the selected language
- AND a valid email MUST NOT be shown as rejected because the password
  failed, nor the reverse

#### Scenario: Editing a marked field clears its own error

- GIVEN the create form shows errors next to more than one field after
  a rejected submission
- WHEN the `SYSTEM_ADMIN` edits one of those fields, or changes the role
  so that the maintenance company field is hidden
- THEN that field's error MUST disappear at once, without a new
  submission, and the other fields' errors MUST remain
- AND the alert above the form MUST disappear once no field shows an
  error
- AND submitting again MUST validate every field again (added by EN-205)

#### Scenario: Duplicate email shows a specific message

- GIVEN the submitted email already belongs to an active user
- WHEN the create request is rejected
- THEN a specific "email already in use" message MUST be shown, not
  a generic conflict message

### Requirement: Role-Conditional Manager Capability Toggle

The edit user form MUST show a `VIEW_ALL_REVIEWS` capability toggle
**only** when the currently selected role is `MANAGER`. The **create**
user form MUST NOT show it under any role: granting at creation MUST NOT
be possible from this surface.

The toggle MUST be prefilled from the edited user's already-known
`managerCapabilities`, taken from the data the users list already
provides — no additional per-user request MUST be made to populate it.

The same toggle MUST both **grant** and **revoke**: turning it on and
saving MUST grant the capability, turning it off and saving MUST revoke
it, and no separate grant or revoke control, screen or confirmation step
MUST exist.

It MUST disappear — and stop being submitted — the moment the role
changes away from `MANAGER`, and a value carried over from before that
role change MUST NOT be submitted. While the selected role **is**
`MANAGER`, the form MUST submit the capability field on every save,
including when the toggle is off, so that a revoke is never swallowed by
the partial-`PATCH` "absent means unchanged" contract.

The toggle's show/submit behaviour is a UX convenience only: the server
remains the sole source of truth for the capability invariants, and the
client MUST perform no authorization decision of its own.

#### Scenario: The toggle appears only for the MANAGER role

- GIVEN the `SYSTEM_ADMIN` is on the edit user form
- WHEN they select role `MANAGER`
- THEN the `VIEW_ALL_REVIEWS` toggle MUST appear

#### Scenario: The toggle disappears when the role changes away

- GIVEN the toggle is shown because `MANAGER` is selected, and it is switched on
- WHEN the `SYSTEM_ADMIN` changes the role to any other value
- THEN the toggle MUST disappear and MUST NOT be submitted with the request

#### Scenario: The create form never offers the toggle

- GIVEN the `SYSTEM_ADMIN` is on the create user form
- WHEN they select role `MANAGER`
- THEN no capability toggle MUST be rendered and no capability field MUST be submitted

#### Scenario: The toggle is prefilled from known user data

- GIVEN a `MANAGER` already holding `VIEW_ALL_REVIEWS` is opened for editing
- WHEN the edit form is shown
- THEN the toggle MUST be rendered switched on, and no additional per-user request MUST have been made to learn it

#### Scenario: Granting through the toggle persists across a reload

- GIVEN the `SYSTEM_ADMIN` switches the toggle on for a `MANAGER` and saves successfully
- WHEN they reopen that user's edit form after a page reload
- THEN the toggle MUST be rendered switched on

#### Scenario: Revoking through the same toggle is submitted, not omitted

- GIVEN a `MANAGER` holding `VIEW_ALL_REVIEWS` is opened for editing and the toggle is switched off
- WHEN the form is saved
- THEN the request MUST include the capability field carrying an empty value, and after success reopening the form MUST show the toggle switched off

#### Scenario: A stale value is never carried across a role change

- GIVEN a `MANAGER` holding `VIEW_ALL_REVIEWS` is opened for editing
- WHEN the `SYSTEM_ADMIN` changes the role to another role and saves
- THEN the submitted request MUST NOT carry a non-empty capability value, and the save MUST NOT be rejected for it

#### Scenario: A role round trip within one unsaved session resets the toggle, not just clears it

- GIVEN a `MANAGER` holding `VIEW_ALL_REVIEWS` is opened for editing, so the toggle starts switched on
- WHEN the `SYSTEM_ADMIN` changes the role away from `MANAGER` and then back to `MANAGER`, all within the same unsaved form session, and saves
- THEN the toggle MUST be switched off at save time and the request MUST submit an empty capability value — silently revoking the existing grant is the chosen behaviour of this form session, not an oversight, because the toggle does not remember a value across an intermediate role change

### Requirement: Edit User

The system MUST let a `SYSTEM_ADMIN` edit an existing user's email, full
name, role, and — when the selected role is `MANAGER` — their `VIEW_ALL_REVIEWS`
capability, per _Role-Conditional Manager Capability Toggle_. No password
field MUST be present. Fields MUST be prefilled from already-known user
data, including the capability. The role field MUST be disabled when the
`SYSTEM_ADMIN` is editing their own row.
A submission that fails client-side validation MUST send nothing, MUST
show the alert asking to fix the marked fields, and MUST mark each failing
field (the email, the full name, and the maintenance company when it is
required) with its own error next to it, with the same messages as the
create form. Editing a marked field, or changing the role so that the
maintenance company field is hidden, MUST clear that field's error at once,
and the alert MUST disappear once no field shows an error, as on the create
form.
When the API answers 404, the form MUST say that the user no longer exists.
(Previously: email and role only, with no capability control. Before
EN-291, an invalid email or full name showed one alert, "Enter a valid
email and full name.", and marked no field.)

#### Scenario: Admin edits another user's email and role

- GIVEN the `SYSTEM_ADMIN` opens the edit form for a user other than
  themselves
- WHEN the form is shown
- THEN it MUST be prefilled with that user's current email, full name and role
- AND it MUST NOT present a password field

#### Scenario: Admin changes a full name

- GIVEN the `SYSTEM_ADMIN` is on a user's edit form
- WHEN they change the full name and submit
- THEN the new full name MUST be sent with the update
- AND a blank full name MUST block submission with the validation message

#### Scenario: The edit form marks each failing field

- GIVEN the `SYSTEM_ADMIN` is on a user's edit form
- WHEN they submit an invalid email and a blank full name
- THEN no update MUST be sent
- AND the email field and the full name field MUST each show their own error next to them, and no other field MUST show an error
- AND editing the email MUST clear its error at once while the full name's error remains

#### Scenario: Saving a user that was deactivated meanwhile

- GIVEN the edit form is open for a user that another admin has since
  deactivated
- WHEN the `SYSTEM_ADMIN` submits a valid change and the request fails
  with 404
- THEN a message that the user no longer exists MUST be shown
- AND the entered values MUST stay in the form

#### Scenario: Role field disabled on the admin's own row

- GIVEN the `SYSTEM_ADMIN` opens the edit form for their own user row
- WHEN the form is shown
- THEN the role field MUST be disabled

#### Scenario: A manager's edit form prefills the capability

- GIVEN the `SYSTEM_ADMIN` opens the edit form for a `MANAGER`
- WHEN the form is shown
- THEN it MUST be prefilled with that user's current email, role and capability state, from already-known user data

### Requirement: Deactivate User

The system MUST let a `SYSTEM_ADMIN` deactivate a user only after an
explicit confirmation step. The deactivate action MUST be
unavailable on the `SYSTEM_ADMIN`'s own row. On success, the user
MUST be removed from the list. When the API answers 404, the list page MUST
say that the user no longer exists, and that user's row MUST disappear too
and MUST NOT come back with a late list response. After any other failure
the row MUST stay. While a user's deactivation is running,
until the list has been updated or the request has failed, that row's
deactivate button MUST be disabled; other rows' buttons are not affected.
When several deactivations overlap, a list response that arrives after a
newer one has been shown MUST be ignored, so a deactivated user does not
come back.
Keyboard focus follows `web-focus-management`.

#### Scenario: Confirmed deactivation removes the user from the list

- GIVEN the `SYSTEM_ADMIN` triggers deactivation for another active
  user and confirms
- WHEN the deactivation succeeds
- THEN that user MUST no longer appear in the list
- AND keyboard focus MUST be on the page heading, unless the user has
  moved to another control

#### Scenario: Deactivate is disabled while the row's deactivation runs

- GIVEN the list shows two other active users
- WHEN the `SYSTEM_ADMIN` confirms the deactivation of one and the request
  has not finished
- THEN the deactivate button of that row MUST be disabled
- AND the deactivate button of the other row MUST stay enabled
- AND if the request fails and the row stays, its button MUST be enabled
  again

#### Scenario: A late list response does not bring a deactivated user back

- GIVEN the `SYSTEM_ADMIN` has deactivated two users one right after the
  other, and each deactivation requested the list again
- WHEN the newer list response arrives first, and then the older one, which
  still has the second user or is a failure
- THEN the page MUST keep showing the newer response, even if that one is
  the load error

#### Scenario: An older list response that arrives first is shown

- GIVEN the same two overlapping requests for the list
- WHEN the older response arrives first
- THEN the first user MUST no longer appear in the list
- AND the second one, if it still appears, MUST keep its deactivate button
  disabled until the newer response arrives

#### Scenario: Deactivating a user that was already deactivated

- GIVEN the list still shows a user that another admin has since deactivated
- WHEN the `SYSTEM_ADMIN` confirms the deactivation and the request fails
  with 404
- THEN a message that the user no longer exists MUST be shown
- AND that user MUST no longer appear in the list, without a manual reload,
  not even if a list response requested earlier arrives later
- AND keyboard focus MUST be on the page heading, unless the user has moved
  to another control

#### Scenario: Any other failed deactivation keeps the row

- GIVEN the `SYSTEM_ADMIN` confirms the deactivation of a user
- WHEN the request fails with any other error
- THEN the mapped error message MUST be shown
- AND that user MUST stay in the list

#### Scenario: Deactivation unavailable on the admin's own row

- GIVEN the `SYSTEM_ADMIN` is viewing their own row in the list
- WHEN they look for the deactivate action
- THEN it MUST be unavailable (hidden or disabled) on that row

### Requirement: Erase a Deactivated User's Personal Data

The users list MUST link to a deactivated users page, restricted like the
rest of the `/users` section. The page MUST show each deactivated user whose
data has not been erased, with their full name, email, role and deactivation
date, and MUST have distinct loading, empty and error states.

The page MUST let a `SYSTEM_ADMIN` erase a user's personal data only after an
explicit confirmation that names the user's email, says what is erased and
what is kept, and says that it cannot be undone. On success that user's row
MUST disappear. When the API answers 404, the page MUST say that the data was
already erased, and the row MUST disappear too. After any other failure the
mapped error MUST be shown and the row MUST stay. While an erasure is
running, that row's button MUST be disabled; other rows are not affected.
Keyboard focus follows `web-focus-management`. (Added by TD-63.)

#### Scenario: Confirmed erasure removes the row

- GIVEN two deactivated users are listed
- WHEN the `SYSTEM_ADMIN` starts the erasure of one and confirms it
- THEN that user's row MUST disappear and the other MUST stay
- AND keyboard focus MUST be on the page heading, unless the user has moved to another control

#### Scenario: Cancelling erases nothing

- GIVEN the confirmation for a user is open
- WHEN the `SYSTEM_ADMIN` cancels it
- THEN no request MUST be sent and the row MUST stay

#### Scenario: The data was already erased

- GIVEN the page still lists a user whose data another admin has erased
- WHEN the `SYSTEM_ADMIN` confirms the erasure and the API answers 404
- THEN the page MUST say that the data was already erased and the row MUST disappear

### Requirement: Cause-Specific Error Messaging

The system MUST show a distinct, cause-specific message for each of:
demoting or deactivating the last `SYSTEM_ADMIN`, a genuine
concurrency conflict on edit or deactivate, each
maintenance-company-related cause (`MAINTENANCE_COMPANY_REQUIRED`,
`MAINTENANCE_COMPANY_NOT_ALLOWED`, `MAINTENANCE_COMPANY_NOT_FOUND`), and
the capability cause `MANAGER_CAPABILITIES_NOT_ALLOWED`. All of these
messages MUST be distinguishable from each other and from the
duplicate-email message. A concurrency conflict MUST NOT trigger an
automatic retry.
(Previously: covered last-admin lockout, concurrency conflict, duplicate
email and the three maintenance-company causes.)

#### Scenario: Last-admin lockout on edit shown distinctly

- GIVEN exactly one active `SYSTEM_ADMIN` exists
- WHEN a `SYSTEM_ADMIN` attempts to change that user's role away
  from `SYSTEM_ADMIN`
- THEN a specific last-admin message MUST be shown, distinguishable
  from the duplicate-email and concurrency-conflict messages

#### Scenario: Last-admin lockout on deactivate shown distinctly

- GIVEN exactly one active `SYSTEM_ADMIN` exists
- WHEN a `SYSTEM_ADMIN` attempts to deactivate that user
- THEN a specific last-admin message MUST be shown, distinguishable
  from the duplicate-email and concurrency-conflict messages

#### Scenario: Concurrency conflict shown without automatic retry

- GIVEN an edit or deactivate request fails due to a genuine
  concurrent-write conflict (not a business-rule rejection)
- WHEN the failure is shown to the `SYSTEM_ADMIN`
- THEN a "please try again" message MUST be shown
- AND no automatic retry MUST occur

#### Scenario: Missing-company cause shown distinctly

- GIVEN a create or edit request fails with `code: MAINTENANCE_COMPANY_REQUIRED`
- WHEN the failure is shown to the `SYSTEM_ADMIN`
- THEN a specific "company required for this role" message MUST be shown, distinguishable from the other maintenance-company causes

#### Scenario: Company-not-allowed cause shown distinctly

- GIVEN a create or edit request fails with `code: MAINTENANCE_COMPANY_NOT_ALLOWED`
- WHEN the failure is shown to the `SYSTEM_ADMIN`
- THEN a specific "company not applicable to this role" message MUST be shown, distinguishable from the other maintenance-company causes

#### Scenario: Company-not-found cause shown distinctly

- GIVEN a create or edit request fails with `code: MAINTENANCE_COMPANY_NOT_FOUND`
- WHEN the failure is shown to the `SYSTEM_ADMIN`
- THEN a specific "selected company no longer exists" message MUST be shown, distinguishable from the other maintenance-company causes

#### Scenario: Capability-not-allowed cause shown distinctly

- GIVEN an edit request fails with `code: MANAGER_CAPABILITIES_NOT_ALLOWED`
- WHEN the failure is shown to the `SYSTEM_ADMIN`
- THEN a specific "this capability applies only to the manager role" message MUST be shown, distinguishable from every maintenance-company cause, the last-admin message, the duplicate-email message and the concurrency-conflict message

### Requirement: No Server-Message String Coupling

Client code MUST NOT select UI behavior or messaging by comparing a
server-supplied English error message string. Cause disambiguation
MUST rely on a mechanism other than string-matching prose.

#### Scenario: Error handling does not branch on English message text

- GIVEN any client code path that maps an API error to a UI message
- WHEN that code selects which message or behavior to apply
- THEN it MUST NOT do so by comparing against an English message
  string returned by the server

### Requirement: Internationalization Coverage

The users admin UI MUST contain zero hardcoded UI strings. All
user-facing text — including the company selector, all
maintenance-company-related error messages, the `VIEW_ALL_REVIEWS`
capability toggle's label and any helper text, and the
`MANAGER_CAPABILITIES_NOT_ALLOWED` message — MUST be sourced from
`users.*`/`maintenanceCompany.*`/`common.*` translation keys with
real (non-placeholder) translations present in `en`, `es`, and `ca`,
enforced by the existing locale parity test.
(Previously: scoped to `users.*`/`maintenanceCompany.*`/`common.*` keys
without the capability toggle or its error message.)

#### Scenario: All visible text is translated in every configured locale

- GIVEN the users admin UI (list, create, edit, deactivate, company selector, capability toggle) is rendered
- WHEN the active locale is `en`, `es`, or `ca`
- THEN every visible string MUST come from a translation key with a
  real value for that locale, not a placeholder or English fallback

#### Scenario: The capability name is never rendered raw

- GIVEN the capability toggle is rendered
- WHEN its label is inspected
- THEN it MUST show a localized label, not the raw `VIEW_ALL_REVIEWS` enum string

### Requirement: The Capability Toggle Label Names Every Surface It Gates

The label of the `VIEW_ALL_REVIEWS` capability toggle on the edit user form
MUST describe every surface the capability gates, so a `SYSTEM_ADMIN` is not
told it grants less than it does. The capability gates the installation-wide
review history and, for a `MANAGER`, the installation-wide review schedule
(see `review-schedule`). The label MUST therefore refer to both completed
reviews and the review schedule, in `en`, `es` and `ca`, and MUST remain a
localized label, never the raw enum string. This requirement fixes the
behaviour of the label, not its exact wording, and adds no control, no
second toggle and no new capability.

#### Scenario: The label mentions history and schedule in every locale

- GIVEN the edit user form for a `MANAGER`, rendered in each of `en`, `es` and `ca` in turn
- WHEN the capability toggle's label is read
- THEN it names both the completed reviews and the review schedule, and it comes from the translation key with a real value for that locale

#### Scenario: The toggle itself is unchanged

- GIVEN the edit user form after this change
- WHEN the capability controls are enumerated
- THEN exactly one toggle exists, it is shown only for the `MANAGER` role, and it still grants and revokes `VIEW_ALL_REVIEWS` alone
