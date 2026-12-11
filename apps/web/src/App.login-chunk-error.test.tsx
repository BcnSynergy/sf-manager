import { render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import './i18n';
import App from './App';

// app-navigation "A Page That Fails Shows a Localized Error" (EN-51): the
// login page chunk fails to download (a mock factory that throws makes the
// dynamic import reject), so /login shows the page-load error.
vi.mock('./pages/LoginPage', () => {
  throw new TypeError('Failed to fetch dynamically imported module');
});

describe('App /login chunk failure', () => {
  let initialUrl: string;
  beforeEach(() => {
    initialUrl = window.location.href;
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve({ ok: false, status: 401, json: async () => ({}) } as Response)),
    );
  });
  afterEach(() => {
    window.history.replaceState(null, '', initialUrl);
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('shows the page-load error with a reload button on /login', async () => {
    window.history.replaceState(null, '', '/login');

    render(<App />);

    expect(await screen.findByTestId('page-load-error')).toHaveTextContent(
      'This page could not be loaded. Reload to try again.',
    );
    expect(screen.getByTestId('page-load-reload')).toHaveTextContent('Reload');
    expect(screen.queryByTestId('page-crash-error')).not.toBeInTheDocument();
  });
});
