import { apiFetch } from './client';

// Mirrors apps/api's MaintenanceCompanyResponseDto — deletedAt is never
// returned (design.md "Data Flow — POST /maintenance-companies").
export type MaintenanceCompany = {
  id: string;
  name: string;
  taxId: string;
  contactInfo: string;
};

export type CreateMaintenanceCompanyPayload = {
  name: string;
  taxId: string;
  contactInfo: string;
};

export type UpdateMaintenanceCompanyPayload = {
  name?: string;
  taxId?: string;
  contactInfo?: string;
};

export function listMaintenanceCompanies(): Promise<MaintenanceCompany[]> {
  return apiFetch<MaintenanceCompany[]>('/maintenance-companies');
}

export function createMaintenanceCompany(
  payload: CreateMaintenanceCompanyPayload,
): Promise<MaintenanceCompany> {
  return apiFetch<MaintenanceCompany>('/maintenance-companies', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function updateMaintenanceCompany(
  id: string,
  payload: UpdateMaintenanceCompanyPayload,
): Promise<MaintenanceCompany> {
  return apiFetch<MaintenanceCompany>(`/maintenance-companies/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

// 204 No Content on success (mirrors api/community.ts's softDeleteCommunity).
export function softDeleteMaintenanceCompany(id: string): Promise<undefined> {
  return apiFetch<undefined>(`/maintenance-companies/${id}`, { method: 'DELETE' });
}
