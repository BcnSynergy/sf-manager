import type { ManagerCapability, Role } from '@sf-manager/validation';
import { apiFetch } from './client';

// Response shape shared by list/create/update (never the password hash) —
// mirrors apps/api's UserResponseDto. `maintenanceCompanyId` is the only
// company-related field (design.md Decision 7 — the NAME is resolved
// client-side from GET /maintenance-companies, never returned by this API).
// `managerCapabilities` (review-history-manager-capability design.md OQ1 /
// Decision 7) is always an array, `[]` for every non-manager and every
// ungranted manager — there is no `GET /users/:id`, so UserEditPage prefills
// its toggle from this field on the row returned by listUsers().
export type User = {
  id: string;
  email: string;
  fullName: string;
  role: Role;
  maintenanceCompanyId: string | null;
  managerCapabilities: ManagerCapability[];
};

export type CreateUserPayload = {
  email: string;
  fullName: string;
  password: string;
  role: Role;
  maintenanceCompanyId?: string;
};

export type UpdateUserPayload = {
  email?: string;
  fullName?: string;
  role?: Role;
  maintenanceCompanyId?: string;
  managerCapabilities?: ManagerCapability[];
};

export function listUsers(): Promise<User[]> {
  return apiFetch<User[]>('/users');
}

export function createUser(payload: CreateUserPayload): Promise<User> {
  return apiFetch<User>('/users', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function updateUser(id: string, payload: UpdateUserPayload): Promise<User> {
  return apiFetch<User>(`/users/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

// Mirrors apps/api's DeactivatedUserResponseDto (TD-63).
export type DeactivatedUser = {
  id: string;
  email: string;
  fullName: string;
  role: Role;
  deactivatedAt: string;
};

export function listDeactivatedUsers(): Promise<DeactivatedUser[]> {
  return apiFetch<DeactivatedUser[]>('/users/deactivated');
}

// 204 No Content on success. Cannot be undone.
export function eraseUserData(id: string): Promise<undefined> {
  return apiFetch<undefined>(`/users/${id}/personal-data`, { method: 'DELETE' });
}

// 204 No Content on success (design.md Data Flow — deactivate).
export function deactivateUser(id: string): Promise<undefined> {
  return apiFetch<undefined>(`/users/${id}`, { method: 'DELETE' });
}
