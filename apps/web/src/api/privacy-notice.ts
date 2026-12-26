import { apiFetch } from './client';

export type PrivacyNoticeDetails = {
  enabled: true;
  updatedOn: string; // YYYY-MM-DD
  controller: {
    name: string;
    taxId: string;
    address: string;
    email: string;
    dpoEmail: string | null;
  };
  accountBasis: 'contract' | 'legitimate-interest';
  reviewBasis: 'legal-obligation' | 'legitimate-interest';
  retention: {
    accountMonths: number;
    reviewYears: number;
    backupDays: number;
    logDays: number;
  };
  providers: { hosting: string; email: string; backup: string | null };
  transfers: 'none' | 'adequacy' | 'standard-clauses';
  session: { idleMinutes: number; maxMinutes: number };
};

export type PrivacyNotice = { enabled: false } | PrivacyNoticeDetails;

// TD-62 (spec `privacy-notice`): public, so it never answers 401 and the
// session refresh in apiFetch never runs for it.
export function fetchPrivacyNotice(): Promise<PrivacyNotice> {
  return apiFetch<PrivacyNotice>('/privacy-notice');
}
