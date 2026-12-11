import { render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import './i18n';
import App from './App';

// app-navigation "A Page That Fails Shows a Localized Error" (EN-51, EN-134).
// The login page and the layout both throw while rendering here: the login
// page is caught by its own page boundary, and the layout, which sits outside
// every page boundary, reaches the data router's error element.
vi.mock('./pages/LoginPage', () => ({
  LoginPage: () => {
    throw new Error('login page crashed');
  },
}));
vi.mock('./layout/AppLayout', () => ({
  AppLayout: () => {
    throw new Error('layout crashed');
  },
}));

describe('App error fallbacks', () => {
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

  it('shows the page-crash error on /login when the login page throws', async () => {
    window.history.replaceState(null, '', '/login');

    render(<App />);

    expect(await screen.findByTestId('page-crash-error')).toHaveTextContent(
      // Exact text: the message never carries the error's details.
      /^Something went wrong on this page\.$/,
    );
    expect(screen.queryByTestId('nav-root')).not.toBeInTheDocument();
  });

  it("shows the app's own localized error, not React Router's default screen, when an error escapes every page boundary", async () => {
    window.history.replaceState(null, '', '/');

    render(<App />);

    expect(await screen.findByTestId('page-crash-error')).toHaveTextContent(
      // Exact text: the message never carries the error's details.
      /^Something went wrong on this page\.$/,
    );
    expect(screen.getByTestId('page-crash-reload')).toHaveTextContent('Reload');
    expect(screen.queryByText('Unexpected Application Error!')).not.toBeInTheDocument();
  });
});
