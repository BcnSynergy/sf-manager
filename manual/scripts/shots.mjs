// The screenshots the capture script takes (spec `user-manual`, S6 in
// odd/tasks/user-manual.md). Each one names its viewport, the demo account
// that signs in (none: signed out), the page and what to wait for. `clip`
// keeps only the area of that element, with a margin around it.
// Both viewports are taken at twice the resolution.

export const VIEWPORTS = {
  desktop: { width: 1440, height: 900 },
  mobile: { width: 390, height: 844 },
};

// The local copy's own fictitious administrator (capture.mjs signs in
// with its random password). The demo's administrator is never used.
export const ADMIN = Symbol('administrator');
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

// Steps from a list page to one of the demo's records.
const COMMUNITY = 'Comunidad de Propietarios Mar Azul';
const openCommunity = (page) =>
  page
    .locator('tr', { hasText: COMMUNITY })
    .locator('a[data-testid^="communities-list-view-"]')
    .click();
async function openElements(page) {
  await openCommunity(page);
  await page.click('[data-testid="community-detail-elements-link"]');
  await page.waitForSelector('[data-testid^="community-elements-list-row-"]');
}
async function openFirstElementEdit(page) {
  await openElements(page);
  await page.locator('[data-testid^="community-elements-list-edit-"]').first().click();
}
const DRAFT = 'Extintores — Revisión trimestral (borrador)';

// Pages 4-8 (T6): setup by the administrator.
export const SETUP = [
  {
    name: 'organization-profile',
    viewport: 'desktop',
    account: ADMIN,
    path: '/organization-profile',
    ready: '[data-testid="organization-profile-logo-preview"]',
  },
  {
    name: 'organization-logo',
    viewport: 'desktop',
    account: ADMIN,
    path: '/organization-profile/logo',
    ready: '[data-testid="organization-logo-preview"]',
  },
  {
    name: 'users-list',
    viewport: 'desktop',
    account: ADMIN,
    path: '/users',
    ready: '[data-testid^="users-list-row-"]',
  },
  // With a maintenance role chosen, so the company field shows.
  {
    name: 'user-create',
    viewport: 'desktop',
    account: ADMIN,
    path: '/users/new',
    prepare: (page) =>
      page.selectOption('[data-testid="user-create-role"]', 'MAINTENANCE_TECHNICIAN'),
    ready: '[data-testid="user-create-company"]',
  },
  {
    name: 'user-edit',
    viewport: 'desktop',
    account: ADMIN,
    path: '/users',
    prepare: (page) =>
      page
        .locator('tr', { hasText: TECHNICIAN })
        .locator('a[data-testid^="users-list-edit-"]')
        .click(),
    ready: '[data-testid="user-edit-company"]',
  },
  {
    name: 'companies-list',
    viewport: 'desktop',
    account: ADMIN,
    path: '/maintenance-companies',
    ready: '[data-testid^="maintenance-companies-list-row-"]',
  },
  {
    name: 'communities-list',
    viewport: 'desktop',
    account: ADMIN,
    path: '/communities',
    ready: '[data-testid^="communities-list-row-"]',
  },
  // The two assignment sections load on their own.
  {
    name: 'community-detail',
    viewport: 'desktop',
    account: ADMIN,
    path: '/communities',
    prepare: async (page) => {
      await openCommunity(page);
      await page.waitForSelector('[data-testid^="representatives-row-"]');
    },
    ready: '[data-testid^="technicians-row-"]',
  },
  {
    name: 'elements-list',
    viewport: 'desktop',
    account: ADMIN,
    path: '/communities',
    prepare: openElements,
    ready: '[data-testid^="community-elements-list-print-"]',
  },
  {
    name: 'element-create',
    viewport: 'desktop',
    account: ADMIN,
    path: '/communities',
    prepare: async (page) => {
      await openElements(page);
      await page.click('[data-testid="community-elements-list-create-link"]');
    },
    ready: '[data-testid="inspectable-element-create-submit"]',
  },
  {
    name: 'element-edit',
    viewport: 'desktop',
    account: ADMIN,
    path: '/communities',
    prepare: openFirstElementEdit,
    ready: '[data-testid="inspectable-element-edit-decommission"]',
  },
  {
    name: 'element-label',
    viewport: 'desktop',
    account: ADMIN,
    path: '/communities',
    prepare: async (page) => {
      await openElements(page);
      await page.locator('[data-testid^="community-elements-list-print-"]').first().click();
    },
    ready: '[data-testid="element-qr-code"]',
  },
  {
    name: 'questions-list',
    viewport: 'desktop',
    account: ADMIN,
    path: '/checklist-questions',
    ready: '[data-testid^="checklist-question-list-row-"]',
  },
  {
    name: 'question-create',
    viewport: 'desktop',
    account: ADMIN,
    path: '/checklist-questions/new',
    ready: '[data-testid="checklist-question-create-submit"]',
  },
  // Before the draft below exists: the demo's two active templates.
  {
    name: 'templates-list',
    viewport: 'desktop',
    account: ADMIN,
    path: '/review-templates',
    ready: '[data-testid^="review-template-list-row-"]',
  },
  {
    name: 'template-create',
    viewport: 'desktop',
    account: ADMIN,
    path: '/review-templates/new',
    ready: '[data-testid="review-template-create-submit"]',
  },
  // A new quarterly draft with three questions, saved but not activated
  // (activating it would retire the demo's quarterly template).
  {
    name: 'template-draft',
    viewport: 'desktop',
    account: ADMIN,
    path: '/review-templates/new',
    prepare: async (page) => {
      await page.selectOption('[data-testid="review-template-create-frequency"]', 'QUARTERLY');
      await page.fill('[data-testid="review-template-create-name"]', DRAFT);
      await page.click('[data-testid="review-template-create-submit"]');
      await page.locator('tr', { hasText: DRAFT }).locator('a').first().click();
      for (let added = 0; added < 3; added++) {
        await page.locator('[data-testid^="review-template-detail-picker-add-"]').first().click();
      }
      await page.click('[data-testid="review-template-detail-save"]');
      await page.waitForSelector('[data-testid="review-template-detail-activate"]:enabled');
    },
    ready: '[data-testid="review-template-detail-picker"]',
  },
  {
    name: 'template-active',
    viewport: 'desktop',
    account: ADMIN,
    path: '/review-templates',
    prepare: (page) =>
      page.locator('tr', { hasText: 'Extintores — Revisión anual' }).locator('a').first().click(),
    ready: '[data-testid="review-template-detail-questions"]',
  },
];

// The sets whose screenshots the manual keeps and shows.
export const MANUAL_SETS = { introduction: INTRODUCTION, setup: SETUP };
export const MANUAL_SHOTS = Object.values(MANUAL_SETS).flat();

export const SETS = { pilot: PILOT, ...MANUAL_SETS };
