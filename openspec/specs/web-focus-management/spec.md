# Web Focus Management Specification

## Purpose

Keeps keyboard focus in a useful place when an action disables, replaces or removes the control that started it, so that keyboard and screen reader users do not have to start again from the top of the page.

## Requirements

### Requirement: Keyboard Focus Is Not Lost When an Action Ends

When a covered action ends, whether it succeeded or failed, and the control that started it had keyboard focus, focus MUST NOT be left on the document body:

1. If the user has moved to another control that is still usable, focus MUST stay there.
2. Otherwise, if the control that started the action is still usable, focus MUST be on it.
3. Otherwise, if another control has taken its place for the same item (Reactivate in place of Deactivate), focus MUST be on that one. The next item's control does not count.
4. Otherwise, focus MUST be on the heading named below, which MUST NOT be a tab stop.

Moving focus MUST NOT scroll the page. When two covered actions overlap, focus MAY be on the control or heading of either one.

Cancelling a confirmation dialog, on any page, or the dialog that scans an element's code MUST put focus back where it was before the dialog opened, if that control is still usable.

The actions covered are:

| #   | Page                                                                                                                                                                      | Actions                                                  | Heading                        |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- | ------------------------------ |
| 1   | CommunitiesList                                                                                                                                                           | delete                                                   | the page heading               |
| 2   | ChecklistQuestionsList                                                                                                                                                    | delete                                                   | the page heading               |
| 3   | UsersList                                                                                                                                                                 | deactivate                                               | the page heading               |
| 4   | ChecklistQuestionEdit, MaintenanceCompanyEdit                                                                                                                             | a failed delete, a failed save                           | the page heading               |
| 5   | InspectableElementEdit                                                                                                                                                    | a failed delete, a failed save, decommission, reactivate | the page heading               |
| 6   | CommunityDetail                                                                                                                                                           | assign, deactivate and reactivate, in each section       | the section's heading          |
| 7   | ReviewSessionDetail                                                                                                                                                       | sign and close, a failed discard                         | the page heading               |
| 8   | ReviewTemplateDetail                                                                                                                                                      | activate, a failed delete                                | the page heading               |
| 9   | ReviewTemplateDetail                                                                                                                                                      | move or remove a chosen question                         | the chosen questions' heading  |
| 10  | ReviewTemplateDetail                                                                                                                                                      | add a question, save the selection                       | the picker's heading           |
| 11  | ReviewSessionElement                                                                                                                                                      | upload or remove a photo                                 | the photos heading             |
| 12  | ChecklistQuestionCreate, CommunityCreate, CommunityEdit, InspectableElementCreate, MaintenanceCompanyCreate, ReviewSessionNew, ReviewTemplateCreate, UserCreate, UserEdit | a failed save                                            | none: the control stays usable |
| 13  | OrganizationProfile, ReviewSessionElement                                                                                                                                 | save                                                     | none: the control stays usable |
| 14  | ForgotPassword                                                                                                                                                            | request the link                                         | the page heading               |
| 15  | ResetPassword                                                                                                                                                             | a failed save, including a rejected link                 | the page heading               |
| 16  | MySignature                                                                                                                                                               | upload the signature                                     | the page heading               |
| 17  | OrganizationLogo                                                                                                                                                          | upload the logo                                          | the logo section's heading     |
| 18  | DeactivatedUsers                                                                                                                                                          | erase the personal data                                  | the page heading               |

A form can also be submitted with Enter from one of its fields. The control that started the action is then that field.

Removing the organization logo has its own rule (`organization-profile-admin-ui`). Submitting a form outside this table is not covered.

#### Scenario: A failed deletion gives focus back

- GIVEN a keyboard user confirms the deletion of a checklist question
- WHEN the request fails
- THEN the error message MUST be shown
- AND focus MUST be on that question's Delete button

#### Scenario: A cancelled confirmation gives focus back

- GIVEN a keyboard user has opened the confirmation to discard a review session draft
- WHEN they cancel it
- THEN the draft MUST stay, and focus MUST be on the Discard draft button

#### Scenario: A cancelled scan gives focus back

- GIVEN a keyboard user has opened the scan dialog with the Scan button
- WHEN they cancel it
- THEN focus MUST be on the Scan button

#### Scenario: One button replaces another

- GIVEN a keyboard user confirms the deactivation of a community's representative, whose assignment can be reactivated
- WHEN the deactivation succeeds
- THEN focus MUST be on the Reactivate button of the same row

#### Scenario: The control is gone

- GIVEN a keyboard user signs and closes a review session
- WHEN the session is shown as completed
- THEN focus MUST be on the page heading, and the page MUST NOT scroll

#### Scenario: A failed save gives focus back

- GIVEN a keyboard user presses the submit button of the form to create a community
- WHEN the request fails
- THEN the error message MUST be shown
- AND focus MUST be on the submit button

#### Scenario: A form saved with Enter gives focus back to the field

- GIVEN a keyboard user presses Enter in a field of the organization profile, whose fields are disabled while it saves
- WHEN the save ends
- THEN focus MUST be on that field

#### Scenario: The form is gone after it was sent

- GIVEN a keyboard user requests a password reset link
- WHEN the confirmation replaces the form
- THEN focus MUST be on the page heading

#### Scenario: The user has moved elsewhere meanwhile

- GIVEN a keyboard user has confirmed the deletion of a community, and the request is still running
- WHEN they move to another control that stays on the page, and the deletion then succeeds
- THEN focus MUST stay on that control
