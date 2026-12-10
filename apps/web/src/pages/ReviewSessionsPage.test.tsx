import { render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import i18n from '../i18n';
import { ApiError } from '../api/client';
import * as reviewSessionApi from '../api/review-session';
import { ReviewSessionsPage } from './ReviewSessionsPage';

vi.mock('../api/review-session');

const mockedListOwnReviewSessions = vi.mocked(reviewSessionApi.listOwnReviewSessions);

const session = {
  id: 'session-1',
  communityId: 'c1',
  communityName: 'Building A',
  templateId: 't1',
  templateName: 'Quarterly checks',
  frequency: 'QUARTERLY' as const,
  performedById: 'u1',
  status: 'draft' as const,
  startedAt: '2026-09-08T00:00:00.000Z',
  completedAt: null,
};

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/review-sessions']}>
      <Routes>
        <Route path="/review-sessions" element={<ReviewSessionsPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('ReviewSessionsPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('shows a loading state while the list request is in flight', () => {
    mockedListOwnReviewSessions.mockReturnValue(new Promise(() => {}));

    renderPage();

    expect(screen.getByTestId('review-sessions-loading')).toBeInTheDocument();
  });

  it('shows an empty state when there are no drafts', async () => {
    mockedListOwnReviewSessions.mockResolvedValue([]);

    renderPage();

    expect(await screen.findByTestId('review-sessions-empty')).toBeInTheDocument();
  });

  it('shows an error state (not blank or loading) when the list request fails', async () => {
    mockedListOwnReviewSessions.mockRejectedValue(new ApiError(0));

    renderPage();

    expect(await screen.findByTestId('review-sessions-error')).toBeInTheDocument();
    expect(screen.queryByTestId('review-sessions-loading')).not.toBeInTheDocument();
  });

  it('renders a resumable draft with a link to its detail route', async () => {
    mockedListOwnReviewSessions.mockResolvedValue([session]);

    renderPage();

    const link = await screen.findByTestId(`review-sessions-resume-${session.id}`);
    expect(link).toHaveAttribute('href', `/review-sessions/${session.id}`);
  });

  it('always shows a Start-a-session link', async () => {
    mockedListOwnReviewSessions.mockResolvedValue([]);

    renderPage();

    const link = await screen.findByTestId('review-sessions-start-link');
    expect(link).toHaveAttribute('href', '/review-sessions/new');
  });

  it('always shows a link to review history', async () => {
    mockedListOwnReviewSessions.mockResolvedValue([]);

    renderPage();

    const link = await screen.findByTestId('review-history-entry-link');
    expect(link).toHaveAttribute('href', '/review-history');
  });

  it('names the table by its heading and scopes every column header', async () => {
    mockedListOwnReviewSessions.mockResolvedValue([session]);

    renderPage();

    const table = await screen.findByRole('table', { name: i18n.t('reviewSession.entry.title') });
    expect(table.querySelector('caption')).toHaveClass('visually-hidden');
    const headers = within(table).getAllByRole('columnheader');
    expect(headers.map((header) => header.textContent)).toEqual([
      'Actions',
      'Community',
      'Template',
      'Frequency',
      'Started',
    ]);
    for (const header of headers) {
      expect(header).toHaveAttribute('scope', 'col');
    }
    // EN-70: the actions column is named for assistive technology only,
    // hidden on its text so the cell stays in the header row.
    const actionsHeader = within(table).getByRole('columnheader', {
      name: i18n.t('common.columnActions'),
    });
    expect(actionsHeader).not.toHaveClass('visually-hidden');
    expect(within(actionsHeader).getByText(i18n.t('common.columnActions'))).toHaveClass(
      'visually-hidden',
    );
    expect(table.querySelector('[scope="row"]')).toBeNull();
  });

  it('puts the heading in a page header and the loading, empty and error messages in empty-state boxes', async () => {
    mockedListOwnReviewSessions.mockReturnValueOnce(new Promise(() => {}));
    const { unmount } = renderPage();
    expect(screen.getByTestId('review-sessions-loading')).toHaveClass('sf-empty');
    expect(screen.getByRole('heading', { level: 1 }).closest('header')).toHaveClass(
      'sf-page-header',
    );
    unmount();

    mockedListOwnReviewSessions.mockResolvedValueOnce([]);
    const empty = renderPage();
    expect(await screen.findByTestId('review-sessions-empty')).toHaveClass('sf-empty');
    expect(screen.getByRole('heading', { level: 1 }).closest('header')).toHaveClass(
      'sf-page-header',
    );
    empty.unmount();

    mockedListOwnReviewSessions.mockRejectedValueOnce(new ApiError(0));
    renderPage();
    expect(await screen.findByTestId('review-sessions-error')).toHaveClass('sf-empty');
    expect(screen.getByRole('heading', { level: 1 }).closest('header')).toHaveClass(
      'sf-page-header',
    );
  });

  it('shows Start as the primary button and History as a secondary one in the page header', async () => {
    mockedListOwnReviewSessions.mockResolvedValue([]);

    renderPage();

    const start = await screen.findByTestId('review-sessions-start-link');
    const history = screen.getByTestId('review-history-entry-link');
    expect(start).toHaveClass('sf-btn', 'sf-btn-primary');
    expect(history).toHaveClass('sf-btn');
    expect(history).not.toHaveClass('sf-btn-primary');
    expect(start.parentElement).toHaveClass('sf-actions');
    expect(history.parentElement).toBe(start.parentElement);
    expect(start.closest('header')).toHaveClass('sf-page-header');
  });

  it('wraps the table, shows Resume as a secondary button and the start time as data', async () => {
    mockedListOwnReviewSessions.mockResolvedValue([session]);

    renderPage();

    const table = await screen.findByRole('table', { name: i18n.t('reviewSession.entry.title') });
    expect(table.parentElement).toHaveClass('sf-table-wrap');
    const resume = screen.getByTestId(`review-sessions-resume-${session.id}`);
    expect(resume.tagName).toBe('A');
    expect(resume).toHaveClass('sf-btn');
    expect(resume).not.toHaveClass('sf-btn-primary');
    expect(resume.parentElement).toHaveClass('sf-actions');
    // EN-272: first, so a phone shows it without scrolling the table.
    const [firstCell] = within(
      screen.getByTestId(`review-sessions-row-${session.id}`),
    ).getAllByRole('cell');
    expect(firstCell).toContainElement(resume);
    expect(
      within(screen.getByTestId(`review-sessions-row-${session.id}`)).getByText(
        'Sep 8, 2026, 02:00',
      ),
    ).toHaveClass('sf-data', 'sf-date');
  });

  it('shows the date in the UI language', async () => {
    mockedListOwnReviewSessions.mockResolvedValue([session]);
    await i18n.changeLanguage('ca');
    try {
      renderPage();

      expect(await screen.findByText('8 de set. 2026, 02:00')).toBeInTheDocument();
    } finally {
      await i18n.changeLanguage('en');
    }
  });

  function rowTexts() {
    return within(screen.getByTestId(`review-sessions-row-${session.id}`))
      .getAllByRole('cell')
      .slice(1, 4)
      .map((cell) => cell.textContent);
  }

  it.each([
    ['es', 'Acciones'],
    ['ca', 'Accions'],
  ])('names the hidden actions header in the active language (%s)', async (locale, name) => {
    mockedListOwnReviewSessions.mockResolvedValue([session]);
    await i18n.changeLanguage(locale);
    try {
      renderPage();

      const table = await screen.findByRole('table');
      expect(within(table).getByRole('columnheader', { name })).toHaveAttribute('scope', 'col');
    } finally {
      await i18n.changeLanguage('en');
    }
  });

  it.each([
    ['en', 'Quarterly'],
    ['es', 'Trimestral'],
    ['ca', 'Trimestral'],
  ])('names the community, the template and the frequency (%s)', async (locale, frequency) => {
    mockedListOwnReviewSessions.mockResolvedValue([session]);
    await i18n.changeLanguage(locale);
    try {
      renderPage();

      await screen.findByTestId(`review-sessions-row-${session.id}`);
      expect(rowTexts()).toEqual(['Building A', 'Quarterly checks', frequency]);
    } finally {
      await i18n.changeLanguage('en');
    }
  });

  it.each([
    ['en', ['Unknown community', 'Unknown template', 'Unknown frequency']],
    ['es', ['Comunidad desconocida', 'Plantilla desconocida', 'Frecuencia desconocida']],
    ['ca', ['Comunitat desconeguda', 'Plantilla desconeguda', 'Freqüència desconeguda']],
  ])('shows a neutral text for what cannot be resolved (%s)', async (locale, texts) => {
    mockedListOwnReviewSessions.mockResolvedValue([
      { ...session, communityName: null, templateName: null, frequency: null },
    ]);
    await i18n.changeLanguage(locale);
    try {
      renderPage();

      await screen.findByTestId(`review-sessions-row-${session.id}`);
      expect(rowTexts()).toEqual(texts);
      expect(screen.getByTestId(`review-sessions-resume-${session.id}`)).toBeInTheDocument();
    } finally {
      await i18n.changeLanguage('en');
    }
  });
});
