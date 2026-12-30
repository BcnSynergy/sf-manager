import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import './i18n';
import App from './App';

// app-navigation "A New Page Opens at the Top" and "Going Back Returns to the
// Previous Scroll Position". jsdom has no layout, so this pins what the app
// asks for; the browser does the scrolling.
describe('App scroll position', () => {
  let initialUrl: string;
  // What the browser reports when the page's height changes.
  let resizeCallbacks: Set<() => void>;
  function growPage() {
    resizeCallbacks.forEach((callback) => callback());
  }
  // TD-69: the pages are lazy, and on a busy machine their first import can
  // outlast the waits below. Once imported, the app gets them at once.
  beforeAll(async () => {
    await Promise.all([import('./pages/LoginPage'), import('./pages/ForgotPasswordPage')]);
  }, 60_000);
  beforeEach(() => {
    resizeCallbacks = new Set();
    vi.stubGlobal(
      'ResizeObserver',
      class {
        private readonly callback: () => void;
        constructor(callback: () => void) {
          this.callback = callback;
        }
        observe() {
          resizeCallbacks.add(this.callback);
        }
        disconnect() {
          resizeCallbacks.delete(this.callback);
        }
      },
    );
    initialUrl = window.location.href;
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve({ ok: false, status: 401, json: async () => ({}) } as Response)),
    );
    vi.stubGlobal('scrollTo', vi.fn());
  });
  afterEach(() => {
    window.sessionStorage.clear();
    window.history.replaceState(null, '', initialUrl);
    vi.unstubAllGlobals();
  });

  it('opens the next page at the top', async () => {
    window.history.replaceState(null, '', '/login');
    render(<App />);
    const link = await screen.findByTestId('login-forgot-password', {}, { timeout: 5000 });
    vi.mocked(window.scrollTo).mockClear();

    fireEvent.click(link);

    await waitFor(() => expect(window.location.pathname).toBe('/forgot-password'));
    await waitFor(() => expect(window.scrollTo).toHaveBeenCalledWith(0, 0));
  });

  // Leaves /login at 745, then goes back to it. The page is still short, so
  // the browser cuts the restored position to 129.
  async function goBackToShortPage() {
    window.history.replaceState(null, '', '/login');
    render(<App />);
    const link = await screen.findByTestId('login-forgot-password', {}, { timeout: 5000 });
    vi.stubGlobal('scrollY', 745);
    fireEvent.click(link);
    await waitFor(() => expect(window.location.pathname).toBe('/forgot-password'));
    // The address changes before the page does; go back only from the new page.
    await screen.findByTestId('forgot-email');

    act(() => window.history.back());
    await waitFor(() => expect(window.scrollTo).toHaveBeenLastCalledWith(0, 745));
    await screen.findByTestId('login-forgot-password');
    vi.stubGlobal('scrollY', 129);
    vi.mocked(window.scrollTo).mockClear();
  }

  it('returns to the previous position once the page has loaded its content', async () => {
    await goBackToShortPage();

    growPage();

    expect(window.scrollTo).toHaveBeenCalledExactlyOnceWith(0, 745);
  });

  it('leaves the position alone once it has been reached', async () => {
    await goBackToShortPage();
    vi.stubGlobal('scrollY', 745);

    growPage();

    expect(window.scrollTo).not.toHaveBeenCalled();
  });

  it.each(['wheel', 'touchstart', 'pointerdown', 'keydown'])(
    'does not move the page after the user acts (%s)',
    async (eventName) => {
      await goBackToShortPage();

      fireEvent(document.body, new Event(eventName, { bubbles: true }));
      growPage();

      expect(window.scrollTo).not.toHaveBeenCalled();
    },
  );

  it('does not move the page after a handler hides the event from the window', async () => {
    await goBackToShortPage();
    const link = screen.getByTestId('login-forgot-password');
    link.addEventListener('pointerdown', (event) => event.stopPropagation(), { once: true });

    fireEvent.pointerDown(link);
    growPage();

    expect(window.scrollTo).not.toHaveBeenCalled();
  });

  // A screen reader or the iOS status bar scrolls without any of those events.
  it('does not move the page after a scroll it did not ask for', async () => {
    await goBackToShortPage();
    // The size callback every observer gets first; the page is still short.
    growPage();
    vi.mocked(window.scrollTo).mockClear();

    vi.stubGlobal('scrollY', 0);
    fireEvent.scroll(window);
    growPage();

    expect(window.scrollTo).not.toHaveBeenCalled();
  });

  it('still returns to the position after the scroll event of its own request', async () => {
    await goBackToShortPage();
    growPage();
    vi.mocked(window.scrollTo).mockClear();

    fireEvent.scroll(window);
    growPage();

    expect(window.scrollTo).toHaveBeenCalledExactlyOnceWith(0, 745);
  });

  // React Router keeps the positions here when a document is left.
  function savePositions(positions: Record<string, number>) {
    window.sessionStorage.setItem('react-router-scroll-positions', JSON.stringify(positions));
  }

  it('returns to the position after a reload', async () => {
    window.history.replaceState({ key: 'entry-1', idx: 0 }, '', '/login');
    savePositions({ 'entry-1': 745 });
    render(<App />);
    await screen.findByTestId('login-forgot-password', {}, { timeout: 5000 });
    vi.mocked(window.scrollTo).mockClear();

    growPage();

    expect(window.scrollTo).toHaveBeenCalledExactlyOnceWith(0, 745);
  });

  it('opens a page at the top when its address is opened in a tab used before', async () => {
    // First visit: the browser gives a new entry no state.
    window.history.replaceState(null, '', '/login');
    const first = render(<App />);
    await screen.findByTestId('login-forgot-password', {}, { timeout: 5000 });
    vi.stubGlobal('scrollY', 745);
    fireEvent(window, new Event('pagehide'));
    first.unmount();

    // Second visit, by its address: another new entry.
    vi.stubGlobal('scrollY', 0);
    window.history.replaceState(null, '', '/forgot-password');
    vi.mocked(window.scrollTo).mockClear();
    render(<App />);
    await waitFor(() => expect(window.scrollTo).toHaveBeenCalled());
    growPage();

    expect(window.scrollTo).not.toHaveBeenCalledWith(0, 745);
  });

  it('keeps a new page at the top while it loads', async () => {
    await goBackToShortPage();

    fireEvent.click(screen.getByTestId('login-forgot-password'));
    await waitFor(() => expect(window.location.pathname).toBe('/forgot-password'));
    await waitFor(() => expect(window.scrollTo).toHaveBeenLastCalledWith(0, 0));
    vi.mocked(window.scrollTo).mockClear();
    growPage();

    expect(window.scrollTo).not.toHaveBeenCalled();
  });
});
