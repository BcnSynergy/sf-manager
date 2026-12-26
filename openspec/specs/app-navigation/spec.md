# App Navigation

## Purpose

The global authenticated shell: a single role-filtered navigation
control, rendered on **every** authenticated page, carrying one entry per
section the signed-in user's role can actually open, plus the logout
control. It replaces — it does not join — the two hand-rolled
role-conditional links and the logout button that have lived on
`HealthPage` alone since `review-session`; after this capability ships
there is **one** navigation mechanism in the app, not two.

What the nav offers is decided entirely by `useAuth().user.role` against
a single static, exhaustive role → items table. The navigation's
introduction made **no** backend change of any kind: no entity, no
endpoint, no Value Object, no permission, no `/auth/me` field. (The later
Review schedule item points at a page backed by `GET /review-schedule` and
`reviewSchedule:read`, added by the `review-schedule` change; the navigation
itself stays client-only.) In particular the client still never
learns `managerCapabilities`, so a `MANAGER`'s history item is gated on
the role alone and an ungranted manager sees the identical link and the
already-shipped empty state, exactly as ADR-011's _"link visible, empty
result"_ precedent requires.

The navigation is a **grouped sidebar** (since `ui-redesign-foundation`):
the product wordmark, the role's items grouped into Operations, Setup and
Administration, and a foot with the signed-in user's email, the single
language selector defined by `web-locale-selection` and logout. A footer
under each authenticated page carries the maker credit. When the
installation publishes a privacy notice, that footer also links to it (spec
`privacy-notice`); the navigation itself does not. Its look comes from
`web-visual-foundation`. Out of scope: a hamburger/dropdown or any
collapse/toggle state; breadcrumbs, a "back" affordance, search, a
dashboard or a user/profile menu; any other language switcher; and any
change to a route's `allowedRoles` or to `ProtectedRoute`'s precedence
logic. Promoting a CRUD sub-route or the element-history drill-in to a nav
item is likewise out of scope. The home page at `/` (since `home-page`)
lists the role's sections as cards built from the same role → items table,
the role's alerts (see "The Home Page Shows the Role's Alerts") and its
recent activity (see "The Home Page Shows Recent Activity").
(Previously: "a **link bar and nothing more**", with a sidebar, a design
system, CSS framework, theming and app branding out of scope.)

> **Recorded, explicitly out of scope — not a requirement of this
> capability.** The product owner asked to flag that a future change
> might revisit ADR-011's _"link visible, empty result"_ pattern **more
> broadly across the app**, so that a user is never offered a surface
> that will be empty for them. Doing so has real consequences — an
> `/auth/me` contract change, a capability-aware client, and a decision
> about whether capability membership is itself sensitive — and this
> slice deliberately follows the shipped precedent unchanged. Nothing in
> this spec MUST be read as requiring, preparing for or stubbing that
> work. If the pattern is ever revisited, this navigation is one of its
> call sites and would need to be revisited with it.

## Requirements

### Requirement: A Global Navigation Renders on Every Authenticated Page

The system MUST render one navigation control on **every** authenticated
route, not on a landing page only: a user on a deep route such as a
user-edit form MUST see the same navigation a user on `/` sees. It MUST
be exposed as a `<nav>` landmark and MUST indicate the current page
(`aria-current`) when one of its items matches the active route.

It MUST render on the wrong-role denial view as well as on ordinary
pages: an authenticated user who reaches "not authorized" is signed in,
and the navigation is their way out of that page.

It MUST NOT render for a visitor with no user: not on the public
`/login` route, and not while the auth provider is still resolving the
session. The loading case MUST take precedence — no empty navigation bar
MUST flash, and no navigation code path MUST read a role off an absent
user.

#### Scenario: The navigation renders on a deep authenticated page

- GIVEN a signed-in user on an authenticated route other than the app's entry page
- WHEN the page renders
- THEN the navigation MUST be present, identical to the one rendered on the entry page

#### Scenario: The navigation renders on the wrong-role denial view

- GIVEN a signed-in user who navigates to a route their role may not open
- WHEN the explicit "not authorized" message renders
- THEN the navigation MUST be rendered alongside it, offering their own role's items

#### Scenario: No navigation on the public login route

- GIVEN an unauthenticated visitor on `/login`
- WHEN the page renders
- THEN no navigation MUST be rendered

#### Scenario: No navigation while the session is still resolving

- GIVEN the auth provider has not yet resolved whether a user is signed in
- WHEN the app renders
- THEN no navigation MUST be rendered — neither a populated one nor an empty bar — and no role MUST be read off an absent user

#### Scenario: The current page is indicated

- GIVEN a signed-in user on a route that one of their navigation items targets
- WHEN the navigation renders
- THEN that item MUST be marked as the current page, and no other item MUST be

### Requirement: The Role → Navigation Items Map Is Exhaustive and Fixed

The system MUST derive the navigation's items from the signed-in user's
role alone, through a single static lookup that is **exhaustive over
every member of `Role`** — adding a sixth role MUST fail the build
rather than silently produce an empty navigation.

