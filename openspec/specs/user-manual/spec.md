# User Manual

## Purpose

A public website (`manual/`, built with Starlight) that explains SF-Manager
to the people who use it, in Spanish, Catalan and English. It is a static
site, separate from the app: it has its own dependencies and is not part of
the app's images. Installation, deployment and architecture stay in the
README, `docs/` and the ADRs, and the manual only links to them.

## Requirements

### Requirement: The Same Pages in Three Languages

The manual MUST have the same pages in Spanish (`/es/`), Catalan (`/ca/`)
and English (`/en/`), each with its own address, and MUST offer a language
selector. Each page's text, its declared language and the site's own
interface text MUST be in the page's language. The address without a
language MUST lead to the Spanish home page. Names of the app's screens and
buttons MUST match the app's text in that language.

#### Scenario: A page exists in every language

- GIVEN a page of the manual in one language
- WHEN the site is built and checked
- THEN the same page MUST exist in the other two languages, or the check MUST fail

#### Scenario: The address without a language

- GIVEN a visitor who opens the manual's address without a language
- WHEN the page loads
- THEN they MUST be taken to the Spanish home page

### Requirement: Search in Each Language

The manual MUST offer a search that returns only pages in the language of
the page the visitor is on.

#### Scenario: Searching from a Catalan page

- GIVEN a visitor on a Catalan page
- WHEN they search for a word that appears in the Catalan pages
- THEN the results MUST be Catalan pages only

### Requirement: The Manual Matches the Specifications

What the manual explains MUST match the behavior described in
`openspec/specs/`. A change that alters something the manual explains MUST
update the manual in the same PR, in the three languages, or add an entry to
`docs/technical-debt.md` that names the outdated pages.

#### Scenario: A change alters something the manual explains

- GIVEN a PR that changes a rule, a step or a name the manual explains
- WHEN the PR is reviewed
- THEN it MUST update the three language versions of that page or add a technical debt entry that names them

### Requirement: Only Fictitious Demo Data

The manual's text and images MUST show only fictitious data, such as the
public demo's dataset (`demo-seed-data`). They MUST NOT show real personal
data, the demo's private administrator account, or any password other than
the public demo accounts' shared one.

#### Scenario: The manual shows an account

- GIVEN a page or an image that shows an account
- WHEN it is reviewed
- THEN the account MUST be fictitious, MUST NOT be the demo's private administrator, and any password shown MUST be the public demo one

### Requirement: QR Codes of the Demo

The manual MUST have, in each language, a page with the QR code of every
extinguisher in the public demo's dataset (`demo-seed-data`), grouped by
community, so that scanning can be tried from a phone or a tablet. Each QR
MUST be built like the app's labels: the `qrcode` library, error correction
H, and only the element's code. For each community the page MUST name the
technicians and representatives assigned to it, and MUST say that a code
works only in a review session of its own community. The page's data MUST
match the demo dataset, and a check MUST fail when it does not.

#### Scenario: The demo dataset changes

- GIVEN a change to the demo's communities, extinguisher codes or assignments
- WHEN the API's tests run
- THEN they MUST fail until the manual's demo data matches the dataset

#### Scenario: A QR does not hold its code

- GIVEN a QR on the page whose modules differ from the `qrcode` library's for its code at level H
- WHEN the site is built and checked
- THEN the check MUST fail

### Requirement: Demo Tour

The manual MUST have, in each language, a demo tour page that lists the
accounts the demo's login page offers, one per role, with their shared
password, says what each role can try, and gives the steps of a review.
Its accounts MUST match the demo's login accounts.

#### Scenario: A login account changes

- GIVEN a change to the accounts the demo's login page offers
- WHEN the API's tests run
- THEN they MUST fail until the manual's demo data matches them

### Requirement: Screenshots of the App

The manual's screenshots MUST be taken from the app in the page's
language, in light mode, at a device scale factor of 2 (twice the
resolution of the screen or of the part of it shown), and MUST be kept in
the repository as lossless WebP, so that they can be reused elsewhere, such
as in slides. A page MUST show the same screenshots in each language, each
one taken in that language and with alternative text in that language, and
every kept screenshot MUST be shown on some page. Screenshots MAY be shown
compressed on the site.

#### Scenario: A screenshot from another language

- GIVEN a Catalan page that shows the Spanish version of a screenshot
- WHEN the site is built and checked
- THEN the check MUST fail

#### Scenario: A screenshot that is not lossless

- GIVEN a kept screenshot saved in another format or as lossy WebP
- WHEN the manual is checked
- THEN the check MUST fail

### Requirement: The App's Look, on Any Screen

The manual MUST use the app's fonts, marks and color values. It MUST follow
the visitor's light or dark mode unless they choose one on the site. A
printed page MUST be light in either mode, and MAY use Starlight's own
print colors instead of the app's. Every
page MUST be usable at phone width without the page scrolling sideways;
wide content, such as a table or an image, MAY scroll inside its own area.
Every image that conveys information MUST have alternative text in the
page's language; a decorative image MUST have an empty one. Scripts, styles,
fonts and images MUST load from the manual's own site, which MUST also
publish the license of each font family it uses.

#### Scenario: A color of the app changes

- GIVEN a change to one of the app's color values that the manual uses
- WHEN the manual is checked
- THEN the check MUST fail until the manual uses the new value

#### Scenario: A visitor in dark mode

- GIVEN a visitor whose device uses dark mode and who has chosen no mode on the site
- WHEN they open a page
- THEN the page MUST use the app's dark colors

#### Scenario: Printing in dark mode

- GIVEN a visitor whose page is in dark mode
- WHEN they print it
- THEN the printed page MUST have dark text on a light background, with no dark margins

#### Scenario: A page on a phone

- GIVEN a visitor with a phone-width screen
- WHEN they open a page
- THEN the page MUST NOT scroll sideways, and the menu and the search MUST be available

### Requirement: Links Work Under the Site's Path

The site MUST work under the path `/sf-manager/`. Every internal link, and
every image, script and style the pages refer to, MUST lead to a file of the
built site under that path.

#### Scenario: A link without the site's path

- GIVEN a page with an internal link that leaves out `/sf-manager/` or leads to a page that does not exist
- WHEN the site is built and checked
- THEN the check MUST fail

### Requirement: Third-Party License Notices

The built site MUST publish, at `THIRD-PARTY-NOTICES.txt` under its path,
the license notices of the third-party code it contains: each package whose
code the build copies into the site, with its version, and the code that
Pagefind writes into the site besides its own. The notices of the code inside
Pagefind's files are kept for one Pagefind version.

#### Scenario: A listed package is updated

- GIVEN an update of a package whose code the site contains
- WHEN the site is built and checked
- THEN the notices MUST name the package's new version and its license

#### Scenario: Pagefind is updated

- GIVEN an update of Pagefind
- WHEN the site is built and checked
- THEN the check MUST fail until the notices of the code inside Pagefind's files are kept for the new version
