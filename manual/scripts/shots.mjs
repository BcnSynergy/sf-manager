// The screenshots the capture script takes (spec `user-manual`, S6 in
// odd/tasks/user-manual.md). Each one names its viewport, the demo account
// that signs in (none: signed out), the page and what to wait for. `clip`
// keeps only the area of that element, with a margin around it.
// Both viewports are taken at twice the resolution.

export const VIEWPORTS = {
  desktop: { width: 1440, height: 900 },
  mobile: { width: 390, height: 844 },
};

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

// Pages 1-3 (T5): what SF-Manager is, roles, and access.
export const INTRODUCTION = [
  {
    name: 'home',
    viewport: 'desktop',
    account: TECHNICIAN,
    path: '/',
    ready: '[data-testid="home-sections"]',
  },
  { name: 'login', viewport: 'desktop', path: '/login', ready: '#login-email-input' },
  {
    name: 'password-reset-request',
    viewport: 'desktop',
    path: '/forgot-password',
    ready: '#forgot-email-input',
  },
  // The form reads the link's token only when it is sent, so any token shows
  // the same page that an e-mailed link opens. The address is not captured.
  {
    name: 'new-password',
    viewport: 'desktop',
    path: '/reset-password#token=manual-screenshot',
    ready: '#reset-password-input',
  },
  // The selector is a native list, which Chrome does not draw open in a
  // screenshot: the menu's foot shows it closed (the user's choice).
  {
    name: 'language-selector',
    viewport: 'desktop',
    account: TECHNICIAN,
    path: '/',
    ready: '.sf-side-foot select',
    clip: '.sf-side-foot',
  },
];

// The sets whose screenshots the manual keeps and shows.
export const MANUAL_SETS = { introduction: INTRODUCTION };
export const MANUAL_SHOTS = Object.values(MANUAL_SETS).flat();

export const SETS = { pilot: PILOT, ...MANUAL_SETS };
