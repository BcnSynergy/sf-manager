import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import i18n from '../i18n';
import { expectAlertFollowsLanguage } from '../test/expect-alert-follows-language';
import { ApiError } from '../api/client';
import { pressControl } from '../test/press-control';
import * as communityApi from '../api/community';
import { CommunitiesListPage } from './CommunitiesListPage';

vi.mock('../api/community');

const mockedListCommunities = vi.mocked(communityApi.listCommunities);
const mockedSoftDeleteCommunity = vi.mocked(communityApi.softDeleteCommunity);

const communityA = {
  id: 'community-1',
  name: 'Sunset Towers',
  address: '123 Main St',
  locale: 'en' as const,
};
const communityB = {
  id: 'community-2',
  name: 'Riverside Court',
  address: '45 River Rd',
  locale: 'es' as const,
};

function renderPage() {
  return render(
    <MemoryRouter>
      <CommunitiesListPage />
    </MemoryRouter>,
  );
}

describe('CommunitiesListPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('shows a loading state while the list request is in flight', () => {
    mockedListCommunities.mockReturnValue(new Promise(() => {}));

    renderPage();

    expect(screen.getByTestId('communities-list-loading')).toBeInTheDocument();
  });

  it('shows an empty state when no active communities exist', async () => {
    mockedListCommunities.mockResolvedValue([]);

    renderPage();

    expect(await screen.findByTestId('communities-list-empty')).toBeInTheDocument();
  });

  it('renders no table and no caption in the empty state', async () => {
    mockedListCommunities.mockResolvedValue([]);

    const { container } = renderPage();

    await screen.findByTestId('communities-list-empty');
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(container.querySelector('caption')).toBeNull();
  });

  it('shows an error state (not blank or loading) when the list request fails', async () => {
    mockedListCommunities.mockRejectedValue(new ApiError(0));

    renderPage();

    expect(await screen.findByTestId('communities-list-error')).toBeInTheDocument();
    expect(screen.queryByTestId('communities-list-loading')).not.toBeInTheDocument();
  });

  it('renders each active community row with name, address, and locale label', async () => {
    mockedListCommunities.mockResolvedValue([communityA, communityB]);

    renderPage();

    const row = await screen.findByTestId(`communities-list-row-${communityB.id}`);
    expect(row).toHaveTextContent(communityB.name);
    expect(row).toHaveTextContent(communityB.address);
    // communityB.locale is 'es' — asserts the translated label renders, not
    // the raw enum value (spec "Enum Value Label Mapping").
    expect(row).toHaveTextContent('Spanish');
    expect(row).not.toHaveTextContent(communityB.locale);
  });

  it('never shows a soft-deleted community (list already excludes it)', async () => {
    mockedListCommunities.mockResolvedValue([communityA]);

    renderPage();

    await screen.findByTestId(`communities-list-row-${communityA.id}`);

    expect(screen.queryByTestId(`communities-list-row-${communityB.id}`)).not.toBeInTheDocument();
  });

  it('shows a "New community" link pointing to /communities/new', async () => {
    mockedListCommunities.mockResolvedValue([communityA]);

    renderPage();

    const link = await screen.findByTestId('communities-list-create-link');
    expect(link).toHaveAttribute('href', '/communities/new');
  });

  it('shows a "View" link per row pointing to /communities/:id', async () => {
    mockedListCommunities.mockResolvedValue([communityA]);

    renderPage();

    const link = await screen.findByTestId(`communities-list-view-${communityA.id}`);
    expect(link).toHaveAttribute('href', `/communities/${communityA.id}`);
  });

  it('shows an "Edit" link per row pointing to /communities/:id/edit', async () => {
    mockedListCommunities.mockResolvedValue([communityA]);

    renderPage();

    const link = await screen.findByTestId(`communities-list-edit-${communityA.id}`);
    expect(link).toHaveAttribute('href', `/communities/${communityA.id}/edit`);
  });

  it('requires confirmation before calling softDeleteCommunity', async () => {
    mockedListCommunities.mockResolvedValue([communityA]);

    renderPage();

    fireEvent.click(await screen.findByTestId(`communities-list-delete-${communityA.id}`));

    expect(mockedSoftDeleteCommunity).not.toHaveBeenCalled();
    expect(screen.getByTestId('confirm-dialog')).toHaveAttribute('open');
  });

  it('deletes the community after confirmation and refetches the list, without a manual reload', async () => {
    mockedListCommunities
      .mockResolvedValueOnce([communityA, communityB])
      .mockResolvedValueOnce([communityB]);
    mockedSoftDeleteCommunity.mockResolvedValue(undefined);

    renderPage();

    pressControl(await screen.findByTestId(`communities-list-delete-${communityA.id}`));
    fireEvent.click(screen.getByTestId('confirm-dialog-confirm'));

    await waitFor(() => expect(mockedSoftDeleteCommunity).toHaveBeenCalledWith(communityA.id));
    await waitFor(() =>
      expect(screen.queryByTestId(`communities-list-row-${communityA.id}`)).not.toBeInTheDocument(),
    );
    expect(mockedListCommunities).toHaveBeenCalledTimes(2);
    // EN-299: the button that opened the dialog went with the row.
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toHaveFocus());
  });

  it('keeps focus on the heading when the refetch after a deletion fails', async () => {
    mockedListCommunities
      .mockResolvedValueOnce([communityA, communityB])
      .mockRejectedValueOnce(new ApiError(500));
    mockedSoftDeleteCommunity.mockResolvedValue(undefined);

    renderPage();

    pressControl(await screen.findByTestId(`communities-list-delete-${communityA.id}`));
    fireEvent.click(screen.getByTestId('confirm-dialog-confirm'));

    expect(await screen.findByTestId('communities-list-error')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toHaveFocus());
    // Still focusable in the error state; jsdom would keep focus without it.
    expect(screen.getByRole('heading', { level: 1 })).toHaveAttribute('tabindex', '-1');
  });

  // EN-306: a second press could leave a dialog open over a row that is gone.
  it('disables only the Delete button of the row whose request is running', async () => {
    let rejectRequest: (error: Error) => void = () => {};
    mockedListCommunities.mockResolvedValue([communityA, communityB]);
    mockedSoftDeleteCommunity.mockReturnValue(
      new Promise((_resolve, reject) => {
        rejectRequest = reject;
      }),
    );

    renderPage();

    const button = await screen.findByTestId(`communities-list-delete-${communityA.id}`);
    fireEvent.click(button);
    expect(button).toBeEnabled();
    fireEvent.click(screen.getByTestId('confirm-dialog-confirm'));

    await waitFor(() => expect(button).toBeDisabled());
    expect(screen.getByTestId(`communities-list-delete-${communityB.id}`)).toBeEnabled();

    rejectRequest(new ApiError(500));
    expect(await screen.findByTestId('communities-list-action-error')).toBeInTheDocument();
    await waitFor(() => expect(button).toBeEnabled());
  });

  it('keeps a Delete button disabled until its own request and the refetch end, whatever other rows do', async () => {
    const finish: Record<string, () => void> = {};
    let finishRefetch: () => void = () => {};
    mockedListCommunities.mockResolvedValueOnce([communityA, communityB]).mockReturnValueOnce(
      new Promise((resolve) => {
        finishRefetch = () => resolve([communityA]);
      }),
    );
    mockedSoftDeleteCommunity.mockImplementation(
      (id) =>
        new Promise((resolve) => {
          finish[id] = () => resolve(undefined);
        }),
    );

    renderPage();

    const first = await screen.findByTestId(`communities-list-delete-${communityA.id}`);
    const second = screen.getByTestId(`communities-list-delete-${communityB.id}`);
    fireEvent.click(first);
    fireEvent.click(screen.getByTestId('confirm-dialog-confirm'));
    fireEvent.click(second);
    fireEvent.click(screen.getByTestId('confirm-dialog-confirm'));
    await waitFor(() => expect(second).toBeDisabled());
    expect(first).toBeDisabled();

    finish[communityB.id]();
    await waitFor(() => expect(mockedListCommunities).toHaveBeenCalledTimes(2));
    expect(second).toBeDisabled();

    finishRefetch();
    await waitFor(() =>
      expect(screen.queryByTestId(`communities-list-row-${communityB.id}`)).not.toBeInTheDocument(),
    );
    expect(first).toBeDisabled();
  });

  // EN-308: each refetch is read by the server at its own moment, so an older
  // one that arrives last must not replace what a newer one already showed.
  describe('overlapping refetches', () => {
    async function deleteBothRows() {
      const refetches: {
        resolve: (rows: communityApi.Community[]) => void;
        reject: (error: Error) => void;
      }[] = [];
      mockedListCommunities
        .mockResolvedValueOnce([communityA, communityB])
        .mockImplementation(
          () => new Promise((resolve, reject) => refetches.push({ resolve, reject })),
        );
      mockedSoftDeleteCommunity.mockResolvedValue(undefined);

      renderPage();

      await screen.findByTestId(`communities-list-row-${communityA.id}`);
      for (const [index, row] of [communityA, communityB].entries()) {
        fireEvent.click(screen.getByTestId(`communities-list-delete-${row.id}`));
        fireEvent.click(screen.getByTestId('confirm-dialog-confirm'));
        await waitFor(() => expect(refetches).toHaveLength(index + 1));
      }
      return refetches;
    }

    it('does not bring back a deleted row when the older refetch arrives last', async () => {
      const refetches = await deleteBothRows();

      await act(async () => refetches[1].resolve([]));
      expect(screen.getByTestId('communities-list-empty')).toBeInTheDocument();
      await act(async () => refetches[0].resolve([communityB]));

      expect(screen.queryByTestId(`communities-list-row-${communityB.id}`)).not.toBeInTheDocument();
      expect(screen.getByTestId('communities-list-empty')).toBeInTheDocument();
    });

    it('keeps the list when the older refetch fails last', async () => {
      const refetches = await deleteBothRows();

      await act(async () => refetches[1].resolve([]));
      await act(async () => refetches[0].reject(new ApiError(500)));

      expect(screen.queryByTestId('communities-list-error')).not.toBeInTheDocument();
      expect(screen.getByTestId('communities-list-empty')).toBeInTheDocument();
    });

    it('keeps the error of the newer refetch when the older one succeeds last', async () => {
      const refetches = await deleteBothRows();

      await act(async () => refetches[1].reject(new ApiError(500)));
      await act(async () => refetches[0].resolve([communityB]));

      expect(screen.getByTestId('communities-list-error')).toBeInTheDocument();
    });

    it('does not bring back the row of a community that no longer exists', async () => {
      let resolveRefetch: (rows: communityApi.Community[]) => void = () => {};
      mockedListCommunities.mockResolvedValueOnce([communityA, communityB]).mockReturnValueOnce(
        new Promise((resolve) => {
          resolveRefetch = resolve;
        }),
      );
      mockedSoftDeleteCommunity
        .mockResolvedValueOnce(undefined)
        .mockRejectedValueOnce(new ApiError(404));

      renderPage();

      fireEvent.click(await screen.findByTestId(`communities-list-delete-${communityA.id}`));
      fireEvent.click(screen.getByTestId('confirm-dialog-confirm'));
      await waitFor(() => expect(mockedListCommunities).toHaveBeenCalledTimes(2));
      fireEvent.click(screen.getByTestId(`communities-list-delete-${communityB.id}`));
      fireEvent.click(screen.getByTestId('confirm-dialog-confirm'));
      await screen.findByTestId('communities-list-action-error');

      // Read by the server before the other admin deleted the second one.
      await act(async () => resolveRefetch([communityB]));

      expect(screen.getByTestId('communities-list-empty')).toBeInTheDocument();
    });

    it('shows the older refetch while the newer one has not arrived', async () => {
      const refetches = await deleteBothRows();

      await act(async () => refetches[0].resolve([communityB]));

      expect(screen.queryByTestId(`communities-list-row-${communityA.id}`)).not.toBeInTheDocument();
      expect(screen.getByTestId(`communities-list-delete-${communityB.id}`)).toBeDisabled();
    });
  });

  it('does not delete when the confirmation dialog is cancelled', async () => {
    mockedListCommunities.mockResolvedValue([communityA]);

    renderPage();

    fireEvent.click(await screen.findByTestId(`communities-list-delete-${communityA.id}`));
    fireEvent.click(screen.getByTestId('confirm-dialog-cancel'));

    expect(mockedSoftDeleteCommunity).not.toHaveBeenCalled();
    expect(screen.getByTestId(`communities-list-row-${communityA.id}`)).toBeInTheDocument();
  });

  it('shows a mapped message (not English server prose) when deletion fails', async () => {
    mockedListCommunities.mockResolvedValue([communityA]);
    mockedSoftDeleteCommunity.mockRejectedValue(new ApiError(409, 'COMMUNITY_HAS_ACTIVE_ELEMENTS'));

    renderPage();

    pressControl(await screen.findByTestId(`communities-list-delete-${communityA.id}`));
    fireEvent.click(screen.getByTestId('confirm-dialog-confirm'));

    expect(await screen.findByTestId('communities-list-action-error')).toHaveTextContent(
      'This community still has active inspectable elements. Remove them first.',
    );
    expect(screen.getByTestId(`communities-list-row-${communityA.id}`)).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1 })).not.toHaveFocus();
    await waitFor(() =>
      expect(screen.getByTestId(`communities-list-delete-${communityA.id}`)).toHaveFocus(),
    );
  });

  // EN-297: a 404 means another admin already deleted it, so its row goes too.
  // No refetch: if it failed, the error page would replace the message.
  it('drops only the row of a community that no longer exists and keeps the message', async () => {
    mockedListCommunities.mockResolvedValue([communityA, communityB]);
    mockedSoftDeleteCommunity.mockRejectedValue(new ApiError(404));

    renderPage();

    pressControl(await screen.findByTestId(`communities-list-delete-${communityA.id}`));
    fireEvent.click(screen.getByTestId('confirm-dialog-confirm'));

    expect(await screen.findByTestId('communities-list-action-error')).toHaveTextContent(
      'This community no longer exists.',
    );
    expect(screen.queryByTestId(`communities-list-row-${communityA.id}`)).not.toBeInTheDocument();
    expect(screen.getByTestId(`communities-list-row-${communityB.id}`)).toBeInTheDocument();
    expect(mockedListCommunities).toHaveBeenCalledTimes(1);
    // EN-299: the button that opened the dialog went with the row.
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toHaveFocus());
  });

  it('shows the message above the empty state when the missing community was the only one', async () => {
    mockedListCommunities.mockResolvedValue([communityA]);
    mockedSoftDeleteCommunity.mockRejectedValue(new ApiError(404));

    renderPage();

    fireEvent.click(await screen.findByTestId(`communities-list-delete-${communityA.id}`));
    fireEvent.click(screen.getByTestId('confirm-dialog-confirm'));

    expect(await screen.findByTestId('communities-list-empty')).toBeInTheDocument();
    expect(screen.getByTestId('communities-list-action-error')).toBeInTheDocument();
  });

  // EN-211: the alert stores the i18n key, so it follows a language switch.
  it('shows the deletion error in the new language after a language switch', async () => {
    mockedListCommunities.mockResolvedValue([communityA]);
    mockedSoftDeleteCommunity.mockRejectedValue(new ApiError(404));

    renderPage();

    fireEvent.click(await screen.findByTestId(`communities-list-delete-${communityA.id}`));
    fireEvent.click(screen.getByTestId('confirm-dialog-confirm'));
    await screen.findByTestId('communities-list-action-error');

    await expectAlertFollowsLanguage('communities-list-action-error', 'community.error.notFound');
  });

  it('names the table by its heading and scopes every column header', async () => {
    mockedListCommunities.mockResolvedValue([communityA]);

    renderPage();

    const table = await screen.findByRole('table', { name: i18n.t('community.list.title') });
    expect(table.querySelector('caption')).toHaveClass('visually-hidden');
    const headers = within(table).getAllByRole('columnheader');
    expect(headers).toHaveLength(4);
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
    mockedListCommunities.mockReturnValueOnce(new Promise(() => {}));
    const { unmount } = renderPage();
    expect(screen.getByTestId('communities-list-loading')).toHaveClass('sf-empty');
    expect(screen.getByRole('heading', { level: 1 }).closest('header')).toHaveClass(
      'sf-page-header',
    );
    unmount();

    mockedListCommunities.mockResolvedValueOnce([]);
    const empty = renderPage();
    expect(await screen.findByTestId('communities-list-empty')).toHaveClass('sf-empty');
    expect(screen.getByRole('heading', { level: 1 }).closest('header')).toHaveClass(
      'sf-page-header',
    );
    empty.unmount();

    mockedListCommunities.mockRejectedValueOnce(new ApiError(0));
    renderPage();
    expect(await screen.findByTestId('communities-list-error')).toHaveClass('sf-empty');
    expect(screen.getByRole('heading', { level: 1 }).closest('header')).toHaveClass(
      'sf-page-header',
    );
  });

  it('shows the create link as the primary button in the page header and wraps the table', async () => {
    mockedListCommunities.mockResolvedValue([communityA]);

    renderPage();

    const table = await screen.findByRole('table', { name: i18n.t('community.list.title') });
    expect(table.parentElement).toHaveClass('sf-table-wrap');
    const create = screen.getByTestId('communities-list-create-link');
    expect(create).toHaveClass('sf-btn', 'sf-btn-primary');
    expect(create.closest('header')).toHaveClass('sf-page-header');
  });

  it('shows the row actions as buttons: View and Edit secondary, Delete danger', async () => {
    mockedListCommunities.mockResolvedValue([communityA]);

    renderPage();

    for (const testId of [
      `communities-list-view-${communityA.id}`,
      `communities-list-edit-${communityA.id}`,
    ]) {
      const link = await screen.findByTestId(testId);
      expect(link.tagName).toBe('A');
      expect(link).toHaveClass('sf-btn');
      expect(link).not.toHaveClass('sf-btn-primary');
    }
    const remove = screen.getByTestId(`communities-list-delete-${communityA.id}`);
    expect(remove).toHaveClass('sf-btn', 'sf-btn-danger');
    expect(remove.parentElement).toHaveClass('sf-actions');
  });

  it('shows a failed deletion as a danger alert', async () => {
    mockedListCommunities.mockResolvedValue([communityA]);
    mockedSoftDeleteCommunity.mockRejectedValue(new ApiError(404));

    renderPage();

    fireEvent.click(await screen.findByTestId(`communities-list-delete-${communityA.id}`));
    fireEvent.click(screen.getByTestId('confirm-dialog-confirm'));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveClass('sf-alert', 'sf-alert-danger');
    expect(alert).toBe(screen.getByTestId('communities-list-action-error'));
    expect(alert.querySelector('p')?.textContent).toBe(i18n.t('community.error.notFound'));
  });
});
