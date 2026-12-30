import { render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import './i18n';
import App from './App';
import { NOTICE } from './privacy/test-support/notice';

function stubApi(notice: unknown, signedIn = false) {
  const fetchMock = vi.fn((url: RequestInfo | URL) => {
    const href = String(url);
    if (href.endsWith('/privacy-notice')) {
      return notice === 'unreachable'
        ? Promise.reject(new TypeError('Failed to fetch'))
        : Promise.resolve({ ok: true, status: 200, json: async () => notice } as Response);
    }
    if (href.includes('/auth/me') && signedIn) {
      return Promise.resolve({
        ok: true,
        json: async () => ({ id: '1', email: 'user@sf-manager.example', role: 'MANAGER' }),
      } as Response);
    }
    // Public, so never a 401: that would end the session.
    if (href.endsWith('/demo')) {
      return Promise.resolve({
        ok: true,
        status: 200,
        json: async () => ({ enabled: false }),
      } as Response);
    }
    return Promise.resolve({ ok: false, status: 401 } as Response);
  });
  vi.stubGlobal('fetch', fetchMock);
  return () => fetchMock.mock.calls.filter(([url]) => String(url).endsWith('/privacy-notice'));
}

function openApp(path: string) {
  window.history.replaceState(null, '', path);
  render(<App />);
}

// TD-62 (spec `privacy-notice`): the route and the links, through the app root.
describe('privacy notice in the app', () => {
  // TD-69: the pages are lazy, and on a busy machine their first import can
  // outlast the waits below. Once imported, the app gets them at once.
  beforeAll(async () => {
    await Promise.all([import('./pages/LoginPage'), import('./pages/PrivacyPage')]);
  }, 60_000);
  afterEach(() => {
    vi.unstubAllGlobals();
    window.history.replaceState(null, '', '/');
  });

  it('serves /privacy to a visitor without a session, outside the app shell', async () => {
    stubApi(NOTICE);
    openApp('/privacy');

    expect(await screen.findByTestId('privacy-notice')).toHaveTextContent('Example Org SL');
    expect(window.location.pathname).toBe('/privacy');
    expect(screen.queryByTestId('nav-root')).toBeNull();
    expect(screen.getByTestId('privacy-back')).toHaveAttribute('href', '/');
  });

  it('links to it from the login page', async () => {
    const requests = stubApi(NOTICE);
    openApp('/login');

    const link = await screen.findByTestId('login-privacy');
    expect(link).toHaveTextContent('Privacy notice');
    expect(link).toHaveAttribute('href', '/privacy');
    expect(requests()).toHaveLength(1);
  });

  it('links to it from the footer of a signed-in page, not from the nav', async () => {
    stubApi(NOTICE, true);
    openApp('/does-not-exist');

    const link = await screen.findByTestId('footer-privacy');
    expect(link).toHaveAttribute('href', '/privacy');
    expect(screen.getByTestId('app-footer')).toContainElement(link);
    expect(within(screen.getByTestId('nav-root')).queryByText('Privacy notice')).toBeNull();
  });

  it.each([
    ['off', { enabled: false }],
    ['unreachable', 'unreachable'],
  ])('shows no link when the notice is %s', async (_name, notice) => {
    const requests = stubApi(notice, true);
    openApp('/does-not-exist');

    await screen.findByTestId('app-footer');
    await waitFor(() => expect(requests()).toHaveLength(1));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(screen.queryByTestId('footer-privacy')).toBeNull();
  });

  it.each([
    ['off', { enabled: false }],
    ['unreachable', 'unreachable'],
  ])('shows no link on the login page when the notice is %s', async (_name, notice) => {
    const requests = stubApi(notice);
    openApp('/login');

    await screen.findByTestId('login-email');
    await waitFor(() => expect(requests()).toHaveLength(1));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(screen.queryByTestId('login-privacy')).toBeNull();
  });
});