Each role MUST be offered exactly these items and no others, in this
order. Home comes first and belongs to no group. Every other item belongs
to exactly one group, and groups appear in the order Operations, Setup,
Administration:

| Role                          | Home | Operations                                       | Setup                                                                     | Administration              | Total |
| ----------------------------- | ---- | ------------------------------------------------ | ------------------------------------------------------------------------- | --------------------------- | ----- |
| `SYSTEM_ADMIN`                | Home | Review schedule, Review history                  | Communities, Maintenance companies, Review templates, Checklist questions | Users, Organization profile | **9** |
| `MAINTENANCE_TECHNICIAN`      | Home | Review schedule, Review sessions, Review history | My signature                                                              | —                           | **5** |
| `COMMUNITY_REPRESENTATIVE`    | Home | Review schedule, Review sessions, Review history | My signature                                                              | —                           | **5** |
| `MAINTENANCE_COMPANY_MANAGER` | Home | Review history                                   | —                                                                         | —                           | **2** |
| `MANAGER`                     | Home | Review schedule, Review history                  | —                                                                         | —                           | **3** |

A group with no items for the role MUST NOT render, not even its label.
Each rendered group MUST show its localized label once, before its items.
(Previously: the technician and the representative had no Setup item, 4
items each; reviewer-signature-ui adds My signature.)

Every item MUST point at its section's **top-level route**: the list
route for a section that manages a collection, and the page itself for
the organization profile, which manages a singleton and therefore has
no collection to list, for the review schedule, which is a single
page, and for My signature (`/my-signature`), the caller's own single
signature. No `/new`, `/:id`, `/:id/edit` or other
sub-route MUST appear in the navigation; those stay reachable from
their list page as they already are.

The navigation MUST NOT fetch data, introduce a new context, or hold any
state beyond what the auth provider already exposes. In particular the
organization profile item MUST be decided by the role alone — the
navigation MUST NOT read the profile, and MUST NOT vary with whether the
profile is filled in or blank.
(Previously: one flat list per role in the order Home, Users, Communities,
Maintenance companies, Checklist questions, Review templates, Review history,
Review schedule, Organization profile, with no groups. Every role keeps the
same item set; only the order and the grouping change.)

#### Scenario: Each of the five roles sees exactly its own item set

- GIVEN a signed-in user of each role in turn
- WHEN the navigation renders for each
- THEN the rendered items MUST match that role's row of the table above exactly — none missing and none extra

#### Scenario: Items render in the specified order and groups

- GIVEN a signed-in user of each role in turn
- WHEN the navigation's links and group labels are read in document order
- THEN Home MUST come first, followed by each non-empty group's label and its items in the order of that role's row

#### Scenario: An empty group renders nothing

- GIVEN a signed-in `MANAGER`, whose Setup and Administration groups are empty
- WHEN the navigation renders
- THEN neither the Setup nor the Administration label MUST be rendered

#### Scenario: The admin reaches all nine sections without typing a URL

- GIVEN a signed-in `SYSTEM_ADMIN` on any authenticated page
- WHEN they use the navigation
- THEN all nine sections — Home, Review schedule, Review history, the four setup sections, Users and Organization profile — MUST be reachable in one click, with no hand-typed URL required

#### Scenario: Only the admin is offered the organization profile

- GIVEN a signed-in user of each of the five roles in turn
- WHEN the Organization profile item is looked for in the navigation rendered for each
- THEN it MUST be present for `SYSTEM_ADMIN` only, and absent for the other four roles

#### Scenario: Review schedule is offered to four roles and not to the company manager

- GIVEN a signed-in user of each of the five roles in turn
- WHEN the Review schedule item is looked for in the navigation rendered for each
- THEN it MUST be present for `SYSTEM_ADMIN`, `MANAGER`, `COMMUNITY_REPRESENTATIVE` and `MAINTENANCE_TECHNICIAN`, and absent for `MAINTENANCE_COMPANY_MANAGER`

#### Scenario: The organization profile item does not depend on the profile's contents

- GIVEN a signed-in `SYSTEM_ADMIN`, once with a blank seeded profile and once with every field filled
- WHEN the navigation renders in each case
- THEN the identical Organization profile item MUST be offered, and the navigation MUST have issued no request for the profile

#### Scenario: A new role cannot ship with an unmapped navigation

- GIVEN a sixth member is added to `Role` without a row in the lookup
- WHEN the project is type-checked
- THEN the build MUST fail rather than render an empty navigation for that role

#### Scenario: No CRUD sub-route is offered

- GIVEN the navigation rendered for any role
- WHEN its item targets are enumerated
- THEN each MUST be a section's top-level route, and none MUST be a create, detail or edit sub-route

### Requirement: The Navigation Is a Grouped Sidebar Without Toggle State

The navigation MUST be a sidebar beside the page content on wide screens
that stacks above the content on narrow screens. It MUST hold, in this order:
the product wordmark, the role's items as specified in _The Role → Navigation
Items Map Is Exhaustive and Fixed_, and a foot with the signed-in user's
email, exactly one language selector as specified by `web-locale-selection`,
and the logout control.

