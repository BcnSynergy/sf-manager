# Privacy Notice

## Purpose

Tells the people who use an installation who the data controller is, which
personal data the app processes, why, for how long, who receives it and how
to exercise their rights (GDPR Articles 13 and 14). The organization that
uses the app is the controller, so its details and legal decisions are
settings of each installation. The common text ships with the web app.

## Requirements

### Requirement: Privacy Notice Settings

The notice MUST be off unless the installation configures it with the
`PRIVACY_*` environment variables. When all of them are unset, empty or
whitespace-only, the notice is off. When any is set, every required one MUST
be set and valid; otherwise the API MUST fail at startup with an error that
names each missing variable, or the invalid one.

Required: the date of the notice (`YYYY-MM-DD`), the controller's name, tax
ID, address and contact email, the legal bases for accounts (`contract` or
`legitimate-interest`) and for reviews (`legal-obligation` or
`legitimate-interest`), the retention periods for accounts (months after
deactivation), completed reviews (years, at least 5, the RIPCI minimum),
backups (days) and logs (days), the hosting and email providers, and the
transfers outside the EU (`none`, `adequacy` or `standard-clauses`).
Optional: the data protection officer's email and the backup provider.

#### Scenario: Nothing configured

- GIVEN an installation without any `PRIVACY_*` value
- WHEN the API starts
- THEN it MUST start, with the notice off

#### Scenario: Only empty values

- GIVEN an installation whose `PRIVACY_*` values are all empty or whitespace-only
- WHEN the API starts
- THEN it MUST start, with the notice off

#### Scenario: Incomplete settings

- GIVEN an installation that sets only `PRIVACY_CONTROLLER_NAME`
- WHEN the API starts
- THEN it MUST fail at startup, naming every required variable that is missing

#### Scenario: Review retention below the legal minimum

- GIVEN complete settings with `PRIVACY_REVIEW_RETENTION_YEARS=4`
- WHEN the API starts
- THEN it MUST fail at startup, naming `PRIVACY_REVIEW_RETENTION_YEARS`

### Requirement: Privacy Notice Endpoint

`GET /privacy-notice` MUST answer without a session. When the notice is off
it MUST answer only `{"enabled":false}`. When it is on it MUST answer
`enabled: true` with the configured details and the session lifetimes the
API actually applies.

#### Scenario: Read before signing in

- GIVEN an installation with complete settings
- WHEN a client without a session requests `/privacy-notice`
- THEN it MUST answer `200` with the configured details

#### Scenario: Off

- GIVEN an installation without settings
- WHEN a client requests `/privacy-notice`
- THEN it MUST answer `{"enabled":false}` and nothing else

### Requirement: Privacy Notice Page (Web)

The web app MUST serve `/privacy` without a session, outside the
authenticated layout, with the login page's branding and language selector.
When the notice is on, the page MUST show, in the selected language (EN, ES
or CA): the controller, the data and its source, the purposes with their
legal bases, the retention periods, the recipients and transfers, the
rights and the right to complain to the AEPD, the cookies and browser
storage, that there are no automated decisions, and the date of the notice.
It MUST say that deactivating an account does not erase its data
automatically.

When the notice is off the page MUST say that none is published, and when
it cannot be read the page MUST say so instead.

#### Scenario: A visitor reads the notice

- GIVEN the notice is on and a visitor without a session
- WHEN they open `/privacy`
- THEN the page MUST show every section with the installation's details

#### Scenario: Language switch

- GIVEN a visitor reading the notice
- WHEN they select another language
- THEN the text, the periods and the date MUST show in that language

#### Scenario: Notice off

- GIVEN the notice is off
- WHEN a visitor opens `/privacy`
- THEN the page MUST say that this installation has not published a privacy notice

#### Scenario: The API cannot be reached

- GIVEN `/privacy-notice` fails
- WHEN a visitor opens `/privacy`
- THEN the page MUST show an error, not that no notice exists

### Requirement: Privacy Notice Links (Web)

When the notice is on, the login page and the footer of every signed-in page
MUST link to `/privacy`. When it is off, or cannot be read, no link MUST
show. The footer link does not print, like the rest of the footer.

#### Scenario: Links on

- GIVEN the notice is on
- WHEN a visitor opens the login page, or a signed-in user opens any page
- THEN a "Privacy notice" link to `/privacy` MUST show

#### Scenario: Links off

- GIVEN the notice is off or cannot be read
- WHEN a visitor opens the login page, or a signed-in user opens any page
- THEN no privacy notice link MUST show
