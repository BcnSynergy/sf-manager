import { API_BASE_URL, apiFetch } from './client';

// Mirrors apps/api's OwnSignatureStatusDto (reviewer-signature). The storage
// key is never exposed; the image itself is read from ownSignatureImageUrl().
export type OwnSignatureStatus =
  { hasSignature: true; updatedAt: string } | { hasSignature: false; updatedAt: null };

export function getOwnSignature(): Promise<OwnSignatureStatus> {
  return apiFetch<OwnSignatureStatus>('/me/signature');
}

// Multipart upload, field `file`. Resolves to the new status.
export function uploadOwnSignature(file: File): Promise<OwnSignatureStatus> {
  const body = new FormData();
  body.append('file', file);
  return apiFetch<OwnSignatureStatus>('/me/signature', { method: 'PUT', body });
}

// An <img> source, not a fetch: the browser sends the session cookie itself.
// `version` changes the URL after an upload so the image is requested again.
export function ownSignatureImageUrl(version: number): string {
  return `${API_BASE_URL}/me/signature/image?v=${version}`;
}
