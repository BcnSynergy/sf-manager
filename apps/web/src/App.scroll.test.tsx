import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import './i18n';
import App from './App';

// app-navigation "A New Page Opens at the Top". jsdom has no layout, so this
// pins that the app asks for the top; the browser does the scrolling.
describe('App scroll position', () => {
  let initialUrl: string;
  beforeEach(() => {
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
});
