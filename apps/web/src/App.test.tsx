import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Role } from '@sf-manager/validation';
import '../src/i18n';
import { AuthProvider } from './auth/AuthProvider';
import App, { AppRoutes } from './App';
import { AUTHENTICATED_ROUTES } from './routes/authenticated-routes';
import type { AuthenticatedRoute } from './routes/authenticated-routes';

// nav-menu/design.md Decision 1, "How route gating is verified end to end"
// step 2: the exhaustive structural-wiring test. Every one of the 29 page
// components imported (transitively, via authenticated-routes.tsx) by
// App.tsx is replaced by a static, top-level `vi.mock` call with a literal
// specifier — Vitest's hoisting only rewrites statically-recognizable
// `vi.mock` calls, so these MUST be written out individually, not
// generated in a loop. Each stub renders a distinct marker derived from its
// own module/component name (`page-stub-<Name>`), never a shared trivial
// placeholder, so this suite can additionally assert rendered-component
// identity per path, not just nav presence/absence and gating.
vi.mock('./pages/HomePage', () => ({
  HomePage: () => <div data-testid="page-stub-HomePage">HomePage</div>,
}));
vi.mock('./pages/UsersListPage', () => ({
  UsersListPage: () => <div data-testid="page-stub-UsersListPage">UsersListPage</div>,
}));
vi.mock('./pages/DeactivatedUsersPage', () => ({
  DeactivatedUsersPage: () => (
    <div data-testid="page-stub-DeactivatedUsersPage">DeactivatedUsersPage</div>
  ),
}));
vi.mock('./pages/UserCreatePage', () => ({
  UserCreatePage: () => <div data-testid="page-stub-UserCreatePage">UserCreatePage</div>,
}));
vi.mock('./pages/UserEditPage', () => ({
  UserEditPage: () => <div data-testid="page-stub-UserEditPage">UserEditPage</div>,
}));
vi.mock('./pages/CommunitiesListPage', () => ({
  CommunitiesListPage: () => (
    <div data-testid="page-stub-CommunitiesListPage">CommunitiesListPage</div>
  ),
}));
vi.mock('./pages/CommunityCreatePage', () => ({
  CommunityCreatePage: () => (
    <div data-testid="page-stub-CommunityCreatePage">CommunityCreatePage</div>
  ),
}));
vi.mock('./pages/CommunityDetailPage', () => ({
  CommunityDetailPage: () => (
    <div data-testid="page-stub-CommunityDetailPage">CommunityDetailPage</div>
  ),
}));
vi.mock('./pages/CommunityEditPage', () => ({
  CommunityEditPage: () => <div data-testid="page-stub-CommunityEditPage">CommunityEditPage</div>,
}));
vi.mock('./pages/CommunityElementsListPage', () => ({
  CommunityElementsListPage: () => (
    <div data-testid="page-stub-CommunityElementsListPage">CommunityElementsListPage</div>
  ),
}));
vi.mock('./pages/InspectableElementCreatePage', () => ({
  InspectableElementCreatePage: () => (
    <div data-testid="page-stub-InspectableElementCreatePage">InspectableElementCreatePage</div>
  ),
}));
vi.mock('./pages/InspectableElementEditPage', () => ({
  InspectableElementEditPage: () => (
    <div data-testid="page-stub-InspectableElementEditPage">InspectableElementEditPage</div>
  ),
}));
vi.mock('./pages/InspectableElementLabelPage', () => ({
  InspectableElementLabelPage: () => (
    <div data-testid="page-stub-InspectableElementLabelPage">InspectableElementLabelPage</div>
  ),
}));
vi.mock('./pages/ElementReviewHistoryPage', () => ({
  ElementReviewHistoryPage: () => (
    <div data-testid="page-stub-ElementReviewHistoryPage">ElementReviewHistoryPage</div>
  ),
}));
vi.mock('./pages/MaintenanceCompaniesListPage', () => ({
  MaintenanceCompaniesListPage: () => (
    <div data-testid="page-stub-MaintenanceCompaniesListPage">MaintenanceCompaniesListPage</div>
  ),
}));
vi.mock('./pages/MaintenanceCompanyCreatePage', () => ({
  MaintenanceCompanyCreatePage: () => (
    <div data-testid="page-stub-MaintenanceCompanyCreatePage">MaintenanceCompanyCreatePage</div>
  ),
}));
vi.mock('./pages/MaintenanceCompanyEditPage', () => ({
  MaintenanceCompanyEditPage: () => (
    <div data-testid="page-stub-MaintenanceCompanyEditPage">MaintenanceCompanyEditPage</div>
  ),
}));
vi.mock('./pages/ChecklistQuestionsListPage', () => ({
  ChecklistQuestionsListPage: () => (
    <div data-testid="page-stub-ChecklistQuestionsListPage">ChecklistQuestionsListPage</div>
  ),
}));
vi.mock('./pages/ChecklistQuestionCreatePage', () => ({
  ChecklistQuestionCreatePage: () => (
    <div data-testid="page-stub-ChecklistQuestionCreatePage">ChecklistQuestionCreatePage</div>
  ),
}));
vi.mock('./pages/ChecklistQuestionEditPage', () => ({
  ChecklistQuestionEditPage: () => (
    <div data-testid="page-stub-ChecklistQuestionEditPage">ChecklistQuestionEditPage</div>
  ),
}));
vi.mock('./pages/ReviewTemplatesListPage', () => ({
  ReviewTemplatesListPage: () => (
    <div data-testid="page-stub-ReviewTemplatesListPage">ReviewTemplatesListPage</div>
  ),
}));
vi.mock('./pages/ReviewTemplateCreatePage', () => ({
  ReviewTemplateCreatePage: () => (
    <div data-testid="page-stub-ReviewTemplateCreatePage">ReviewTemplateCreatePage</div>
  ),
}));
vi.mock('./pages/ReviewTemplateDetailPage', () => ({
  ReviewTemplateDetailPage: () => (
    <div data-testid="page-stub-ReviewTemplateDetailPage">ReviewTemplateDetailPage</div>
  ),
}));
vi.mock('./pages/ReviewSessionsPage', () => ({
  ReviewSessionsPage: () => (
    <div data-testid="page-stub-ReviewSessionsPage">ReviewSessionsPage</div>
  ),
}));
vi.mock('./pages/ReviewSessionNewPage', () => ({
  ReviewSessionNewPage: () => (
    <div data-testid="page-stub-ReviewSessionNewPage">ReviewSessionNewPage</div>
  ),
}));
vi.mock('./pages/ReviewSessionDetailPage', () => ({
  ReviewSessionDetailPage: () => (
    <div data-testid="page-stub-ReviewSessionDetailPage">ReviewSessionDetailPage</div>
  ),
}));
vi.mock('./pages/ReviewSessionElementPage', () => ({
  ReviewSessionElementPage: () => (
    <div data-testid="page-stub-ReviewSessionElementPage">ReviewSessionElementPage</div>
  ),
}));
vi.mock('./pages/ReviewHistoryPage', () => ({
  ReviewHistoryPage: () => <div data-testid="page-stub-ReviewHistoryPage">ReviewHistoryPage</div>,
}));
vi.mock('./pages/ReviewHistoryDetailPage', () => ({
  ReviewHistoryDetailPage: () => (
    <div data-testid="page-stub-ReviewHistoryDetailPage">ReviewHistoryDetailPage</div>
  ),
}));
vi.mock('./pages/ReviewDocumentPage', () => ({
  ReviewDocumentPage: () => (
    <div data-testid="page-stub-ReviewDocumentPage">ReviewDocumentPage</div>
  ),
}));
vi.mock('./pages/ReviewSchedulePage', () => ({
  ReviewSchedulePage: () => (
    <div data-testid="page-stub-ReviewSchedulePage">ReviewSchedulePage</div>
  ),
}));
vi.mock('./pages/OrganizationProfilePage', () => ({
  OrganizationProfilePage: () => (
    <div data-testid="page-stub-OrganizationProfilePage">OrganizationProfilePage</div>
  ),
}));
vi.mock('./pages/OrganizationLogoPage', () => ({
  OrganizationLogoPage: () => (
    <div data-testid="page-stub-OrganizationLogoPage">OrganizationLogoPage</div>
  ),
}));
vi.mock('./pages/MySignaturePage', () => ({
  MySignaturePage: () => <div data-testid="page-stub-MySignaturePage">MySignaturePage</div>,
}));

