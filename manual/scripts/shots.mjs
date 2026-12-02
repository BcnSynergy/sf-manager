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

// Pages 9-12 (T7): a review from start to end. The shots run in this order
// on one database: the first ones open a quarterly draft for Mar Azul as the
// technician, record one extinguisher and leave the others pending, and the
// later ones show that draft. `prepare` gets `{ locale, photo }`: the shot's
// language and a test JPEG.
const REASON = {
  es: 'El extintor está detrás de un armario y no se puede alcanzar.',
  ca: "L'extintor és darrere d'un armari i no s'hi pot arribar.",
  en: 'The extinguisher is behind a cabinet and cannot be reached.',
};
// The technician's Mar Azul draft: resumed if it exists, else started.
async function openDraft(page) {
  await page.goto(new URL('/review-sessions', page.url()).href);
  await page.waitForSelector('[data-testid="review-sessions-start-link"]');
  const resume = page
    .locator('[data-testid^="review-sessions-row-"]', { hasText: COMMUNITY })
    .locator('[data-testid^="review-sessions-resume-"]')
    .first();
  if (await resume.count()) {
    await resume.click();
  } else {
    await page.click('[data-testid="review-sessions-start-link"]');
    await chooseMarAzulQuarterly(page);
    await page.click('[data-testid="review-session-new-submit"]');
  }
  await page.waitForSelector('[data-testid="review-session-detail-coverage"]');
}
async function chooseMarAzulQuarterly(page) {
  const community = page.locator('[data-testid="review-session-new-community"]');
  await community.locator('option', { hasText: COMMUNITY }).waitFor({ state: 'attached' });
  await community.selectOption({ label: COMMUNITY });
  const template = page.locator('[data-testid="review-session-new-template"]');
  const quarterly = template.locator('option', { hasText: 'Revisión trimestral' });
  await template.selectOption({ label: (await quarterly.textContent()).trim() });
}
async function openElement(page, code) {
  await openDraft(page);
  await page.fill('[data-testid="review-session-detail-code-input"]', code);
  await page.click('[data-testid="review-session-detail-code-submit"]');
  await page.waitForSelector('[data-testid="review-session-element-name"]');
}
async function answerAllYes(page) {
  const yes = page.locator('[data-testid^="review-session-element-answer-"][data-testid$="-YES"]');
  for (const radio of await yes.all()) await radio.check();
}
async function openFirstHistoryDetail(page) {
  await page.locator('[data-testid^="review-history-open-"]').first().click();
  await page.waitForSelector('[data-testid="review-history-detail-entries"]');
}

