import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import '../i18n';
import { lazyWithChunkError } from './page-chunk';
import { PageSuspense } from './PageSuspense';

// app-navigation "A Page That Fails Shows a Localized Error" (EN-51): the
// boundary tells a page chunk that failed to download apart from a page that
// crashed while rendering, and the crash is still reported to the console.
describe('PageSuspense error boundary', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('shows the page-load error with a reload button when a page chunk fails to download', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const FailingChunk = lazyWithChunkError(() =>
      Promise.reject(new TypeError('Failed to fetch dynamically imported module')),
    );

    render(
      <PageSuspense>
        <FailingChunk />
      </PageSuspense>,
    );

    expect(await screen.findByTestId('page-load-error')).toHaveTextContent(
      'This page could not be loaded. Reload to try again.',
    );
    expect(screen.getByTestId('page-load-reload')).toHaveTextContent('Reload');
    expect(screen.queryByTestId('page-crash-error')).not.toBeInTheDocument();
  });

  it('shows the page-crash error, not the page-load error, when a page throws while rendering', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const Crashing = () => {
      throw new Error('boom');
    };

    render(
      <PageSuspense>
        <Crashing />
      </PageSuspense>,
    );

    expect(await screen.findByTestId('page-crash-error')).toHaveTextContent(
      // Exact text: the message never carries the error's details.
      /^Something went wrong on this page\.$/,
    );
    expect(screen.getByTestId('page-crash-reload')).toHaveTextContent('Reload');
    expect(screen.queryByTestId('page-load-error')).not.toBeInTheDocument();
  });

  it('reports the crash to the console', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    const crash = new Error('boom');
    const Crashing = () => {
      throw crash;
    };

    render(
      <PageSuspense>
        <Crashing />
      </PageSuspense>,
    );

    await screen.findByTestId('page-crash-error');
    expect(consoleError.mock.calls.some((args) => args.includes(crash))).toBe(true);
  });
});