const ALL_ROLES: Role[] = [
  'SYSTEM_ADMIN',
  'MANAGER',
  'MAINTENANCE_COMPANY_MANAGER',
  'MAINTENANCE_TECHNICIAN',
  'COMMUNITY_REPRESENTATIVE',
];

function mockFetch(options: { role?: string } = {}) {
  return vi.fn((url: RequestInfo | URL) => {
    const href = String(url);
    if (href.includes('/auth/me')) {
      return Promise.resolve({
        ok: true,
        json: async () => ({
          id: '1',
          email: 'user@sf-manager.example',
          role: options.role ?? 'SYSTEM_ADMIN',
        }),
      } as Response);
    }
    return Promise.resolve({ ok: true } as Response);
  });
}

// Concrete substitutes for every dynamic path segment this table declares —
// MemoryRouter needs a real, matchable URL, not the `:param` template.
function toConcretePath(path: string): string {
  return path
    .replace(':communityId', 'community-1')
    .replace(':elementId', 'element-1')
    .replace(':questionId', 'question-1')
    .replace(':templateId', 'template-1')
    .replace(':sessionId', 'session-1')
    .replace(':code', 'code-1')
    .replace(':id', 'id-1');
}

function renderApp(initialEntries: string[], role?: string) {
  vi.stubGlobal('fetch', mockFetch({ role }));
  return render(
    <AuthProvider>
      <MemoryRouter initialEntries={initialEntries}>
        <AppRoutes />
      </MemoryRouter>
    </AuthProvider>,
  );
}