The wordmark MUST NOT be a link, so the navigation's links stay exactly the
role's items. The navigation MUST NOT hold any open/closed state and MUST NOT
offer a hamburger, a dropdown other than the language selector, a collapse
toggle, breadcrumbs, a "back" affordance, search, a dashboard or a
user/profile menu.

The `ui-redesign-foundation` change that introduced the sidebar MUST add no
new runtime dependency, and MUST leave the API, database schema and shared
validation packages untouched; the navigation itself stays client-only.
(Scoped to that change, as the earlier link-bar wording was scoped to the
navigation's introduction: later changes may add endpoints that the
navigation links to.)

#### Scenario: The sidebar holds wordmark, items and foot in order

- GIVEN a signed-in user of any role on a wide screen
- WHEN the navigation renders
- THEN it MUST show the wordmark, then the role's items, then the email, the language selector and logout, beside the page content

#### Scenario: The sidebar stacks on a narrow screen

- GIVEN a signed-in user on a screen about 400px wide
- WHEN the page renders
- THEN the navigation MUST appear above the page content at full width, with every item still visible and no horizontal page scroll

#### Scenario: The controls are only links, one selector and logout

- GIVEN the navigation for any role
- WHEN its interactive controls are enumerated
- THEN they MUST be the role's item links, exactly one language selector and the logout control, and nothing else

#### Scenario: No collapse state ships

- GIVEN the navigation component
- WHEN its state is inspected
- THEN it MUST hold no open/closed state

#### Scenario: No dependency and no backend change ships

- GIVEN the dependency manifests, the API, the database schema and the shared validation package before and after the `ui-redesign-foundation` change
- WHEN each is compared
- THEN no dependency MUST have been added and all three MUST be untouched

### Requirement: The Navigation Shows the Signed-In User's Email

The navigation's foot MUST show the signed-in user's email, taken from the
auth provider's user, as plain text. It MUST NOT be a link or a control, and
the navigation MUST NOT fetch it.

#### Scenario: The email is shown

- GIVEN a signed-in user whose email is `technician@sf-manager.example`
- WHEN the navigation renders
- THEN `technician@sf-manager.example` MUST be shown in its foot as plain text

#### Scenario: The email triggers no request

- GIVEN a signed-in user
- WHEN the navigation renders
- THEN it MUST have issued no request to obtain the email

### Requirement: Group Labels Are Localized

Each group label (Operations, Setup, Administration) MUST come from a
translation key with real values in `en`, `es` and `ca`, on the same terms as
_Internationalization Coverage_, and the locale parity test MUST cover the new
keys.

#### Scenario: Group labels in each locale

- GIVEN a signed-in `SYSTEM_ADMIN` and each locale in turn
- WHEN the navigation renders
- THEN the three group labels MUST come from that locale's translation keys, not from English fallbacks

### Requirement: Every Navigation Item Targets a Route Its Viewer May Open

The navigation MUST NOT invent reachability: for the role it is rendered
for, **every** item's target route MUST be one that route's own
`allowedRoles` gate already admits. No role MUST be able to reach the
"not authorized" view by activating a navigation item.

#### Scenario: No navigation item leads its own viewer to a denial

- GIVEN a signed-in user of each role in turn
- WHEN every item the navigation offers them is activated
- THEN each MUST render its target page, and in no case MUST the "not authorized" view appear

#### Scenario: The item set agrees with the route gates

- GIVEN the navigation's role → items lookup and the application's route declarations
- WHEN each item's target route is cross-read against that route's `allowedRoles`
- THEN every item offered to a role MUST appear on a route that admits that role

### Requirement: The Added Item Preserves the Reachability Invariant

The organization profile item MUST satisfy _Every Navigation Item
Targets a Route Its Viewer May Open_ without exception: the route it
targets MUST admit `SYSTEM_ADMIN` through its own `allowedRoles` gate,
so activating it MUST never land its viewer on the "not authorized"
surface. The existing reachability test MUST cover the added item
rather than being relaxed to accommodate it.

#### Scenario: The new item does not lead its viewer to a denial

- GIVEN a signed-in `SYSTEM_ADMIN`
- WHEN they activate the Organization profile item
- THEN the organization profile page MUST render, and the "not authorized" view MUST NOT appear

#### Scenario: The reachability test covers the new item unrelaxed

- GIVEN the navigation's role → items lookup, the route declarations and the reachability test after this change
- WHEN the test runs
- THEN it MUST pass with the added item included, and MUST NOT have been weakened, skipped or given an exception for it

### Requirement: The Navigation Offers No Path to the Review-Session Write Surface

No navigation item rendered for a `SYSTEM_ADMIN`, a `MANAGER` or a
`MAINTENANCE_COMPANY_MANAGER` MUST lead to `/review-sessions` or to any
session-performing view, and the navigation MUST offer none of them a
control to open, resume, answer, record, mark unreviewed, enter an
element `code`, complete or discard a session. This is the mechanism by
which the shipped `review-history-ui` guarantees — that no navigation
control offered to these three roles crosses the write surface — stay
true now that navigation is global rather than confined to one page.

