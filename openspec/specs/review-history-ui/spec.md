# Review History UI

## Purpose

The web surface for reading completed reviews: a history list of the
`completed` sessions the signed-in user is allowed to see, and a
**read-only** view of one historical session showing its element entries,
answers and observations. **Five** roles reach it —
`MAINTENANCE_TECHNICIAN`, `COMMUNITY_REPRESENTATIVE`,
`MAINTENANCE_COMPANY_MANAGER`, `SYSTEM_ADMIN` and `MANAGER` — and what
each sees is still decided entirely by the server-scoped endpoints owned
by `review-history` and the scope rule owned by `authorization`. `MANAGER`
joins on exactly the same terms as the other four: the same pages, the
same global-navigation entry point, no manager variant. The client gate
stays **role-based**: routes and the navigation item are gated on
`role === 'MANAGER'` alone, never on the `VIEW_ALL_REVIEWS` capability,
which the client never learns — an ungranted manager therefore reaches
the page and sees the normal empty state. The admin reaches the same pages with no reduced or
alternative variant, and — like the maintenance company manager and the
manager — **not** through the `/review-sessions` write surface, which it
must never gain. The field write flow — code entry, answering, completing,
discarding — is owned by `review-session-ui` and is untouched here. This
is the second surface in the app reachable by a non-`SYSTEM_ADMIN` role,
shipped in the same slice as its API per ADR-006's 2026-08-25 addendum.

After `review-history-per-element`, the surface gains **one** per-element
view: a single page showing one inspectable element's header and its
**full** review record across every session it was ever reviewed in, at
`/communities/:communityId/inspectable-elements/:elementId/history`. One
page, **two** entry links — from the element's own row in the community
element list, and from each entry row of the shipped
`ReviewHistoryDetailPage`, which is the link that makes the four
non-admin scopes reachable in a browser at all. The page lives inside a
URL family that is `SYSTEM_ADMIN`-only everywhere else and is
**deliberately** gated on the five history roles instead, because it is a
review-history read. Everything else holds: no filtering, sorting,
pagination or search; no new page family; no layout; and what each role
sees is still decided entirely by the server-scoped endpoint owned by
`review-history`.

Out of scope: pagination, date-range filters, sorting and search
controls; editing, annotating or deleting a completed session; signing
and any export, print, download or send control on this surface — the
printable review document is owned by `review-document-ui`, and this
surface's only link to it is the single **View document** link on the
read-only historical session view; scheduling, overdue indicators,
analytics and notifications (this history surface still ships no scheduling
or overdue indicator: scheduling lives on the separate review-schedule page,
owned by `review-schedule-ui`); offline capability of any kind; any
second per-element view, widget or cross-element rollup beyond the one
page named above.

## Requirements

### Requirement: An Element's Own Review History Page

The system MUST ship **one** page showing a single inspectable element's
review record, at
`/communities/:communityId/inspectable-elements/:elementId/history`.

It MUST render two things and nothing else:

| Region         | Required content                                                                                                                                                                                                       |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Element header | The element's `code`, name, element type (through the shipped localized label map, never the raw enum), location, active/decommissioned state and its community — identifying the physical element the record is about |
| Review record  | One row per entry the server returned, most recent first, each showing when the review was recorded, who recorded it, whether the element was reviewed or left unreviewed, and its observations                        |

Each row MUST link to that entry's session on the already-shipped
read-only historical session view at `/review-history/:sessionId`. That
link MUST be the row's only action.

The page MUST render the server's result **unfiltered and unreordered**:
it MUST NOT hide, group, re-sort, paginate or truncate rows, and it MUST
NOT compute or display any derived figure — no count-based status, no
"last inspected" badge, no interval, no overdue or due indicator.

It MUST offer **no** mutating control of any kind: nothing that edits,
reopens, answers, records, marks unreviewed, enters an element `code`,
completes, discards, signs, exports, decommissions, reactivates or
deletes.

It MUST render three distinct states, none of which MUST be a blank page:

| State               | Required rendering                                                                                                                                                   |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Loading             | An explicit loading indication while the request is in flight                                                                                                        |
| Empty               | For an element the caller reaches whose record is empty, an explicit empty state — **not** an error and **not** a "not authorized" message                           |
| Unreachable / error | For a rejected or failed request, one uniform localized message selected from `ApiError.status`/`.code`, never by comparing a server-supplied English message string |

The unreachable message MUST be identical whether the element does not
exist, is soft-deleted, belongs to another community, or is simply out of
the caller's scope — it MUST NOT state or imply that the element exists.

Every user-facing string the page introduces MUST come from a translation
key with real (non-placeholder) values in `en`, `es` and `ca`.

This page MUST NOT become a general element detail or management page: no
element field MUST be editable on it, and no element-management action
MUST be offered from it.

#### Scenario: The page shows the element and its full record

- GIVEN an element reviewed in three `completed` sessions the caller can see
- WHEN they open the element's history page
- THEN the element's `code`, name, localized type, location, state and community MUST be shown, together with all three entries, most recent first

#### Scenario: Each row opens its session's read-only view

- GIVEN the element history page rendering at least one entry
- WHEN the user activates that row's link
- THEN the read-only historical session view of that entry's session MUST be reached

#### Scenario: The server's result is rendered unfiltered and unreordered

- GIVEN the server returns a list of entries in its own order
- WHEN the page renders
- THEN every returned entry MUST be shown, in the order received, with none hidden, grouped, re-sorted, paginated or truncated client-side

#### Scenario: No derived figure is displayed

- GIVEN an element history page with several entries
- WHEN its rendered data is enumerated
- THEN no count-based status, "last inspected" badge, interval, overdue or due indicator MUST be computed or shown

#### Scenario: No mutating or element-management control renders

- GIVEN the element history page
- WHEN its controls are enumerated
- THEN none MUST offer edit, reopen, answer, record, mark-unreviewed, code entry, complete, discard, sign, export, delete, decommission or reactivate, and no element field MUST be editable

#### Scenario: A reachable element with no reviews shows an empty state

- GIVEN a `SYSTEM_ADMIN` opens the history page of an element that has never been reviewed
- WHEN the page renders
- THEN the element header MUST be shown with an explicit empty state — not an error, not a "not authorized" message and not a blank page

#### Scenario: A decommissioned element's page renders its record and its state