export const DAILY = [
  // Desktop, as the manager, who sees every community and review.
  {
    name: 'review-schedule',
    viewport: 'desktop',
    account: MANAGER,
    path: '/review-schedule',
    ready: '[data-testid^="review-schedule-row-"]',
  },
  {
    name: 'history-list',
    viewport: 'desktop',
    account: MANAGER,
    path: '/review-history',
    ready: '[data-testid^="review-history-row-"]',
  },
  {
    name: 'history-detail',
    viewport: 'desktop',
    account: MANAGER,
    path: '/review-history',
    prepare: openFirstHistoryDetail,
    ready: '[data-testid="review-history-detail-coverage"]',
  },
  {
    name: 'element-history',
    viewport: 'desktop',
    account: MANAGER,
    path: '/review-history',
    prepare: async (page) => {
      await openFirstHistoryDetail(page);
      await page.locator('[data-testid^="review-history-detail-entry-history-"]').first().click();
    },
    ready: '[data-testid="element-review-history-entries"]',
  },
  // Printing is enabled once the record's photos have loaded.
  {
    name: 'review-document',
    viewport: 'desktop',
    account: MANAGER,
    path: '/review-history',
    prepare: async (page) => {
      await openFirstHistoryDetail(page);
      await page.click('[data-testid="review-history-detail-document-link"]');
    },
    ready: '[data-testid="review-document-print-button"]:enabled',
  },
  // Mobile, as the technician.
  {
    name: 'session-new',
    viewport: 'mobile',
    account: TECHNICIAN,
    path: '/review-sessions/new',
    prepare: chooseMarAzulQuarterly,
    ready: '[data-testid="review-session-new-submit"]',
  },
  {
    name: 'element-questions',
    viewport: 'mobile',
    account: TECHNICIAN,
    path: '/',
    prepare: async (page) => {
      await openElement(page, 'DEMMAEXT22');
      await answerAllYes(page);
    },
    ready: '[data-testid="review-session-element-questions"]',
    focus: '[data-testid="review-session-element-name"]',
  },
  // The photo is uploaded at once and stays with the draft.
  {
    name: 'element-photo',
    viewport: 'mobile',
    account: TECHNICIAN,
    path: '/',
    prepare: async (page, { photo }) => {
      await openElement(page, 'DEMMAEXT22');
      await page.setInputFiles('[data-testid="review-photos-input"]', photo);
    },
    ready: '[data-testid^="review-photo-"] img',
    focus: '[data-testid="review-photos-list"]',
  },
  {
    name: 'element-saved',
    viewport: 'mobile',
    account: TECHNICIAN,
    path: '/',
    prepare: async (page) => {
      await openElement(page, 'DEMMAEXT22');
      await answerAllYes(page);
      await page.click('[data-testid="review-session-element-save"]');
    },
    ready: '[data-testid="review-session-element-saved"]',
    focus: '[data-testid="review-session-element-saved"]',
  },
  // Filled in but not saved, so this extinguisher stays pending.
  {
    name: 'element-unreviewed',
    viewport: 'mobile',
    account: TECHNICIAN,
    path: '/',
    prepare: async (page, { locale }) => {
      await openElement(page, 'DEMMAEXT23');
      await page.check('[data-testid="review-session-element-mark-unreviewed"]');
      await page.fill('[data-testid="review-session-element-observations"]', REASON[locale]);
    },
    ready: '[data-testid="review-session-element-observations"]',
    focus: '[data-testid="review-session-element-mark-unreviewed"]',
  },
  {
    name: 'sessions-list',
    viewport: 'mobile',
    account: TECHNICIAN,
    path: '/review-sessions',
    ready: '[data-testid^="review-sessions-resume-"]',
  },
  {
    name: 'session-progress',
    viewport: 'mobile',
    account: TECHNICIAN,
    path: '/',
    prepare: openDraft,
    ready: '[data-testid^="review-session-detail-entry-"]',
  },
  // The simulated camera shows DEMMAEXT23's QR (capture.mjs). The page reads
  // the first frame at once and would leave the dialog, so for this shot the
  // QR reader is replaced by one that finds nothing; the dialog and the
  // camera image are the app's own. The browser's own BarcodeDetector, which
  // the app prefers where it reads QR codes (Chrome on macOS, for example),
  // is hidden, so jsQR is the reader everywhere.
  {
    name: 'scan',
    viewport: 'mobile',
    account: TECHNICIAN,
    path: '/',
    prepare: async (page) => {
      await page.addInitScript(() => {
        delete globalThis.BarcodeDetector;
      });
      await page.route('**/jsqr.js*', (route) =>
        route.fulfill({
          contentType: 'text/javascript',
          body: 'export default function jsQR() { return null; }',
        }),
      );
      await openDraft(page);
      await page.click('[data-testid="review-session-detail-scan"]');
      await page.waitForFunction(() => {
        const video = document.querySelector('[data-testid="scan-code-video"]');
        return video && video.readyState >= 2 && video.currentTime > 0.5;
      });
    },
    ready: '[data-testid="scan-code-dialog"]',
    focus: '[data-testid="scan-code-dialog"]',
  },
  {
    name: 'sign-confirm',
    viewport: 'mobile',
    account: TECHNICIAN,
    path: '/',
    prepare: async (page) => {
      await openDraft(page);
      await page.click('[data-testid="review-session-detail-complete"]');
    },
    ready: '[data-testid="confirm-dialog"]',
    focus: '[data-testid="confirm-dialog"]',
  },
  {
    name: 'sign-pending',
    viewport: 'mobile',
    account: TECHNICIAN,
    path: '/',
    prepare: async (page) => {
      await openDraft(page);
      await page.click('[data-testid="review-session-detail-complete"]');
      await page.click('[data-testid="confirm-dialog-confirm"]');
    },
    ready: '[data-testid="review-session-detail-unreviewed-gaps"]',
    focus: '[data-testid="review-session-detail-complete-error"]',
  },
  {
    name: 'my-signature',
    viewport: 'mobile',
    account: TECHNICIAN,
    path: '/my-signature',
    ready: '[data-testid="my-signature-preview"]',
  },
  // One of the technician's completed reviews, opened from his history.
  {
    name: 'session-closed',
    viewport: 'mobile',
    account: TECHNICIAN,
    path: '/review-history',
    prepare: async (page) => {
      const open = page.locator('[data-testid^="review-history-open-"]').first();
      const id = (await open.getAttribute('href')).split('/').pop();
      await page.goto(new URL(`/review-sessions/${id}`, page.url()).href);
    },
    ready: '[data-testid="review-session-detail-completed-notice"]',
  },
];

// The sets whose screenshots the manual keeps and shows.
export const MANUAL_SETS = { introduction: INTRODUCTION, setup: SETUP, daily: DAILY };
export const MANUAL_SHOTS = Object.values(MANUAL_SETS).flat();

export const SETS = { pilot: PILOT, ...MANUAL_SETS };