// Renders a table entry's own page component in isolation to read off the
// exact stub marker it produces — the oracle for "which component does this
// path EXPECT to render", derived straight from the imported
// `AUTHENTICATED_ROUTES` entry itself, not a hand-typed duplicate list. Uses
// the entry's `load()` (TD-8: `element` is lazy and would suspend here).
async function expectedMarkerOf(route: AuthenticatedRoute): Promise<string> {
  const Page = await route.load();
  const { container, unmount } = render(<Page />);
  const marker = container
    .querySelector('[data-testid^="page-stub-"]')
    ?.getAttribute('data-testid');
  unmount();
  if (!marker) {
    throw new Error('Expected a page-stub-* marker in the rendered route element.');
  }
  return marker;
}

// TD-69: these public pages are the real lazy ones, and on a busy machine their
// first import can outlast the waits below. Once imported, the app gets them at
// once.
beforeAll(async () => {
  await Promise.all([
    import('./pages/LoginPage'),
    import('./pages/ForgotPasswordPage'),
    import('./pages/ResetPasswordPage'),
  ]);
}, 60_000);

describe('AppRoutes structural wiring (exhaustive)', () => {
  // nav-menu/design.md Decision 1, step 2: iterates the real, imported
  // AUTHENTICATED_ROUTES array (not a hand-typed sample) — 32 entries.
  it.each(AUTHENTICATED_ROUTES.map((route) => [route.path, route] as const))(
    '%s renders under AppLayout with its paired component and an allowed role',
    async (path, route) => {
      const expectedMarker = await expectedMarkerOf(route);
      const allowedRole = route.allowedRoles?.[0] ?? 'SYSTEM_ADMIN';

      renderApp([toConcretePath(path)], allowedRole);

      await screen.findByTestId(expectedMarker);
      expect(screen.getByTestId('nav-root')).toBeInTheDocument();
    },
  );

  // Denial branch: only meaningful for routes that don't already admit every
  // role (the two 5-role /review-history* entries have no role left to deny).
  const deniableRoutes = AUTHENTICATED_ROUTES.filter(
    (route) => route.allowedRoles !== undefined && route.allowedRoles.length < ALL_ROLES.length,
  );

  it.each(deniableRoutes.map((route) => [route.path, route] as const))(
    '%s shows NotAuthorized (with the nav still present) for a role outside allowedRoles',
    async (path, route) => {
      const deniedRole = ALL_ROLES.find((role) => !route.allowedRoles?.includes(role));
      if (!deniedRole) {
        throw new Error(`No role available to deny for ${path}`);
      }

      renderApp([toConcretePath(path)], deniedRole);

      await screen.findByTestId('not-authorized');
      expect(screen.getByTestId('nav-root')).toBeInTheDocument();
    },
  );

  // review-schedule-ui "One Schedule Page Behind One Route": the four
  // admitted roles reach the page; the company manager never reaches it
  // (so the page component, and its request, never mount).
  it.each<Role>(['SYSTEM_ADMIN', 'MANAGER', 'COMMUNITY_REPRESENTATIVE', 'MAINTENANCE_TECHNICIAN'])(
    '/review-schedule renders the schedule page for %s',
    async (role) => {
      renderApp(['/review-schedule'], role);

      await screen.findByTestId('page-stub-ReviewSchedulePage');
      expect(screen.queryByTestId('not-authorized')).not.toBeInTheDocument();
    },
  );

  it('/review-schedule shows NotAuthorized and never mounts the page for MAINTENANCE_COMPANY_MANAGER', async () => {
    renderApp(['/review-schedule'], 'MAINTENANCE_COMPANY_MANAGER');

    await screen.findByTestId('not-authorized');
    expect(screen.queryByTestId('page-stub-ReviewSchedulePage')).not.toBeInTheDocument();
  });

  it('/review-schedule redirects an unauthenticated visitor to /login', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve({ ok: false, status: 401 } as Response)),
    );
    render(
      <AuthProvider>
        <MemoryRouter initialEntries={['/review-schedule']}>
          <AppRoutes />
        </MemoryRouter>
      </AuthProvider>,
    );

    await screen.findByTestId('login-email');
    expect(screen.queryByTestId('page-stub-ReviewSchedulePage')).not.toBeInTheDocument();
  });

  // The last case: /login is declared OUTSIDE AUTHENTICATED_ROUTES and
  // outside the AppLayout wrapper entirely — structural, not conditional.
  it('renders /login with no nav', async () => {
    vi.stubGlobal('fetch', mockFetch());
    render(
      <AuthProvider>
        <MemoryRouter initialEntries={['/login']}>
          <AppRoutes />
        </MemoryRouter>
      </AuthProvider>,
    );

    await screen.findByTestId('login-email');
    expect(screen.queryByTestId('nav-root')).not.toBeInTheDocument();
  });

  // password-reset S8: both pages are public and sit outside AppLayout.
  it.each([
    ['/forgot-password', 'forgot-email'],
    ['/reset-password', 'reset-invalid-link'],
  ])('renders %s without a session and with no nav', async (path, testId) => {
    vi.stubGlobal('fetch', mockFetch());
    render(
      <AuthProvider>
        <MemoryRouter initialEntries={[path]}>
          <AppRoutes />
        </MemoryRouter>
      </AuthProvider>,
    );

    await screen.findByTestId(testId);
    expect(screen.queryByTestId('nav-root')).not.toBeInTheDocument();
  });

  // app-navigation "An Unknown Path Shows a Not-Found Page" (EN-161): the
  // catch-all route sits under AppLayout and ProtectedRoute like every
  // authenticated page, with no role restriction.
  it.each(
    ALL_ROLES.flatMap((role) =>
      ['/does-not-exist', '/communities/community-1/unknown'].map((path) => [path, role] as const),
    ),
  )('%s shows the not-found page with the nav and a link home for %s', async (path, role) => {
    renderApp([path], role);

    await screen.findByTestId('not-found');
    expect(screen.getByRole('heading', { name: 'Page not found' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go to home' })).toHaveAttribute('href', '/');
    expect(screen.getByTestId('nav-root')).toBeInTheDocument();
    expect(screen.queryByTestId('not-authorized')).not.toBeInTheDocument();
  });

  it('an unknown path redirects an unauthenticated visitor to /login', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve({ ok: false, status: 401 } as Response)),
    );
    render(
      <AuthProvider>
        <MemoryRouter initialEntries={['/does-not-exist']}>
          <AppRoutes />
        </MemoryRouter>
      </AuthProvider>,
    );

    await screen.findByTestId('login-email');
    expect(screen.queryByTestId('not-found')).not.toBeInTheDocument();
  });
});

