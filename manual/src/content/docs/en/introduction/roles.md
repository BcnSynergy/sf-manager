---
title: Roles and permissions
description: The five roles of SF-Manager, what each one can do and see, and which sections appear in its menu.
sidebar:
  label: Roles and permissions
---

Each user has **one role**, which decides the sections they see in the menu
and the data they can look up. The system administrator creates the users,
gives them their role and assigns them to communities.

## The five roles

| Role                            | What they do                                                         | What they see                                                                                        |
| ------------------------------- | -------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| **System administrator**        | Sets up and maintains the app. Does not do reviews.                  | The schedule and every completed review.                                                             |
| **Manager**                     | Looks things up.                                                     | The schedule and every completed review, only if the administrator grants that permission.           |
| **Maintenance company manager** | Looks things up.                                                     | The completed reviews of their company, by any technician and in any community.                      |
| **Maintenance technician**      | Does and signs reviews, annual ones included.                        | The schedule and sessions of their assigned communities, and the reviews they have done.             |
| **Community representative**    | Does and signs the reviews of their communities, except annual ones. | The schedule and sessions of their communities, and those communities' completed reviews, by anyone. |

## Each role's menu

| Role                            | Sections                                                                                                                                                                                     |
| ------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **System administrator**        | Home; **Operations**: Review schedule, Review history; **Setup**: Communities, Maintenance companies, Review templates, Checklist questions; **Administration**: Users, Organization profile |
| **Manager**                     | Home; **Operations**: Review schedule, Review history                                                                                                                                        |
| **Maintenance company manager** | Home; **Operations**: Review history                                                                                                                                                         |
| **Maintenance technician**      | Home; **Operations**: Review schedule, Review sessions, Review history; **Setup**: My signature                                                                                              |
| **Community representative**    | The same as the maintenance technician                                                                                                                                                       |

## Important rules

- The manager's permission is called **Can view every completed review and
  the review schedule of the installation**. Only the administrator can grant
  it, by editing the user; a new manager starts without it. A user who stops
  being a manager loses it, and does not get it back on becoming one again.
- Maintenance technicians and maintenance company managers belong to a
  maintenance company.
- A community has one active representative, and can have several
  technicians. A technician can be assigned to several communities.
- When an assignment is removed, the user stops seeing that community on
  their next action.
- Only a maintenance technician can do an annual review: the other roles are
  not offered the annual templates.
- If you try to open a session or an extinguisher that is not yours, the app
  answers as if it did not exist.
- The last active administrator cannot be deactivated or given another role.

## Common errors

- **A manager sees an empty schedule and history.** They lack the permission;
  the administrator can grant it when editing the user.
- **A representative cannot find the annual template.** That is intended:
  annual reviews belong to technicians.
- **"Not authorized" appears.** That page is not for your role; the menu only
  shows the sections that are yours.