- GIVEN a decommissioned element with two past reviews
- WHEN a caller who can see them opens its history page
- THEN both entries MUST render and the header MUST show the element as decommissioned, through a localized label rather than a raw value

#### Scenario: Every unreachable cause shows the same message

- GIVEN the user opens, in turn, the history page of a nonexistent element, a soft-deleted element, an element of another community, and an element outside their own scope
- WHEN each rejection is shown
- THEN the displayed message MUST be identical in all four cases and MUST NOT state or imply that the element exists

#### Scenario: Error handling does not branch on English message text

- GIVEN the element history page mapping an API error to a UI message
- WHEN it selects the message
- THEN it MUST branch only on `ApiError.status` and `.code`

#### Scenario: A loading state renders while the request is in flight

- GIVEN the element history request has not yet resolved
- WHEN the page renders
- THEN an explicit loading indication MUST be shown, not a blank page and not an empty state

#### Scenario: Every new string is translated in all three locales

- GIVEN the translation keys this page introduces
- WHEN `en`, `es` and `ca` are compared
- THEN each key MUST have a real, non-placeholder value in all three, enforced by the existing locale parity test

### Requirement: Two Entry Links Reach the Element History Page

The element history page MUST be reachable by navigation, without a
hand-typed URL, through **exactly two** entry links. Neither MUST
introduce a new page, a new layout or a new control family.

| Entry link                      | Where                                                                                                                                         | Who reaches it                                       |
| ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| From the element itself         | A per-row action on the community's element list, alongside the shipped per-element print action                                              | `SYSTEM_ADMIN`, the only role that reaches that list |
| From a session's history detail | A per-entry action on each entry row of the shipped read-only historical session view, leading to **that entry's own element's** full history | All five history roles                               |

The second link is **required, not optional**: every role other than
`SYSTEM_ADMIN` reaches no element list, so without it four of the five
scopes would have no browser path to a feature their API scope grants
them. Shipping the endpoint with only the element-list link MUST be
treated as an incomplete slice.

Each link MUST target exactly **one** element — the element of its own
row or entry. No list-level, bulk or cross-element history action MUST be
offered anywhere.

An entry row whose element no longer resolves MUST NOT offer the link at
all, rather than offering one that leads to a rejection.

Neither link MUST alter its host page otherwise: the element list's
existing columns and actions, and the session detail view's existing
rendering of entries, answers and observations, MUST be unchanged apart
from the added link — and, on the session detail view only, apart from
the single **View document** link this change adds
(_Read-Only Historical Session View_).

#### Scenario: The element list row reaches that element's history

- GIVEN a `SYSTEM_ADMIN` viewing community C's element list containing element E
- WHEN they trigger the history action on E's row
- THEN E's history page — and no other element's — MUST be reached

#### Scenario: A session entry row reaches that entry's element's history

- GIVEN any of the five history roles viewing a completed session whose record contains an entry for element E
- WHEN they trigger that entry's element-history action
- THEN E's history page MUST be reached, showing E's record across all its sessions, not only the session they came from

#### Scenario: All four non-admin roles have a browser path to the feature

- GIVEN a `MAINTENANCE_TECHNICIAN`, a `COMMUNITY_REPRESENTATIVE`, a `MAINTENANCE_COMPANY_MANAGER` and a `MANAGER` holding `VIEW_ALL_REVIEWS`, each with at least one readable session containing an element entry
- WHEN each navigates via the global navigation's Review history item, reachable from any authenticated page, through the history list and into a session's detail view
- THEN each MUST be offered a control leading to that entry's element's history page, with no hand-typed URL required

#### Scenario: An entry whose element no longer resolves offers no link

- GIVEN a session detail view containing an entry whose inspectable element was soft-deleted after completion
- WHEN that row renders
- THEN no element-history link MUST be offered on it, and the row MUST still render its answers and observations as it already does

#### Scenario: No bulk or cross-element history action is offered

- GIVEN the community element list and the session detail view after this change
- WHEN their list-level actions are enumerated
- THEN none MUST offer the history of more than one element at a time

#### Scenario: The host pages are otherwise unchanged

- GIVEN the community element list and the read-only session detail view before and after this change
- WHEN each is compared
- THEN the only differences MUST be the added per-row element-history link and, on the session detail view only, the single **View document** link — no column removed or reordered, no existing action changed, and no rendering of entries, answers or observations altered

### Requirement: The Element History Route Is Gated on the Five History Roles Despite Its Admin-Only URL Family

The element history route MUST be restricted to authenticated users
holding `MAINTENANCE_TECHNICIAN`, `COMMUNITY_REPRESENTATIVE`,
`MAINTENANCE_COMPANY_MANAGER`, `SYSTEM_ADMIN` or `MANAGER` — the **same
five** roles as every other review-history route — even though every
**other** route under `/communities/:communityId/inspectable-elements/**`
is `SYSTEM_ADMIN`-only.

This divergence is **deliberate**: the page is a review-history read that
happens to be keyed by an element, and gating it like its URL neighbours
would collapse a five-scope feature to one role. It MUST be defended
against being "fixed" in either direction — neither narrowed to
`SYSTEM_ADMIN` to match the family, nor used as precedent to widen any
other route of that family.

The intent MUST be recorded where a future reader will meet it: an
explicit in-place comment on the route declaration naming both the five
allowed roles and the family's `SYSTEM_ADMIN`-only default, plus a route
gate test that names both.

The `MANAGER` gate MUST be the role alone and MUST NOT be conditioned on
the `VIEW_ALL_REVIEWS` capability, which the client never learns: an
ungranted `MANAGER` MUST therefore reach the route and receive the
surface's uniform unreachable message from the server's rejection, never
a client-side "not authorized" screen. An unauthenticated visitor MUST be
redirected to `/login`.

No other route of the `inspectable-elements` family MUST change its gate,
and no element-management route MUST become reachable by any non-admin
role.

#### Scenario: All five history roles reach the element history route

- GIVEN the caller is authenticated as `MAINTENANCE_TECHNICIAN`, `COMMUNITY_REPRESENTATIVE`, `MAINTENANCE_COMPANY_MANAGER`, `SYSTEM_ADMIN` or `MANAGER`
- WHEN they navigate to the element history route
- THEN the page MUST render for each, and in no case MUST the client's "not authorized" message appear

