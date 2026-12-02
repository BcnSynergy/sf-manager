// The screenshots the capture script takes (spec `user-manual`, S6 in
// odd/tasks/user-manual.md). Each one names its viewport, the demo account
// that signs in (none: signed out), the page and what to wait for.
// `desktop` is 1440x900 and `mobile` 390x844, both at twice the resolution.

const MANAGER = 'gestor@demo.sf-manager.example';
const TECHNICIAN = 'tecnico1a@demo.sf-manager.example';

// The pilot set (T4): a few screens to settle the image format first.
export const PILOT = [
  { name: 'login', viewport: 'desktop', path: '/login', ready: '#login-email-input' },
  {
    name: 'review-schedule',
    viewport: 'desktop',
    account: MANAGER,
    path: '/review-schedule',
    ready: 'main h1',
  },
  {
    name: 'review-history',
    viewport: 'desktop',
    account: MANAGER,
    path: '/review-history',
    ready: 'main h1',
  },
  {
    name: 'sessions-list',
    viewport: 'mobile',
    account: TECHNICIAN,
    path: '/review-sessions',
    ready: 'main h1',
  },
];

export const SETS = { pilot: PILOT };
