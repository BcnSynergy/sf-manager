import type { ReviewSessionLabelSnapshot } from '../../ports/review-session.repository.port';

// label-snapshot: a snapshot for specs that call `complete()` without caring
// about the frozen labels (blank letterhead, no company, no entry labels).
export const emptyLabelSnapshot: ReviewSessionLabelSnapshot = {
  letterhead: {
    name: '',
    legalName: '',
    taxId: '',
    address: '',
    phone: '',
    email: '',
    logoKey: null,
  },
  communityName: '',
  maintenanceCompanyName: null,
  performerEmail: '',
  entryLabels: [],
};