// EN-162: the tests above mount AppRoutes in their own MemoryRouter, so they
// never exercise App's data router (createBrowserRouter + RouterProvider from
// react-router/dom). These render the shipped default export against the
// jsdom URL.
describe('App (shipped data router)', () => {
  // These tests point jsdom's URL elsewhere; put it back so no later test
  // depends on their order.
  let initialUrl: string;
  beforeEach(() => {
    initialUrl = window.location.href;
  });
  afterEach(() => {
    window.history.replaceState(null, '', initialUrl);
  });

  it('resolves the URL through the data router', async () => {
    window.history.replaceState(null, '', '/login');
    vi.stubGlobal('fetch', mockFetch());

    render(<App />);

    await screen.findByTestId('login-email');
  });

  it('resolves an unknown URL to the not-found page', async () => {
    window.history.replaceState(null, '', '/does-not-exist');
    vi.stubGlobal('fetch', mockFetch());

    render(<App />);

    await screen.findByTestId('not-found');
    expect(screen.getByTestId('nav-root')).toBeInTheDocument();
  });

  it('redirects an unknown URL to /login when there is no session', async () => {
    window.history.replaceState(null, '', '/does-not-exist');
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve({ ok: false, status: 401 } as Response)),
    );

    render(<App />);

    await screen.findByTestId('login-email');
    expect(window.location.pathname).toBe('/login');
    expect(screen.queryByTestId('not-found')).not.toBeInTheDocument();
  });

  // authentication spec "Session Check Unavailable on Load (Web)", end to end
  // through the real AuthProvider and ProtectedRoute.
  it('offers a retry when the API is unavailable on load, and Try again restores the session', async () => {
    window.history.replaceState(null, '', '/does-not-exist');
    const available = mockFetch();
    let apiUp = false;
    vi.stubGlobal(
      'fetch',
      vi.fn((url: RequestInfo | URL) =>
        apiUp ? available(url) : Promise.reject(new TypeError('Failed to fetch')),
      ),
    );

    render(<App />);

    await screen.findByTestId('session-unavailable');
    expect(window.location.pathname).toBe('/does-not-exist');

    apiUp = true;
    fireEvent.click(within(screen.getByTestId('session-unavailable')).getByRole('button'));

    await screen.findByTestId('not-found');
    expect(screen.queryByTestId('session-unavailable')).not.toBeInTheDocument();
  });

  // Same requirement: an answer other than 401, 429 or 5xx is final, so the
  // visitor is signed out (EN-166: until now covered at provider level only).
  it('redirects to /login when /auth/me answers another 4xx on load', async () => {
    window.history.replaceState(null, '', '/does-not-exist');
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve({ ok: false, status: 403 } as Response)),
    );

    render(<App />);

    await screen.findByTestId('login-email');
    expect(window.location.pathname).toBe('/login');
    expect(screen.queryByTestId('session-unavailable')).not.toBeInTheDocument();
  });

  // demo-instance S6 (spec `deployment`, "Demo identification"): the app root
  // asks GET /demo once and shows the banner above every page.
  function demoFetch(demo: unknown, signedIn: boolean) {
    return vi.fn((url: RequestInfo | URL) => {
      const href = String(url);
      if (href.endsWith('/demo')) {
        return Promise.resolve({ ok: true, status: 200, json: async () => demo } as Response);
      }
      // Public too (TD-62): never a 401, which would end the session.
      if (href.endsWith('/privacy-notice')) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({ enabled: false }),
        } as Response);
      }
      if (href.includes('/auth/me') && signedIn) {
        return Promise.resolve({
          ok: true,
          json: async () => ({ id: '1', email: 'gestor@demo.sf-manager.example', role: 'MANAGER' }),
        } as Response);
      }
      return Promise.resolve({ ok: false, status: 401 } as Response);
    });
  }
  const DEMO_ON = {
    enabled: true,
    password: 'sf-manager-demo-1',
    accounts: [{ email: 'gestor@demo.sf-manager.example', role: 'MANAGER' }],
  };

  it('shows the Demo banner and the demo accounts on the login page of the demo', async () => {
    window.history.replaceState(null, '', '/login');
    vi.stubGlobal('fetch', demoFetch(DEMO_ON, false));

    render(<App />);

    expect(await screen.findByTestId('demo-banner')).toBeInTheDocument();
    expect(await screen.findByTestId('login-demo-accounts')).toBeInTheDocument();
  });

  it('keeps the Demo banner above the pages of a signed-in visitor', async () => {
    window.history.replaceState(null, '', '/does-not-exist');
    vi.stubGlobal('fetch', demoFetch(DEMO_ON, true));

    render(<App />);

    await screen.findByTestId('not-found');
    expect(await screen.findByTestId('demo-banner')).toBeInTheDocument();
    expect(screen.getByTestId('nav-root')).toBeInTheDocument();
  });

  it('shows no Demo banner and no demo accounts outside the demo', async () => {
    window.history.replaceState(null, '', '/login');
    const fetchMock = demoFetch({ enabled: false }, false);
    vi.stubGlobal('fetch', fetchMock);

    render(<App />);

    await screen.findByTestId('login-email');
    await vi.waitFor(() =>
      expect(fetchMock.mock.calls.some(([url]) => String(url).endsWith('/demo'))).toBe(true),
    );
    await Promise.resolve();
    expect(screen.queryByTestId('demo-banner')).toBeNull();
    expect(screen.queryByTestId('login-demo-accounts')).toBeNull();
  });
});
