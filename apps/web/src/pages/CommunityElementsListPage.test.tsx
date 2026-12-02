import { render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import i18n from '../i18n';
import { ApiError } from '../api/client';
import * as inspectableElementApi from '../api/inspectable-element';
import { CommunityElementsListPage } from './CommunityElementsListPage';

vi.mock('../api/inspectable-element');

const mockedListInspectableElements = vi.mocked(inspectableElementApi.listInspectableElements);

const COMMUNITY_ID = 'community-1';

const elementA = {
  id: 'element-1',
  communityId: COMMUNITY_ID,
  elementType: 'EXTINGUISHER' as const,
  name: 'Lobby extinguisher',
  description: 'Ground floor entrance',
  location: 'Ground-floor corridor',
  serialNumber: 'SN-001',
  installedAt: '2026-03-15',
  code: '23456789AB',
  deactivatedAt: null,
};

const elementB = {
  id: 'element-2',
  communityId: COMMUNITY_ID,
  elementType: 'EXTINGUISHER' as const,
  name: 'Basement extinguisher',
  description: null,
  location: 'Basement parking',
  serialNumber: null,
  installedAt: '2026-01-01',
  code: 'CDEFGHJKMN',
  deactivatedAt: '2026-05-01T00:00:00.000Z',
};

function renderPage() {
  return render(
    <MemoryRouter initialEntries={[`/communities/${COMMUNITY_ID}/inspectable-elements`]}>
      <Routes>
        <Route
          path="/communities/:communityId/inspectable-elements"
          element={<CommunityElementsListPage />}
        />
      </Routes>
    </MemoryRouter>,
  );
}

describe('CommunityElementsListPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('shows a loading state while the list request is in flight', () => {
    mockedListInspectableElements.mockReturnValue(new Promise(() => {}));

    renderPage();

    expect(screen.getByTestId('community-elements-list-loading')).toBeInTheDocument();
  });

  it('shows an empty state when no active elements exist', async () => {
    mockedListInspectableElements.mockResolvedValue([]);

    renderPage();

    expect(await screen.findByTestId('community-elements-list-empty')).toBeInTheDocument();
  });

  it('shows an error state (not blank or loading) when the list request fails', async () => {
    mockedListInspectableElements.mockRejectedValue(new ApiError(0));

    renderPage();

    expect(await screen.findByTestId('community-elements-list-error')).toBeInTheDocument();
    expect(screen.queryByTestId('community-elements-list-loading')).not.toBeInTheDocument();
  });

  it('renders each active element row with its fields, using the label map for elementType', async () => {
    mockedListInspectableElements.mockResolvedValue([elementA, elementB]);

    renderPage();

    const row = await screen.findByTestId(`community-elements-list-row-${elementA.id}`);
    expect(row).toHaveTextContent(elementA.name);
    expect(row).toHaveTextContent(elementA.location);
    expect(row).toHaveTextContent(elementA.serialNumber as string);
    expect(row).toHaveTextContent(elementA.installedAt);
    expect(row).toHaveTextContent('Fire extinguisher');
    expect(row).not.toHaveTextContent('EXTINGUISHER');
  });

  it('calls listInspectableElements with the communityId from the route', async () => {
    mockedListInspectableElements.mockResolvedValue([]);

    renderPage();

    await screen.findByTestId('community-elements-list-empty');
    expect(mockedListInspectableElements).toHaveBeenCalledWith(COMMUNITY_ID);
  });

  it('shows a "New inspectable element" link scoped to the community', async () => {
    mockedListInspectableElements.mockResolvedValue([elementA]);

    renderPage();

    const link = await screen.findByTestId('community-elements-list-create-link');
    expect(link).toHaveAttribute('href', `/communities/${COMMUNITY_ID}/inspectable-elements/new`);
  });

  it('renders the code column and a per-row Print link to the label route', async () => {
    mockedListInspectableElements.mockResolvedValue([elementA, elementB]);

    renderPage();

    const row = await screen.findByTestId(`community-elements-list-row-${elementA.id}`);
    expect(row).toHaveTextContent(elementA.code);

    for (const element of [elementA, elementB]) {
      const printLink = screen.getByTestId(`community-elements-list-print-${element.id}`);
      expect(printLink).toHaveAttribute(
        'href',
        `/communities/${COMMUNITY_ID}/inspectable-elements/${element.id}/label`,
      );
    }
  });

  // Each row links to its own element, and a decommissioned one (elementB)
  // keeps its link: it is reactivated from the edit form.
  it('renders a per-row Edit link to each element edit route, decommissioned ones included', async () => {
    mockedListInspectableElements.mockResolvedValue([elementA, elementB]);

    renderPage();

    await screen.findByTestId(`community-elements-list-row-${elementA.id}`);
    for (const element of [elementA, elementB]) {
      const editLink = screen.getByTestId(`community-elements-list-edit-${element.id}`);
      expect(editLink).toHaveAttribute(
        'href',
        `/communities/${COMMUNITY_ID}/inspectable-elements/${element.id}/edit`,
      );
      expect(editLink).toHaveTextContent(i18n.t('inspectableElement.list.editLink'));
    }
  });

  it('renders a per-row History link to the element review-history route', async () => {
    mockedListInspectableElements.mockResolvedValue([elementA, elementB]);

    renderPage();

    await screen.findByTestId(`community-elements-list-history-${elementA.id}`);
    for (const element of [elementA, elementB]) {
      const historyLink = screen.getByTestId(`community-elements-list-history-${element.id}`);
      expect(historyLink).toHaveAttribute(
        'href',
        `/communities/${COMMUNITY_ID}/inspectable-elements/${element.id}/history`,
      );
    }
  });

  it('does not render a list-level print-all control', async () => {
    mockedListInspectableElements.mockResolvedValue([elementA, elementB]);

    renderPage();

    await screen.findByTestId(`community-elements-list-row-${elementA.id}`);
    expect(screen.queryByTestId('community-elements-list-print-all')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /print/i })).not.toBeInTheDocument();
  });

  // inspectable-element-admin-ui spec.md "Element State Shown in the List":
  // active and decommissioned elements both appear, distinguishable through
  // a localized label — never a raw boolean, timestamp or enum value.
  it('shows a localized state for each element, visually distinguishing decommissioned from active', async () => {
    mockedListInspectableElements.mockResolvedValue([elementA, elementB]);

    renderPage();

    const rowA = await screen.findByTestId(`community-elements-list-row-${elementA.id}`);
    const stateA = screen.getByTestId(`community-elements-list-state-${elementA.id}`);
    expect(stateA).toHaveTextContent('Active');
    expect(rowA).not.toHaveTextContent(elementA.deactivatedAt as never);

    const rowB = await screen.findByTestId(`community-elements-list-row-${elementB.id}`);
    const stateB = screen.getByTestId(`community-elements-list-state-${elementB.id}`);
    expect(stateB).toHaveTextContent('Decommissioned');
    expect(rowB).not.toHaveTextContent('2026-05-01T00:00:00.000Z');

    expect(stateA.dataset.elementState).toBe('active');
    expect(stateB.dataset.elementState).toBe('decommissioned');
  });

  it('names the table by its heading and scopes every column header', async () => {
    mockedListInspectableElements.mockResolvedValue([elementA]);

    renderPage();

    const table = await screen.findByRole('table', {
      name: i18n.t('inspectableElement.list.title'),
    });
    expect(table.querySelector('caption')).toHaveClass('visually-hidden');
    const headers = within(table).getAllByRole('columnheader');
    expect(headers).toHaveLength(9);
    for (const header of headers) {
      expect(header).toHaveAttribute('scope', 'col');
    }
    expect(table.querySelector('[scope="row"]')).toBeNull();
  });

  describe('design system styling', () => {
    it('renders the loading state as an sf-empty line under an sf-page-header', () => {
      mockedListInspectableElements.mockReturnValue(new Promise(() => {}));

      renderPage();

      expect(screen.getByTestId('community-elements-list-loading')).toHaveClass('sf-empty');
      expect(screen.getByRole('heading', { level: 1 }).parentElement).toHaveClass('sf-page-header');
    });

    it('renders the empty state as an sf-empty line under an sf-page-header', async () => {
      mockedListInspectableElements.mockResolvedValue([]);

      renderPage();

      expect(await screen.findByTestId('community-elements-list-empty')).toHaveClass('sf-empty');
      expect(screen.getByRole('heading', { level: 1 }).parentElement).toHaveClass('sf-page-header');
    });

    it('renders the error state as an sf-empty line under an sf-page-header', async () => {
      mockedListInspectableElements.mockRejectedValue(new ApiError(0));

      renderPage();

      expect(await screen.findByTestId('community-elements-list-error')).toHaveClass('sf-empty');
      expect(screen.getByRole('heading', { level: 1 }).parentElement).toHaveClass('sf-page-header');
    });

    it('renders the create link as the primary action in the page header', async () => {
      mockedListInspectableElements.mockResolvedValue([elementA]);

      renderPage();

      const create = await screen.findByTestId('community-elements-list-create-link');
      expect(create).toHaveClass('sf-btn', 'sf-btn-primary');
      expect(create.parentElement).toHaveClass('sf-page-header');
    });

    it('wraps the table, shows codes and dates as data, and renders row links as secondary buttons', async () => {
      mockedListInspectableElements.mockResolvedValue([elementA, elementB]);

      renderPage();

      const table = await screen.findByRole('table');
      expect(table.parentElement).toHaveClass('sf-table-wrap');

      const row = screen.getByTestId(`community-elements-list-row-${elementA.id}`);
      for (const value of [elementA.serialNumber as string, elementA.installedAt, elementA.code]) {
        expect(within(row).getByText(value)).toHaveClass('sf-data');
      }
      // A missing serial number leaves its cell plain, not an empty data cell.
      const rowB = screen.getByTestId(`community-elements-list-row-${elementB.id}`);
      expect(rowB.querySelectorAll('td.sf-data')).toHaveLength(2);

      const edit = screen.getByTestId(`community-elements-list-edit-${elementA.id}`);
      const print = screen.getByTestId(`community-elements-list-print-${elementA.id}`);
      const history = screen.getByTestId(`community-elements-list-history-${elementA.id}`);
      for (const link of [edit, print, history]) {
        expect(link).toHaveClass('sf-btn');
        expect(link).not.toHaveClass('sf-btn-primary');
        expect(link.parentElement).toHaveClass('sf-actions');
      }
    });

    it('renders the state as a badge: success when active, neutral when decommissioned', async () => {
      mockedListInspectableElements.mockResolvedValue([elementA, elementB]);

      renderPage();

      const stateA = await screen.findByTestId(`community-elements-list-state-${elementA.id}`);
      const stateB = screen.getByTestId(`community-elements-list-state-${elementB.id}`);
      expect(stateA).toHaveClass('sf-badge', 'sf-badge-success');
      expect(stateB).toHaveClass('sf-badge');
      expect(stateB).not.toHaveClass('sf-badge-success');
    });
  });
});
