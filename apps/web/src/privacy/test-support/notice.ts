import type { PrivacyNoticeDetails } from '../../api/privacy-notice';

export const NOTICE: PrivacyNoticeDetails = {
  enabled: true,
  updatedOn: '2026-12-25',
  controller: {
    name: 'Example Org SL',
    taxId: 'B00000000',
    address: 'Example street 1, Barcelona',
    email: 'privacy@example.com',
    dpoEmail: null,
  },
  accountBasis: 'contract',
  reviewBasis: 'legal-obligation',
  retention: { accountMonths: 12, reviewYears: 6, backupDays: 14, logDays: 30 },
  providers: { hosting: 'Example Hosting', email: 'Example Mail', backup: null },
  transfers: 'none',
  session: { idleMinutes: 480, maxMinutes: 10080 },
};
