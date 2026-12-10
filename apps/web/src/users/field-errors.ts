// EN-193: the schema's issue messages are hard-coded English, so each
// failing field maps to its own i18n key by the issue's path, never by
// showing the issue's message. Shared by the create and edit user forms
// (EN-291), so both mark the same field with the same message.
export type UserFieldName = 'email' | 'fullName' | 'password' | 'maintenanceCompanyId';

export const USER_FIELD_ERROR_KEYS: Record<UserFieldName, string> = {
  email: 'users.create.emailError',
  fullName: 'users.create.fullNameError',
  password: 'users.create.passwordRules',
  maintenanceCompanyId: 'users.create.companyError',
};

export function failingUserFields(
  issues: readonly { path: readonly PropertyKey[] }[],
): Set<UserFieldName> {
  const fields = new Set<UserFieldName>();
  for (const issue of issues) {
    const field = issue.path[0];
    if (typeof field === 'string' && Object.hasOwn(USER_FIELD_ERROR_KEYS, field)) {
      fields.add(field as UserFieldName);
    }
  }
  return fields;
}
