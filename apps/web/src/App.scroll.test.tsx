import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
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