#### Scenario: An ungranted manager reaches the route and gets the server's answer

- GIVEN a signed-in `MANAGER` holding no capability, navigating directly to an existing element's history route
- WHEN the page resolves
- THEN the route MUST NOT refuse them client-side, and the surface's uniform unreachable message MUST be shown from the server's rejection

#### Scenario: The rest of the element family stays admin-only

- GIVEN the caller is authenticated as any role other than `SYSTEM_ADMIN`
- WHEN they navigate to the community element list, create, edit or label routes
- THEN an explicit "not authorized" message MUST be shown for each — the history route's widening MUST NOT have extended to any of them

#### Scenario: The divergence is documented and gate-tested

- GIVEN the element history route declaration after this change
- WHEN it is inspected
- THEN an explicit comment MUST name both the five allowed roles and the `inspectable-elements` family's `SYSTEM_ADMIN`-only default, and a route gate test MUST assert both the five-role allowance here and the admin-only default on a sibling route

#### Scenario: Unauthenticated visitor redirected to login

- GIVEN the caller is not authenticated
- WHEN they navigate to the element history route
- THEN they MUST be redirected to `/login`

### Requirement: Role-Gated Route Access for the History Views

The system MUST restrict every review-history route to authenticated
users holding `MAINTENANCE_TECHNICIAN`, `COMMUNITY_REPRESENTATIVE`,
`MAINTENANCE_COMPANY_MANAGER`, `SYSTEM_ADMIN` or `MANAGER`. All five MUST
reach the identical surface, with no reduced or alternative variant. The
`MANAGER` gate MUST be the role alone: it MUST NOT be conditioned on the
`VIEW_ALL_REVIEWS` capability, so a `MANAGER` without it reaches the same
surface and sees the shipped empty state (see _The Manager Reaches the
Shipped History Surface, Granted or Not_). An authenticated user of any
other role who reaches such a route MUST see an explicit "not authorized"
message, not a silent redirect. An unauthenticated visitor MUST be
redirected to `/login`.

"Every review-history route" MUST be read by **behaviour, not by URL
prefix**. It now includes one route outside the `/review-history*` family
— the element history route under
`/communities/:communityId/inspectable-elements/:elementId/history` — and
that route MUST carry the identical five-role gate, per _The Element
History Route Is Gated on the Five History Roles Despite Its Admin-Only
URL Family_. A future review-history view placed under any other URL
prefix MUST likewise take this gate; matching its URL neighbours instead
MUST be treated as a defect.

Standing note on the deny branch: `Role` has exactly five members, so
widening every review-history route to all five makes "any role other
than the five above" the empty set — no role can witness the deny branch
on this route family through an HTTP request. The deny-branch guarantee
is not lost: it is exercised on route families that still exclude a role,
namely `/review-sessions*` (below) and the rest of the
`/communities/:communityId/inspectable-elements/**` family, which stays
`SYSTEM_ADMIN`-only.
(Previously: the requirement governed the `/review-history*` routes
alone, and the standing note explained only why no deny scenario remains
on that family. This change adds a review-history route that lives under
a different — and otherwise `SYSTEM_ADMIN`-only — URL prefix, so the
requirement's reach is restated as behavioural rather than prefix-based,
and the deny branch gains a second family that still exercises it.)

#### Scenario: A technician reaches the history views

- GIVEN the caller is authenticated as `MAINTENANCE_TECHNICIAN`
- WHEN they navigate to a review-history route
- THEN the history surface MUST be shown

#### Scenario: A representative reaches the identical history views

- GIVEN the caller is authenticated as `COMMUNITY_REPRESENTATIVE`
- WHEN they navigate to a review-history route
- THEN the same surface MUST be shown, with no reduced or alternative variant

#### Scenario: A maintenance company manager reaches the identical history views

- GIVEN the caller is authenticated as `MAINTENANCE_COMPANY_MANAGER`
- WHEN they navigate to a review-history route
- THEN the same surface MUST be shown, with no reduced, alternative or manager-specific variant

#### Scenario: A system admin reaches the identical history views

- GIVEN the caller is authenticated as `SYSTEM_ADMIN`
- WHEN they navigate to a review-history route, list or detail
- THEN the same surface MUST be shown, with no reduced, alternative or admin-specific variant

#### Scenario: A MANAGER reaches the identical history views whether granted or not

- GIVEN the caller is authenticated as `MANAGER`, once holding `VIEW_ALL_REVIEWS` and once holding no capability
- WHEN they navigate to a review-history route, list or detail
- THEN in both cases the same surface MUST be shown, with no reduced, alternative or manager-specific variant, and in neither case MUST the "not authorized" message appear

#### Scenario: The element history route carries the same five-role gate

- GIVEN each of the five history roles in turn
- WHEN they navigate to `/communities/:communityId/inspectable-elements/:elementId/history`
- THEN each MUST reach the page, and none MUST be refused client-side — despite every sibling route of that URL family being `SYSTEM_ADMIN`-only

#### Scenario: The manager is still denied the review-session write routes

- GIVEN the caller is authenticated as `MAINTENANCE_COMPANY_MANAGER`
- WHEN they navigate directly to a `/review-sessions` route by hand-typed URL
- THEN an explicit "not authorized" message MUST be shown and no session-performing view MUST render

#### Scenario: The admin is denied the review-session write routes too

- GIVEN the caller is authenticated as `SYSTEM_ADMIN`
- WHEN they navigate directly to a `/review-sessions` route by hand-typed URL
- THEN an explicit "not authorized" message MUST be shown and no session-performing view MUST render — the history widening MUST NOT extend to the write surface

#### Scenario: The MANAGER is denied the review-session write routes too

- GIVEN the caller is authenticated as `MANAGER`, granted or ungranted
- WHEN they navigate directly to a `/review-sessions` route by hand-typed URL
- THEN an explicit "not authorized" message MUST be shown and no session-performing view MUST render

#### Scenario: The deny branch is still exercised on the element-management routes

- GIVEN the caller is authenticated as any role other than `SYSTEM_ADMIN`
- WHEN they navigate directly to a community's element list, create, edit or label route
- THEN an explicit "not authorized" message MUST be shown — the element history route's five-role gate MUST NOT have widened its siblings

#### Scenario: Unauthenticated visitor redirected to login