Only `MAINTENANCE_TECHNICIAN` and `COMMUNITY_REPRESENTATIVE` MUST be
offered the Review sessions item.

#### Scenario: The write surface is absent from three roles' navigation

- GIVEN a signed-in `SYSTEM_ADMIN`, `MANAGER` and `MAINTENANCE_COMPANY_MANAGER` in turn
- WHEN every navigation control rendered for them is enumerated
- THEN none MUST navigate to `/review-sessions` or to any session-performing view

#### Scenario: Only the two field roles are offered review sessions

- GIVEN the navigation rendered for each of the five roles
- WHEN the Review sessions item is looked for
- THEN it MUST be present for `MAINTENANCE_TECHNICIAN` and `COMMUNITY_REPRESENTATIVE` only

### Requirement: The Manager's History Item Is Gated on the Role Alone

The `MANAGER`'s Review history item MUST be conditioned on the role
alone and MUST NOT be conditioned on the `VIEW_ALL_REVIEWS` capability.
The client MUST NOT learn, request or infer that capability for the
navigation's sake: no capability field MUST be added to the current-user
endpoint's response, no endpoint MUST be added to expose it, and the
navigation MUST derive no decision from it. The server MUST remain the
sole authority over what the history page returns.

An **ungranted** `MANAGER` MUST therefore see the identical item and,
on activating it, reach the surface's already-shipped empty state — not
a hidden item, not a disabled item, not an error and not a "not
authorized" message.
(Previously: unchanged in this requirement's text. The first scenario below
read "the identical single Review history item", which would now read as the
manager's only item; it is restated as "the identical Review history item".)

#### Scenario: Granted and ungranted managers see the identical navigation

- GIVEN two signed-in `MANAGER` users, one holding `VIEW_ALL_REVIEWS` and one holding no capability
- WHEN the navigation renders for each
- THEN both MUST be offered the identical Review history item — its visibility MUST NOT depend on the capability
  (Previously: "the identical single Review history item".)

#### Scenario: An ungranted manager's item leads to the shipped empty state

- GIVEN a signed-in `MANAGER` holding no capability, in an installation that does contain completed sessions
- WHEN they activate their Review history item
- THEN the history surface's already-shipped empty state MUST be rendered — not an error, not a "not authorized" message and not a blank page

#### Scenario: The navigation never learns the capability

- GIVEN the current-user endpoint's response, the client's auth context and the navigation's own code after this change
- WHEN each is inspected
- THEN none MUST carry or branch on `managerCapabilities` or `VIEW_ALL_REVIEWS`, and no endpoint MUST have been added to expose it

### Requirement: Logout Moves Into the Navigation and the Home Page Carries No Logout of Its Own

The logout control MUST live in the navigation and MUST therefore be
reachable from **every** authenticated page. Its behaviour MUST be
unchanged: it calls the logout operation and then redirects to `/login`.

The entry page's two role-conditional entry links and its logout button
were **removed in the same change that introduced the navigation**, so
the two mechanisms never coexisted on the main branch. The home page
that now sits at `/` MUST NOT render a logout control of its own, and
every link it offers MUST come from the navigation's own role → items
table (see "The Home Page Lists the Role's Sections"), so it can never
offer a section the navigation does not.

The two translation keys those removed links used MUST be deleted from
every locale file, leaving no dead key behind.

(Previously: after the navigation shipped, the entry page MUST render its
health-status readout and nothing else. `home-page` replaces that readout
with the role's sections; the API's `/health` endpoint is unchanged.)

#### Scenario: Logout is reachable from every authenticated page

- GIVEN a signed-in user on any authenticated page, including the wrong-role denial view
- WHEN the page renders
- THEN a logout control MUST be present

#### Scenario: Logout survives an unrecognized role

- GIVEN a signed-in user whose role is not one of the five known `Role` values (e.g. a stale client after a server-side role change)
- WHEN the navigation renders
- THEN it MUST still render a working logout control, with no navigation items

#### Scenario: Logout still clears the session and returns to login

- GIVEN a signed-in user activates the navigation's logout control
- WHEN the logout operation succeeds
- THEN they MUST be redirected to `/login`, exactly as the shipped logout flow already specifies

#### Scenario: The home page renders no logout button of its own

- GIVEN a signed-in user of any role on the home page
- WHEN its own controls are enumerated
- THEN it MUST render no logout button, and every link it renders MUST lead to an item of that role's navigation

#### Scenario: The removed translation keys exist in no locale

- GIVEN the `en`, `es` and `ca` locale files after this change
- WHEN the two keys that labelled the entry page's removed links are looked for
- THEN they MUST be absent from all three

#### Scenario: Two navigation mechanisms never coexist

- GIVEN the state of the main branch at every commit
- WHEN the app's navigation controls are enumerated
- THEN a page MUST NOT offer a role a section link that is not built from the navigation's role → items table

### Requirement: The Home Page Lists the Role's Sections

The home page at `/` MUST say who is signed in (their email and, for a
known role, the role's localized name) and MUST offer one card per item
of the signed-in role's navigation **except Home itself**, in the
navigation's order, grouped under the navigation's localized group
headings (Operations, Setup, Administration), skipping a group the role
has no item in. Each card MUST link to its section and MUST show the
section's localized name and a one-line localized description of what
the section is for.

The cards MUST be built from the same role → items table as the
navigation, never from a second list. A role outside the five known
`Role` values MUST get no card, exactly as it gets no navigation item.

The home page MUST NOT show the system's health status and MUST NOT call
the API's health check; `/health` stays an API endpoint for monitoring
and deployment checks.

#### Scenario: Each role sees its own sections

- GIVEN a signed-in user of any of the five roles
- WHEN the home page renders
- THEN it MUST link to exactly the role's navigation items other than Home, in the navigation's order

#### Scenario: Sections are grouped like the navigation

- GIVEN a signed-in `SYSTEM_ADMIN`
- WHEN the home page renders
- THEN its cards MUST sit under the headings Operations, Setup and Administration, in that order

#### Scenario: A card says what its section is for

- GIVEN a signed-in `MAINTENANCE_TECHNICIAN`
- WHEN the home page renders
- THEN the Review sessions card MUST show its name and a description such as "Start a review or continue a draft"

#### Scenario: The page says who is signed in

- GIVEN a signed-in `MANAGER` with email `someone@sf-manager.example`
- WHEN the home page renders
- THEN it MUST show "Signed in as someone@sf-manager.example (Manager)", localized

#### Scenario: No system status on the home page

- GIVEN a signed-in user of any role
- WHEN the home page renders
- THEN it MUST NOT show a health-status readout and MUST NOT request `/health`

#### Scenario: An unrecognized role gets no section

- GIVEN a signed-in user whose role is not one of the five known `Role` values
- WHEN the home page renders
- THEN it MUST show who is signed in and MUST render no section card

#### Scenario: Every section description exists in every locale

- GIVEN every navigation item other than Home, for every role
- WHEN its description is looked up in `en`, `es` and `ca`
- THEN each locale MUST carry it

### Requirement: The Home Page Shows the Role's Alerts

The home page MUST show an **Alerts** section, between who is signed in
and the section cards, that counts what needs the user's attention, each
alert linking to the page that lists it:

| Alert             | Counted from                                   | Links to        |
| ----------------- | ---------------------------------------------- | --------------- |
| Overdue reviews   | schedule rows with status `OVERDUE`            | Review schedule |
| Never reviewed    | schedule rows with status `NEVER_REVIEWED`     | Review schedule |
| Upcoming reviews  | schedule rows with status `UPCOMING`           | Review schedule |
| Unfinished drafts | the user's own drafts (`GET /review-sessions`) | Review sessions |

A role MUST get the three schedule alerts only if its navigation offers the
Review schedule item, and the drafts alert only if its navigation offers the
Review sessions item; the page MUST NOT request a source for a role that does
not get its alerts. A role that gets neither, `MAINTENANCE_COMPANY_MANAGER`
and an unrecognized role included, MUST see no Alerts section.

An alert MUST be shown only when its count is above zero, and MUST be shown
when it is, in the order of the table, each as a status badge in its
schedule status's tone (the drafts alert neutral) with a localized,
pluralized text such as "2 overdue reviews". When every count is zero the
section MUST say "You have no alerts.", localized. Counts MUST come from the
server's statuses as returned; the client MUST NOT recompute a status or
deadline. While the sources load the section MUST show a localized loading
message, and if any source fails it MUST show one localized error message
and no partial count.

Reminders or notifications sent to responsible parties (the rest of FR-009)
are out of scope.

#### Scenario: A technician sees every kind of alert

- GIVEN a signed-in `MAINTENANCE_TECHNICIAN` whose schedule has 2 `OVERDUE`, 3 `NEVER_REVIEWED`, 4 `UPCOMING` and 5 `UP_TO_DATE` rows, and who has 2 drafts
- WHEN the home page renders
- THEN the Alerts section MUST show "2 overdue reviews", "3 never reviewed" and "4 upcoming reviews", each linking to the Review schedule, and "2 unfinished drafts" linking to Review sessions, in that order

#### Scenario: A count of one is singular

- GIVEN a signed-in `COMMUNITY_REPRESENTATIVE` with 1 `OVERDUE` row
- WHEN the home page renders
- THEN the alert MUST read "1 overdue review"

#### Scenario: Zero counts are left out

- GIVEN a signed-in `MAINTENANCE_TECHNICIAN` with only `UPCOMING` and `UP_TO_DATE` rows and no draft
- WHEN the home page renders
- THEN the only alert MUST be the upcoming one

#### Scenario: Nothing to warn about

- GIVEN a signed-in user whose schedule rows are all `UP_TO_DATE` and who has no draft
- WHEN the home page renders
- THEN the Alerts section MUST say "You have no alerts." and show no alert

#### Scenario: Admin and manager get no drafts alert

- GIVEN a signed-in `SYSTEM_ADMIN` or `MANAGER`
- WHEN the home page renders
- THEN it MUST show the schedule alerts and MUST NOT request the user's drafts

#### Scenario: The company manager sees no alerts

- GIVEN a signed-in `MAINTENANCE_COMPANY_MANAGER`
- WHEN the home page renders
- THEN it MUST show no Alerts section and MUST request neither the schedule nor the drafts

#### Scenario: A failing source shows one message

- GIVEN a signed-in `MAINTENANCE_TECHNICIAN` whose drafts request fails
- WHEN the home page renders
- THEN the Alerts section MUST show "Alerts could not be loaded.", localized, and no count

### Requirement: The Home Page Shows Recent Activity

The home page MUST show a **Recent activity** section, after the Alerts
section and before the section cards, listing the **five** most recently
completed reviews the user can see, newest first by completion time. The
reviews MUST come from the same role-scoped review history as the Review
history page (`GET /review-history`, `review-history`), requested with
`limit=5` so only those five are sent; the client MUST NOT narrow that
scope. Each review MUST show its community as a link to that
review's read-only view (`/review-history/:sessionId`), and, as the link's
description, when it was completed (a localized long date in the
Europe/Madrid time zone) and who performed it: the name frozen at
signing, else the email (`review-history-ui`, _The Performer Is Shown by
the Name Frozen at Signing_). A review whose community name comes back
empty, or whose performer name and email both do (a soft-deleted community
or user), MUST show the same localized neutral label the Review history
page shows ("Unknown community", "Unknown performer"). Below the
list a link MUST lead to the whole review history.

A role MUST get the section only if its navigation offers the Review
history item (all five roles today); an unrecognized role MUST see no
section and no request MUST be made. When there is no completed review to
show, an ungranted `MANAGER` included, the section MUST say "No reviews
have been completed yet.", localized, with no list and no link to the
whole history. While the history loads the section MUST show a localized
loading message, and if it fails, one localized error message.

#### Scenario: The five latest reviews, newest first

- GIVEN a signed-in `MAINTENANCE_TECHNICIAN` who can see seven completed reviews
- WHEN the home page renders
- THEN the Recent activity section MUST list the five most recently completed ones, newest first, each linking to `/review-history/:sessionId`

#### Scenario: When and by whom

- GIVEN a review completed at `2026-11-24T23:30:00Z` by `technician@sf-manager.example`, with no name frozen at signing
- WHEN it is listed
- THEN its description MUST read "Completed on November 25, 2026 by technician@sf-manager.example", localized

#### Scenario: The name frozen at signing comes first

- GIVEN a review completed at `2026-11-24T23:30:00Z` by a performer whose name frozen at signing is `Anna Puig`
- WHEN it is listed
- THEN its description MUST read "Completed on November 25, 2026 by Anna Puig", localized

#### Scenario: A gone community or performer gets a neutral label

- GIVEN a listed review whose community name, performer name and performer email are all empty
- WHEN it is listed
- THEN its link MUST read "Unknown community" and its description MUST end with "by Unknown performer", localized

#### Scenario: Nothing completed yet

- GIVEN a signed-in user who can see no completed review
- WHEN the home page renders
- THEN the section MUST say "No reviews have been completed yet." and MUST show no list and no link to the whole history

#### Scenario: The history cannot be loaded

- GIVEN a signed-in user whose history request fails
- WHEN the home page renders
- THEN the section MUST show "Recent activity could not be loaded.", localized, and no list

#### Scenario: Every role gets the section

- GIVEN a signed-in user of any of the five roles
- WHEN the home page renders
- THEN it MUST show the Recent activity section and MUST request the history once, with `limit=5`

### Requirement: The Navigation Adds No Third Entry Point to the Element History Page

The navigation MUST NOT offer an item leading to
`/communities/:communityId/inspectable-elements/:elementId/history`.
That page is a contextual drill-in whose shipped requirement fixes its
navigation entry points at **exactly two** — the element-list row link
and the session-detail entry link — and a navigation item would be a
third.

The in-page history link that `/review-sessions` already renders MUST
stay: it is a contextual in-page link, not a competing global
mechanism, and a shipped requirement depends on it.

#### Scenario: The element history page still has exactly two entry links

- GIVEN the web routes and pages after this change
- WHEN every navigation entry point to the element history page is enumerated
- THEN exactly two MUST be found — the element-list row link and the session-detail entry link — and the global navigation MUST NOT be among them

#### Scenario: The review-session surface keeps its own history link

- GIVEN a signed-in `MAINTENANCE_TECHNICIAN` or `COMMUNITY_REPRESENTATIVE` on `/review-sessions`
- WHEN the page renders
- THEN its existing in-page history link MUST still be present and still navigate to the history list

### Requirement: Navigation Test Identifiers Do Not Collide With Shipped Ones

Every test identifier the navigation introduces MUST be distinct from
every identifier already used elsewhere in the app, under one consistent
naming convention that marks it as the navigation's own. In particular
the navigation's history item MUST NOT reuse the identifier the
review-session surface already renders for its in-page history link,
which would make that identifier ambiguous on a page showing both.

The shipped review-session page test MUST keep passing **unmodified**
after the navigation wraps that page.

#### Scenario: No identifier is ambiguous on a page that shows both

- GIVEN the review-session surface rendered inside the navigation for a field role
- WHEN each of the page's test identifiers is queried
- THEN each MUST resolve to exactly one element, with no ambiguity between a navigation item and an in-page link

#### Scenario: The shipped review-session test passes unmodified

- GIVEN the review-session page's existing test file, unchanged
- WHEN the suite runs after the navigation ships
- THEN it MUST pass with no edit to that file

#### Scenario: Navigation identifiers follow one convention

- GIVEN every test identifier the navigation renders
- WHEN they are enumerated
- THEN all MUST share one navigation-specific naming convention and none MUST duplicate an identifier used by any other component

### Requirement: The Navigation Is Absent From Printed Output

The navigation, including the signed-in user's email, the language selector
and logout, and the page footer MUST NOT appear in printed output on any
page. Suppression MUST be an actual, verified rule rather than a vacuous one.
(Previously: named the navigation only; the footer did not exist.)

#### Scenario: The navigation does not print

- GIVEN a signed-in `SYSTEM_ADMIN` on the element label page, with the navigation rendered on screen
- WHEN the print output is produced
- THEN the navigation MUST NOT appear in it, and the label MUST print the same content in the same layout, black on white, with the typography of `web-visual-foundation`

#### Scenario: The footer does not print

- GIVEN a signed-in user on the review document page, with the footer rendered on screen
- WHEN the print output is produced
- THEN neither the navigation nor the footer MUST appear in it, and the document MUST print the same content in the same layout, black on white, with the typography of `web-visual-foundation`

#### Scenario: Print suppression is verified in a browser, not only in tests

- GIVEN the label page and the review document page rendered inside the navigation on a running dev server
- WHEN their print previews are inspected
- THEN the navigation and the footer MUST be absent from both previews

### Requirement: Route Gating Is Unchanged by the Wrapping

Applying the navigation to the authenticated routes (**the wrapping**) MUST
preserve route gating exactly: routes MAY be relocated into a dedicated
route-table module, but gating behavior and every route's `allowedRoles`
values MUST be preserved exactly, no route MUST be added or removed **by the
wrapping**, each route's `path` MUST remain paired with its original page
component, and the route-protection component and its test MUST be untouched
— including its precedence order of still loading → no user → wrong role.
"Untouched" for the route-protection component's test file, and for other
shipped files whose comments merely reference the pre-relocation route table,
is narrow: logic and pass/fail conditions MUST NOT change, but comment-text
and test-name updates are explicitly permitted where needed to keep a file's
own documentation accurate about (a) which module now imports a relocated
constant, and (b) which module now holds the relocated route
declarations/comments, and whether a dedicated route test file exists (e.g.
following the route-table relocation above) — none of this is a gating
change; only comment-text updates are permitted, never
assertion/behavior/logic changes. Routes that later slices add (for example
`/review-schedule`) are governed by their own capabilities, not by this
requirement.
(Previously: "no route MUST be added or removed" and "before and after this
change", unqualified, which is false once the review-schedule change adds the
`/review-schedule` route. The claims are scoped to the wrapping.)

#### Scenario: Every route's allowed roles are unchanged

- GIVEN the application's route declarations before and after the wrapping
- WHEN each route's `allowedRoles` array is compared
- THEN every one MUST be byte-identical, and the wrapping MUST NOT have added or removed any declared route
  (Previously: "before and after this change … the set of declared routes MUST be unchanged".)

#### Scenario: Every route's path stays paired with its original component

- GIVEN the application's route declarations before and after the wrapping
- WHEN each route's `path` is compared against the page component it renders
- THEN every route's `path` MUST be paired with the same component it was paired with before the wrapping

#### Scenario: The route-protection component and its test are untouched

- GIVEN the route-protection component and its test file before and after the wrapping
- WHEN they are compared
- THEN the component MUST be unchanged; the test file's logic and pass/fail conditions MUST be unchanged (a comment-text and test-name update to keep its documentation accurate about a relocated import is permitted); and the test MUST still pass

### Requirement: Internationalization Coverage

The navigation MUST contain zero hardcoded user-facing strings. Every
item label and the logout control's label MUST come from translation
keys with real (non-placeholder) values in `en`, `es` and `ca`, enforced
by the existing locale parity test. No role, route path or other raw
value MUST be rendered as visible text.

#### Scenario: Every navigation label is translated in all three locales

- GIVEN the navigation is rendered
- WHEN the active locale is `en`, `es` or `ca`
- THEN every visible label MUST come from a translation key with a real value for that locale, not a placeholder or an English fallback

#### Scenario: The locale parity test covers the added and removed keys

- GIVEN the locale files after this change
- WHEN the parity test runs
- THEN it MUST pass over the navigation's new keys and over the two removed health-page keys alike

### Requirement: The Manager's Schedule Item Is Gated on the Role Alone

The `MANAGER`'s Review schedule item MUST be conditioned on the role alone
and MUST NOT be conditioned on the `VIEW_ALL_REVIEWS` capability, on the
same terms as _The Manager's History Item Is Gated on the Role Alone_. An
ungranted `MANAGER` MUST see the identical item and reach the page's empty
state — not a hidden item, not a disabled item, not an error and not a "not
authorized" message. The new item MUST satisfy _Every Navigation Item
Targets a Route Its Viewer May Open_: the target route MUST admit every role
offered the item, and the existing reachability test MUST cover it unrelaxed.

#### Scenario: Granted and ungranted managers see the identical schedule item

- GIVEN two signed-in `MANAGER` users, one holding `VIEW_ALL_REVIEWS` and one holding no capability
- WHEN the navigation renders for each
- THEN both MUST be offered the identical Review schedule item

#### Scenario: An ungranted manager's item leads to the empty state

- GIVEN a signed-in `MANAGER` holding no capability
- WHEN they activate the Review schedule item
- THEN the schedule page's empty state MUST be rendered, not an error and not a "not authorized" message

#### Scenario: The new item never leads its viewer to a denial

- GIVEN a signed-in user of each of the four roles offered the item
- WHEN they activate it
- THEN the schedule page MUST render and the "not authorized" view MUST NOT appear
- AND the shipped reachability test MUST pass with the item included and without any exception or relaxation

### Requirement: A New Page Opens at the Top

Following a link or a control to another page, or opening a page by its
address, MUST show that page from its top, whatever the scroll position of the
page being left and however long the new page takes to load its content.

#### Scenario: Opening an element from the bottom of a session page

- GIVEN a user on a phone has scrolled to the bottom of a review session page
- WHEN they enter or scan an element's code
- THEN the element page MUST be scrolled to its top, and MUST stay there once its questions have loaded

#### Scenario: Opening a page by its address in a tab already used

- GIVEN a user has scrolled down a page
- WHEN they open another page in the same tab by typing its address or from a bookmark
- THEN that page MUST be at its top, and MUST stay there once its content has loaded

### Requirement: Going Back Returns to the Previous Scroll Position

Going back or forward in the browser's history, or reloading the page, MUST
show the page at the scroll position it had when it was left, also when the
page loads its content again after it is shown. If the page is now too short
for that position, it MUST show its end. As soon as the user scrolls by any
means, taps, clicks or presses a key, the system MUST NOT move the page any
more, whatever loads later.

#### Scenario: Going back to a list that loads again

- GIVEN a user has scrolled down a list and opened one of its items
- WHEN they press the browser's back button
- THEN the list MUST be at the position they left it at once it has loaded

#### Scenario: The user scrolls before the content has loaded

- GIVEN a user has gone back to a page that is still loading its content
- WHEN they scroll, tap, click or press a key, and the content then loads
- THEN the page MUST NOT jump to the previous position

### Requirement: An Unknown Path Shows a Not-Found Page

A path that matches no route MUST NOT render a blank page. For a signed-in
user, any such path MUST render a "page not found" view inside the
authenticated layout, with the navigation, a short localized message and a
link to the home page (`/`), whatever the user's role. For a visitor without
a session, the same path MUST redirect to `/login`, exactly as a protected
route does, so the response MUST NOT reveal whether a path exists.

#### Scenario: A signed-in user opens an unknown path

- GIVEN a signed-in user of any role
- WHEN they open a path that matches no route, such as `/does-not-exist`
- THEN the "page not found" view MUST render with its localized title, message and a link to `/`
- AND the navigation MUST be present, and the "not authorized" view MUST NOT appear

#### Scenario: A visitor without a session opens an unknown path

- GIVEN a visitor with no session
- WHEN they open a path that matches no route
- THEN they MUST be redirected to `/login`, and the "page not found" view MUST NOT render

### Requirement: A Page That Fails Shows a Localized Error

A page that fails MUST NOT blank the app or show a framework's built-in error
screen. When a page's code fails to download (a network error, or a stale tab
asking for code a redeploy removed), the page area MUST show the localized
message "This page could not be loaded. Reload to try again." with a Reload
button. When a page throws while rendering, the page area MUST instead show
the localized message "Something went wrong on this page." with a Reload
button, and the error MUST be reported to the browser console. Inside the
authenticated layout the navigation MUST stay on screen in both cases. An
error that escapes every page (for example one thrown by the layout itself)
MUST show the same "Something went wrong on this page." message and Reload
button, never React Router's "Unexpected Application Error!" screen. The
messages MUST NOT include the error's details.

#### Scenario: A page's code fails to download

- GIVEN a visitor opening any page, `/login` included
- WHEN the page's code fails to download
- THEN the page area MUST show "This page could not be loaded. Reload to try again.", localized, and a Reload button
- AND the "Something went wrong on this page." message MUST NOT appear

#### Scenario: A page throws while rendering

- GIVEN a visitor opening any page, `/login` included
- WHEN the page throws while rendering
- THEN the page area MUST show "Something went wrong on this page.", localized, and a Reload button
- AND the "could not be loaded" message MUST NOT appear
- AND the error MUST be reported to the browser console

#### Scenario: An error escapes every page

- GIVEN a visitor opening any path
- WHEN an error is thrown outside every page, such as by the authenticated layout
- THEN the app MUST show "Something went wrong on this page.", localized, and a Reload button
- AND React Router's "Unexpected Application Error!" screen MUST NOT appear