- GIVEN the caller is not authenticated
- WHEN they navigate to any review-history route, including the element history route
- THEN they MUST be redirected to `/login`

### Requirement: A Reachable Entry Point From the Existing Review-Session Surface

A signed-in `MAINTENANCE_TECHNICIAN` or `COMMUNITY_REPRESENTATIVE` MUST
be able to reach the history list by navigation from the existing
`/review-sessions` surface, without typing a URL by hand. Opening a row
of the history list MUST navigate to that session's read-only view.

#### Scenario: History is reachable by navigation

- GIVEN a user with either in-scope role is signed in and viewing the existing review-session surface
- WHEN they look for their past reviews
- THEN a control MUST be offered that navigates to the history list, with no hand-typed URL required

#### Scenario: A history row opens its session

- GIVEN the history list shows at least one completed session
- WHEN the user activates that row
- THEN the read-only view of that session MUST be shown

### Requirement: A Reachable Entry Point for the Maintenance Company Manager That Bypasses the Write Surface

A signed-in `MAINTENANCE_COMPANY_MANAGER` MUST be able to reach the
history list by navigation, without typing a URL by hand, through a
control that does **not** route through the `/review-sessions`
review-session surface. That surface is the write flow owned by
`review-session-ui`, which this role MUST NOT gain: no navigation path
offered to a manager MUST lead to it, and no control offering to open,
resume, answer, complete or discard a session MUST be rendered for them
anywhere in the app.

That control MUST now be the **global navigation's Review history item**
(`app-navigation`), rendered on **every** authenticated page rather than
on the app's entry page alone — so the requirement is no longer satisfied
by a landing-page link, which is deleted by the same change.
Correspondingly, the write-surface guarantee MUST be read against the
global navigation: when _"every navigation control rendered for them"_ is
enumerated, the global navigation's items MUST be included in that
enumeration, and this role's single item MUST be the history list.
(Previously: the entry point was a role-conditional link on the app's
entry page, and the write-surface scenario enumerated the controls
rendered on that page. The link is removed in this change and the
mechanism becomes global, so the requirement names the navigation as the
entry point and the enumeration explicitly covers it on every page.)

#### Scenario: The manager reaches history from any authenticated page

- GIVEN a `MAINTENANCE_COMPANY_MANAGER` is signed in and on any authenticated page, including the wrong-role denial view
- WHEN they look for their company's past reviews
- THEN a navigation control MUST be offered that navigates directly to the history list, with no hand-typed URL required

#### Scenario: The manager's path never crosses the write surface

- GIVEN a signed-in `MAINTENANCE_COMPANY_MANAGER`
- WHEN every navigation control rendered for them is enumerated — the global navigation's items included
- THEN none MUST navigate to `/review-sessions` or to any session-performing view

#### Scenario: The manager's navigation offers exactly two items

- GIVEN a signed-in `MAINTENANCE_COMPANY_MANAGER`
- WHEN the global navigation renders for them
- THEN it MUST offer exactly two items, Home and the history list, plus the logout control and nothing else

#### Scenario: No write control is rendered for the manager

- GIVEN a `MAINTENANCE_COMPANY_MANAGER` viewing the history list and a session's read-only view
- WHEN the controls on each are enumerated
- THEN none MUST offer to open, resume, answer, record, mark unreviewed, enter an element `code`, complete or discard a session

#### Scenario: The other two roles' entry point is unchanged

- GIVEN a signed-in `MAINTENANCE_TECHNICIAN` or `COMMUNITY_REPRESENTATIVE`
- WHEN they reach the history list
- THEN the shipped `/review-sessions` in-page entry point MUST still work exactly as before, unaffected by the manager's navigation item

### Requirement: The Manager Reaches the Shipped History Surface, Granted or Not

A signed-in `MANAGER` MUST reach the review-history list and the
read-only session view through the **same pages already shipped for the
other four roles**, with no new page, no manager variant, no additional
column and no additional control. Widening the surface to this role MUST
be role-widening only.

They MUST be able to reach the history list by navigation without typing
a URL by hand, through the **global navigation's Review history item**
(`app-navigation`) — the same item the `MAINTENANCE_COMPANY_MANAGER` and
`SYSTEM_ADMIN` reach it by, now rendered on **every** authenticated page
rather than on the app's entry page alone. Opening a row MUST navigate to
that session's read-only view.

Both the route gate and that navigation item MUST be conditioned on the
**role alone** and MUST NOT be conditioned on the `VIEW_ALL_REVIEWS`
capability. The client MUST NOT learn, request or infer the capability:
no capability field MUST be added to the current-user endpoint's
response, no new endpoint MUST be added to expose it, and no client-side
authorization decision — the navigation's own item filtering included —
MUST be derived from it. The server MUST remain the sole authority over
what the page returns.

Consequently, a `MANAGER` **without** the capability MUST see the
identical navigation item, reach the history list and see the surface's
already-shipped **empty state** — not an error, not a "not authorized"
message, and not a hidden or disabled item. Their detail-route access
MUST resolve to the surface's existing uniform unreachable-session
message, per _An Unreachable Session Gets One Uniform Message_.

That navigation path MUST NOT cross the `/review-sessions` write surface
owned by `review-session-ui`, which this role MUST NOT gain: no
navigation control offered to a `MANAGER` — the global navigation's items
included — MUST lead to it, and no control offering to open, resume,
answer, record, mark unreviewed, enter an element `code`, complete or
discard a session MUST be rendered for them anywhere on this surface.

The other four roles' experience MUST be unchanged — same pages, same
rows, same controls. This change MUST add no new user-facing string and
therefore no new translation key **to this surface**; the navigation's
own labels are new keys owned by `app-navigation`, not by this
capability.
(Previously: the entry point was a role-conditional link on the app's
entry page, gated on the role alone, and the capability-independence
scenarios were phrased against that page. The link is removed in this
change and the mechanism becomes the global navigation, so the
requirement names the navigation as the entry point, extends the
"client never learns the capability" prohibition to the navigation's item
filtering, and clarifies that the navigation's own labels are not this
surface's keys.)

#### Scenario: The manager reaches history from any authenticated page

- GIVEN a `MANAGER` is signed in and on any authenticated page
- WHEN they look for the installation's past reviews
- THEN a navigation control MUST be offered that navigates directly to the history list, with no hand-typed URL required

#### Scenario: The navigation item is shown regardless of the capability

- GIVEN two signed-in `MANAGER` users, one holding `VIEW_ALL_REVIEWS` and one holding no capability
- WHEN the navigation is rendered for each
- THEN both MUST be offered the identical history item — its visibility MUST NOT depend on the capability, and neither MUST see it hidden or disabled

#### Scenario: A granted manager sees the installation's sessions on the shipped page

- GIVEN a `MANAGER` holding `VIEW_ALL_REVIEWS` and completed sessions across several companies and communities
- WHEN they open the history list
- THEN the shipped list page MUST render every session the server returned, with the same row shape a `SYSTEM_ADMIN` sees and no manager-only column, badge, section or control

#### Scenario: An ungranted manager sees the normal empty state

- GIVEN a signed-in `MANAGER` holding no capability, in an installation that does contain completed sessions
- WHEN they open the history list
- THEN the surface's already-shipped empty state MUST be rendered — not an error, not a "not authorized" message, and not a blank page

#### Scenario: An ungranted manager opening a session by URL gets the uniform message

- GIVEN a signed-in `MANAGER` holding no capability and the URL of an existing completed session's detail route
- WHEN they navigate to it directly
- THEN the surface's existing uniform unreachable-session message MUST be shown, identical to the one shown for a nonexistent session

#### Scenario: The client never learns the capability

- GIVEN the current-user endpoint's response, the client's auth context, the client's route-gating code and the navigation's role → items lookup after this change
- WHEN each is inspected
- THEN none MUST carry or branch on `managerCapabilities` or `VIEW_ALL_REVIEWS`, and no endpoint MUST have been added to expose it

#### Scenario: The manager's path never crosses the write surface

- GIVEN a signed-in `MANAGER`, granted or ungranted
- WHEN every navigation control rendered for them is enumerated — the global navigation's items included
- THEN none MUST navigate to `/review-sessions` or to any session-performing view, and none MUST offer to open, resume, answer, record, mark unreviewed, enter an element `code`, complete or discard a session

#### Scenario: The other four roles' surface is unchanged

- GIVEN a signed-in `MAINTENANCE_TECHNICIAN`, `COMMUNITY_REPRESENTATIVE`, `MAINTENANCE_COMPANY_MANAGER` and `SYSTEM_ADMIN`
- WHEN each reaches the history list and a session's read-only view after this change
- THEN each MUST see exactly what they saw before it — their rows and controls unaffected by the manager's widening

#### Scenario: This surface gains no new string

- GIVEN the review-history UI's own translation keys before and after this change
- WHEN they are compared
- THEN they MUST be identical — the navigation's labels are `app-navigation`'s keys and MUST NOT be added to this surface's namespace

### Requirement: The System Admin Reaches the Shipped History Surface Unchanged

A signed-in `SYSTEM_ADMIN` MUST reach the review-history list and the
read-only session view through the **same pages already shipped for the
other four roles**, with no new page, no admin variant, no additional
column and no additional control. Widening the surface to this role MUST
be role-widening only.

They MUST be able to reach the history list by navigation without typing
a URL by hand, through the **global navigation's Review history item**
(`app-navigation`), rendered on **every** authenticated page. The app's
entry page is now the home page (`app-navigation`, "The Home Page Lists
the Role's Sections"): it offers the admin a Review history card, built
from the same role → items table as the navigation, so it adds no path
the navigation does not offer; what else the home page shows is
`app-navigation`'s to define. Opening a row MUST navigate to that
session's read-only view.

That navigation path MUST NOT cross the `/review-sessions` write surface
owned by `review-session-ui`, which this role MUST NOT gain: no
navigation control offered to an admin — the global navigation's items
included — MUST lead to it, and no control offering to open, resume,
answer, record, mark unreviewed, enter an element `code`, complete or
discard a session MUST be rendered for them anywhere on this surface.
Review history MUST be the admin's **only** history-or-session item; the
admin's other navigation items belong to Home, the administrative
sections, the Organization profile and the Review schedule, and MUST NOT
include the review-session flow.

The other roles' experience MUST be unchanged — same pages, same rows,
same controls — and that regression check covers **all four** other
roles, including `MANAGER`: a `MANAGER`, granted or ungranted, MUST see
exactly what this and the sibling `review-history-ui` requirements
already commit this role to (see _The Manager Reaches the Shipped History
Surface, Granted or Not_), unaffected by anything the admin's own
navigation does.
(Previously: the admin's entry point was a role-conditional link on the
app's entry page, justified by the absence of an admin dashboard. That
link is removed in this change and the mechanism becomes the global
navigation, which also carries the admin's five administrative sections —
so the requirement names the navigation as the entry point and adds the
guarantee that none of those seven items is the review-session write
surface. The counts "other six navigation items", "seven" and "seven-item"
were already stale once the Organization profile item shipped (eight items)
and are false with the Review schedule item (nine); the text and the two
scenarios below no longer count items.)
(Previously: the app's entry page carried no link and no admin dashboard
existed. Since `home-page` the entry page is the home page, whose cards
come from the navigation's table.)

#### Scenario: The admin reaches history from any authenticated page

- GIVEN a `SYSTEM_ADMIN` is signed in and on any authenticated page
- WHEN they look for the installation's past reviews
- THEN a navigation control MUST be offered that navigates directly to the history list, with no hand-typed URL required

#### Scenario: The admin sees the identical shipped pages

- GIVEN a `SYSTEM_ADMIN` viewing the history list and a session's read-only view
- WHEN both are compared with what a `MAINTENANCE_COMPANY_MANAGER` sees
- THEN they MUST be the same pages and the same row shape, with no admin-only column, badge, section or control

#### Scenario: A history row opens its session for the admin

- GIVEN the admin's history list shows at least one completed session
- WHEN they activate that row
- THEN the read-only view of that session MUST be shown

#### Scenario: The admin's path never crosses the write surface

- GIVEN a signed-in `SYSTEM_ADMIN`
- WHEN every navigation control rendered for them is enumerated — all of the global navigation's items included
- THEN none MUST navigate to `/review-sessions` or to any session-performing view
  (Previously: "all seven of the global navigation's items included".)

#### Scenario: No write control is rendered for the admin

- GIVEN a `SYSTEM_ADMIN` viewing the history list and a session's read-only view
- WHEN the controls on each are enumerated
- THEN none MUST offer to open, resume, answer, record, mark unreviewed, enter an element `code`, complete or discard a session

#### Scenario: The other four roles' surface is unchanged, MANAGER included

- GIVEN a signed-in `MAINTENANCE_TECHNICIAN`, `COMMUNITY_REPRESENTATIVE`, `MAINTENANCE_COMPANY_MANAGER`, and a `MANAGER` (once granted `VIEW_ALL_REVIEWS`, once holding no capability)
- WHEN each reaches the history list and a session's read-only view after this change
- THEN each MUST see exactly what they were already committed to seeing — their rows and controls unaffected by the admin's navigation, and the granted/ungranted manager's own experience exactly as specified by _The Manager Reaches the Shipped History Surface, Granted or Not_
  (Previously: "unaffected by the admin's seven-item navigation".)

### Requirement: The History List Renders the Server-Scoped Result Unfiltered

The list MUST render exactly what the scoped endpoint returns, in the
order it returns them. The client MUST NOT apply any scope, role,
community, company or performer filtering of its own — client-side scope
filtering is a security anti-pattern and contradicts the house rule
already documented on the existing list pages. This MUST hold for the
company-wide list too, which is the largest of the three and therefore
the most tempting to trim client-side.

Each row MUST identify its session well enough to open it; for a caller
who can see more than one community, MUST show which community it belongs
to; and for a caller whose scope spans sessions performed by more than one
user, MUST identify **who performed** the session. Loading, empty and
error MUST each be a distinct, single rendered state; a blank screen MUST
NOT be shown.
(Previously: rows had to show the community for a multi-community caller,
with no requirement to identify the performer.)

#### Scenario: Rows are rendered as returned

- GIVEN the scoped history endpoint returns a list of completed sessions
- WHEN the list view renders
- THEN every returned row MUST be shown, in the returned order, with no client-side filtering step applied

#### Scenario: A manager's company-wide list is rendered unfiltered

- GIVEN a `MAINTENANCE_COMPANY_MANAGER` whose endpoint returns sessions from several technicians and several communities
- WHEN the list view renders
- THEN every returned row MUST be shown, with no client-side narrowing by community, performer or date

#### Scenario: An empty history renders an empty state

- GIVEN the scoped history endpoint returns an empty list
- WHEN the list view renders
- THEN a localized empty state MUST be shown, and it MUST NOT be an error state

#### Scenario: Distinct loading and error states

- GIVEN the history request is loading, and separately fails
- WHEN the list view renders in each case
- THEN each case MUST show its own distinct state, never a blank screen

#### Scenario: A multi-community caller sees each row's community

- GIVEN a `COMMUNITY_REPRESENTATIVE` or `MAINTENANCE_COMPANY_MANAGER` whose result spans more than one community
- WHEN their history list renders
- THEN each row MUST show the community the session belongs to

#### Scenario: A multi-performer caller sees who performed each row

- GIVEN a `MAINTENANCE_COMPANY_MANAGER` whose result contains sessions performed by two different technicians
- WHEN their history list renders
- THEN each row MUST identify the user who performed that session

### Requirement: Read-Only Historical Session View

Opening a completed session MUST render its recorded record — every
element entry with its answers and its observations, including elements
left unreviewed with their reason — and MUST offer **no** mutating
control. Specifically, no control MUST offer to edit, reopen, answer,
record, mark unreviewed, enter an element `code`, complete, discard,
sign, export, print or delete. The view MUST be reachable for a session
the caller did not perform whenever the server returns it.

The view MUST offer exactly **one** non-mutating **View document** link,
leading to that session's document page (`review-document-ui`), for
every one of the five history roles. Apart from that link and the
element photos below, its existing rendering of entries, answers and
observations, and its per-entry element-history links, MUST be unchanged.

The view MUST show the photos of the session (`review-history` _Photos of
a Completed Review Are Read Through the History Guards_) inside the entry
of the element each belongs to, oldest first, as thumbnails that each open
the full photo in a new tab, with a numbered text alternative ("Photo 1")
and a numbered accessible name for the link. An entry without photos MUST
show no photo list. A photo whose element has no entry in the record (the
element left the session's set of elements between the upload and the
completion) MUST be shown in one "Other photos" group after the entries,
oldest first, as the same thumbnails with a numbered text alternative
("Other photo 1") and accessible name, also when the record has no entry;
there is no such group when every photo has its entry (EN-228).
(Previously: such a photo MAY be left out, a known limitation.) The photos MUST load separately from
the record, only once the record has loaded: when
they cannot be loaded, the record MUST still render in full, with one note
saying the photos could not be loaded. The view MUST NOT offer any control
to add, replace or remove a photo.
(Previously: the **View document** link was the view's only addition.)

#### Scenario: The recorded record is rendered in full

- GIVEN a completed session with answered elements and one element marked unreviewed with a reason
- WHEN its read-only view renders
- THEN every entry MUST be shown with its snapshotted question wording, its recorded answer values, and the unreviewed element's observations

#### Scenario: No mutating control renders

- GIVEN the read-only view of a completed session
- WHEN its controls are enumerated
- THEN none MUST offer edit, reopen, answer, record, mark-unreviewed, code entry, complete, discard, sign, export, print or delete

#### Scenario: An entry whose element no longer resolves still renders

- GIVEN a completed session one of whose inspectable elements was decommissioned or soft-deleted after completion
- WHEN its read-only view renders
- THEN that entry MUST still be shown with its answers and observations, under a localized neutral label in place of the missing element identity, and MUST NOT render as a blank, an error or a raw identifier

#### Scenario: A representative opens a session they did not perform

- GIVEN a `COMMUNITY_REPRESENTATIVE` whose history list includes a technician-performed session
- WHEN they open it
- THEN its full recorded record MUST be shown, identically to the performer's view and still with no mutating control

#### Scenario: The view offers one View document link

- GIVEN any of the five history roles on the read-only view of a completed session
- WHEN its controls are enumerated
- THEN exactly one **View document** link MUST be offered, and it MUST lead to that session's document page

#### Scenario: The link changes nothing else on the view

- GIVEN the read-only session view before and after this change
- WHEN both are compared
- THEN the only differences MUST be the added **View document** link and the element photos
  (Previously: "the only difference MUST be the added **View document** link".)

#### Scenario: Each element's photos show inside its entry

- GIVEN a completed session with two photos of element E1 and one of element E2, read by any of the five history roles
- WHEN its read-only view renders
- THEN E1's entry MUST show its two photos in order and E2's entry its one photo, each a thumbnail linking to the full photo in a new tab, and an entry without photos MUST show no photo list

#### Scenario: A photo without an entry shows under "Other photos"

- GIVEN a completed session with a photo whose element has no entry in the record
- WHEN its read-only view renders
- THEN that photo MUST be shown in one "Other photos" group after the entries, as "Other photo 1", and no entry MUST show it

#### Scenario: A photo failure does not hide the record

- GIVEN a completed session whose photos cannot be loaded
- WHEN its read-only view renders
- THEN every entry MUST still render with its answers and observations, and one note MUST say the photos of the review could not be loaded

#### Scenario: No photo control renders

- GIVEN the read-only view of a completed session with photos
- WHEN its controls are enumerated
- THEN none MUST offer to add, replace or remove a photo

### Requirement: The Performer Is Shown by the Name Frozen at Signing

Wherever the history views identify who performed a session — the history
list, the read-only historical session view, the element history page's
review record and the home page's recent activity — they MUST show the
performer's name frozen at signing (`performedByName`), the same name the
signed document shows. For a session without one they MUST show the
performer's email, and when neither is known, the existing localized
unknown-performer label.

#### Scenario: A session with a frozen name shows the name

- GIVEN a completed session whose `performedByName` is `Ana Garcia`
- WHEN it appears in the history list, the historical session view, an element's review record or the home page's recent activity
- THEN each MUST show `Ana Garcia` and MUST NOT show the performer's email in its place

#### Scenario: A session without a frozen name shows the email

- GIVEN a completed session whose `performedByName` is `null`
- WHEN it appears in any of those views
- THEN each MUST show the performer's email, or the unknown-performer label when the email is empty

### Requirement: Review Dates Are Short and Localized

The completion date on the history list and on the read-only session
view, and the recorded date on the element history page, MUST be shown as
a date with a short month name and a 24-hour time (HH:mm), in the viewer's
UI language and always in the Europe/Madrid time zone, whatever the
viewer's device time zone. The raw ISO string the API returns MUST NOT be
shown.

In the two tables (the history list and the element history page) a date
MUST stay on one line. When the table is wider than the screen, the table
area scrolls and the page itself MUST NOT scroll sideways because of it.

This sets the format of those dates only. The rendering of entries,
answers, observations and photos, the order of rows, and the dates on the
review document (`review-document-ui`) and on the home page MUST be
unchanged.
(Previously: no date format was specified for these views, and they
showed the raw ISO string.)

#### Scenario: Dates follow the UI language

- GIVEN a session completed at `2026-09-28T21:36:36.272Z`
- WHEN its history list row or its read-only view renders in English, Spanish or Catalan
- THEN the date MUST read `Sep 28, 2026, 23:36`, `28 sept 2026, 23:36` or `28 de set. 2026, 23:36` respectively

#### Scenario: The time zone is fixed

- GIVEN an element entry recorded at `2026-01-15T23:05:00Z` and a viewer whose device is in another time zone
- WHEN the element history page renders
- THEN the date MUST be 16 January 2026 at 00:05, in the viewer's UI language

#### Scenario: A date does not wrap on a narrow screen

- GIVEN the history list or the element history page on a phone-width screen
- WHEN the table is wider than the screen
- THEN each date MUST stay on one line and the table area MUST scroll sideways instead of the page

### Requirement: An Unreachable Session Gets One Uniform Message

The UI MUST show a single, identical message whether a requested session
does not exist, belongs to another performer, belongs to another
community, is still a draft, or has become unreachable because the
caller's assignment was deactivated. The message MUST NOT state or imply
that the session exists, and the client MUST select it from
`ApiError.status`/`.code`, never by comparing a server-supplied English
message string.

#### Scenario: Every unreachable cause shows the same message

- GIVEN the user opens, in turn, a nonexistent session id, another performer's session, another community's session, and a draft
- WHEN each rejection is shown
- THEN the displayed message MUST be identical in all four cases

#### Scenario: No message hints that the session exists

- GIVEN any rejected session id
- WHEN the message is read
- THEN it MUST NOT state or imply that the session exists for another performer, another community, or in another status

#### Scenario: Error handling does not branch on English message text

- GIVEN any client path mapping an API error to a UI message in this flow
- WHEN it selects the message
- THEN it MUST branch only on `ApiError.status` and `.code`

### Requirement: Internationalization Coverage

The review-history UI MUST contain zero hardcoded UI strings. All
user-facing text — including column headings, the empty state, answer and
element-type labels, timestamps' surrounding copy and rejection messages
— MUST come from translation keys with real (non-placeholder) values in
`en`, `es` and `ca`, enforced by the existing locale parity test. No
`elementType`, status, element-state or answer enum value MUST be
rendered raw.

This coverage MUST extend to **every** view of the surface, including the
element history page and both of its entry links: the page's header
labels, its row labels, its loading, empty and unreachable messages, and
the link labels on the element list and the session detail view MUST all
come from translated keys, and the element's type and active/
decommissioned state MUST be rendered through localized labels rather
than raw values.
(Previously: enumerated the list and the read-only session view's text
only, and named `elementType`, status and answer as the enums never to be
rendered raw. This change adds a third view and a new rendered enum-like
value — the element's active/decommissioned state — so the requirement's
reach and its raw-value prohibition are both extended.)

#### Scenario: All visible text is translated in every configured locale

- GIVEN any view of the review-history surface is rendered, including the element history page
- WHEN the active locale is `en`, `es` or `ca`
- THEN every visible string MUST come from a translation key with a real value for that locale, not a placeholder or English fallback

#### Scenario: Enum values are never rendered raw

- GIVEN an element type, a session status, an element's active/decommissioned state or an answer value is displayed as visible text
- WHEN it is rendered
- THEN it MUST show a localized label, not the raw enum string, boolean or timestamp

#### Scenario: The element history page's own keys have real values in all three locales

- GIVEN the translation keys introduced by the element history page and its two entry links
- WHEN `en`, `es` and `ca` are compared by the locale parity test
- THEN every key MUST be present with a real, non-placeholder value in all three

### Requirement: No Filtering, Analytics or Adjacent Controls Ship

The history surface MUST stay a single unfiltered list, a read-only
session detail view, **and one unfiltered per-element record** — for
every role that reaches it. It MUST NOT add pagination, infinite scroll,
a date-range filter, a sort control or a search box **on any of the
three**; and MUST NOT add signing, export, print, download or send
controls, scheduling, due-date or overdue indicators, compliance
dashboards, per-community or per-technician statistics, attachments other
than the element photos of a completed review, or notifications. The one
exception is the single **View document** link
on the read-only session view (_Read-Only Historical Session View_),
which is navigation, not an export control. The element photos shown on
that view (same requirement) are read-only content of the record, not a
control. The
installation-wide list is explicitly included — reachable by **two**
roles, a `SYSTEM_ADMIN` unconditionally and a granted `MANAGER` — and it
is by far the largest list in the app; so is a long-lived element's own
record, whose length is accepted on exactly the same terms. Their size is
an accepted, recorded consequence, and filtering, sorting, pagination and
search across all entities is a separate app-wide initiative that MUST
NOT be started, stubbed or parameterized for here. The history pages
MUST NOT pass the API's `limit` (EN-240, `review-history`); it exists for
the home page's recent activity (`app-navigation`), not for this
surface.

Exactly **one** per-element history view MUST exist: the page defined by
_An Element's Own Review History Page_, reachable only through the two
entry links defined by _Two Entry Links Reach the Element History Page_.
No second per-element view, no element-history widget embedded in another
page, no cross-element rollup ("every element in this community, last
review each") and no per-element chart, trend, interval or overdue
computation MUST ship.

The separate **Review schedule** page (`review-schedule-ui`) is not a
history surface and is not bound by this requirement's list of forbidden
indicators. It shows, per `(community, elementType)` pair, one computed
status and the date of the pair's most recent covering session. That
per-pair date is **not** the forbidden "last review each" rollup: it is not
per element, it is not an element's record, and no per-element figure is
shown on it.

The global navigation's **Review schedule** item (`app-navigation`) is
rendered on every authenticated page for four roles, history views
included. It is a navigation entry to that separate capability: it is
**explicitly permitted**, it is not a control of the history surface, and it
is outside every control enumeration in this requirement and its scenarios,
which govern the history views' own controls. It MUST NOT be read as a
history, due-date or overdue indicator of the history surface.
(Previously: the surface was "a single unfiltered list plus a read-only
detail view" and MUST NOT add a per-element history view at all, with the
_"No per-element history view exists"_ scenario requiring that a search
of the web routes and pages find none. Exactly one such view now ships;
the guard is **narrowed, not deleted**: it becomes a bound on that one
view: one page, two links, no controls, no second variant and no
aggregation. This change adds the paragraph on the Review schedule page,
and the scenario _No element-history widget, rollup or chart ships_ is
clarified to match, and the global navigation's Review schedule item is
named as permitted, with the scenario _No adjacent capability surfaces_
restated to exclude the navigation's items.)

#### Scenario: No list-control ships

- GIVEN the history list view's controls
- WHEN they are enumerated
- THEN none MUST offer pagination, infinite scroll, a date-range filter, sorting or search

#### Scenario: No list-control ships for the company manager either

- GIVEN the history list view rendered for a `MAINTENANCE_COMPANY_MANAGER` with a large company-wide result
- WHEN its controls are enumerated
- THEN none MUST offer pagination, infinite scroll, a date-range filter, sorting, search, or a per-community or per-technician grouping control

#### Scenario: No list-control ships for the admin either

- GIVEN the history list view rendered for a `SYSTEM_ADMIN` with an installation-wide result spanning several companies and communities
- WHEN its controls are enumerated
- THEN none MUST offer pagination, infinite scroll, a date-range filter, sorting, search, or a per-company, per-community or per-technician grouping control

#### Scenario: No list-control ships for the manager either

- GIVEN the history list view rendered for a `MANAGER` holding `VIEW_ALL_REVIEWS` with an installation-wide result spanning several companies and communities
- WHEN its controls are enumerated
- THEN none MUST offer pagination, infinite scroll, a date-range filter, sorting, search, or a per-company, per-community or per-technician grouping control — mirroring the admin's own guarantee, since a granted manager's result is the identical read

#### Scenario: No list-control ships on the element's own record either

- GIVEN the element history page rendered for an element with a long record, for each of the five roles in turn
- WHEN its controls are enumerated
- THEN none MUST offer pagination, infinite scroll, a date-range filter, sorting, search, or a per-session, per-performer or per-company grouping control

#### Scenario: Exactly one per-element history view exists, reachable from exactly two links

- GIVEN the web routes and pages after this change
- WHEN they are searched for a view of one inspectable element's past reviews
- THEN exactly one MUST be found, at `/communities/:communityId/inspectable-elements/:elementId/history`, and its only navigation entry points MUST be the element-list row link and the session-detail entry link

#### Scenario: No element-history widget, rollup or chart ships

- GIVEN every other page of the web app after this change, other than the Review schedule page
- WHEN each is inspected
- THEN none MUST embed an element's review record, none MUST render a cross-element "last review each" rollup, and none MUST compute a per-element chart, trend, interval or overdue indicator
  (Previously: "every other page of the web app", with no exception.)

#### Scenario: The schedule page's per-pair date is not a per-element rollup

- GIVEN the Review schedule page rendered with rows of several statuses
- WHEN its rendered data is enumerated
- THEN each row MUST show one date for its `(community, elementType)` pair at most, and no element, element `code` or per-element last-review figure MUST appear

#### Scenario: No adjacent capability surfaces

- GIVEN every view of the review-history surface, the element history page included
- WHEN its own controls are enumerated, the global navigation's items excluded
- THEN none MUST offer signing, export, print, download, send, due dates, overdue lists, statistics, dashboards, photo or attachment controls, or notifications — the session detail view's single **View document** link being the only document-related control, the element photos on that view being read-only content, and the list and element history page offering none
  (Previously, before EN-164: "photos, attachments", with no photo shown on any view.)
  (Previously: "WHEN its controls are enumerated", with no exclusion, which would have counted the global navigation's Review schedule item as an overdue-list control. The navigation's items are checked by `app-navigation`.)
