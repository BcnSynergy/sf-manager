import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import i18n from '../i18n';
import { expectAlertFollowsLanguage } from '../test/expect-alert-follows-language';
import { ApiError } from '../api/client';
import { pressControl } from '../test/press-control';
import * as maintenanceCompanyApi from '../api/maintenance-company';
import * as usersApi from '../api/users';
import { useAuth } from '../auth/AuthProvider';
import { UsersListPage } from './UsersListPage';

vi.mock('../api/users');
vi.mock('../api/maintenance-company');
vi.mock('../auth/AuthProvider', async () => {
  const actual =
    await vi.importActual<typeof import('../auth/AuthProvider')>('../auth/AuthProvider');
  return { ...actual, useAuth: vi.fn() };
});

const mockedUseAuth = vi.mocked(useAuth);
const mockedListUsers = vi.mocked(usersApi.listUsers);
const mockedDeactivateUser = vi.mocked(usersApi.deactivateUser);
const mockedListMaintenanceCompanies = vi.mocked(maintenanceCompanyApi.listMaintenanceCompanies);

const admin = {
  id: 'admin-1',
  email: 'admin@sf-manager.example',
  fullName: 'Test User',
  role: 'SYSTEM_ADMIN' as const,
  maintenanceCompanyId: null,
  managerCapabilities: [],
};
const otherUser = {
  id: 'user-2',
  email: 'user2@sf-manager.example',
  fullName: 'Test User',
  role: 'MANAGER' as const,
  maintenanceCompanyId: null,
  managerCapabilities: [],
};
const technician = {
  id: 'user-3',
  email: 'tech@sf-manager.example',
  fullName: 'Test User',
  role: 'MAINTENANCE_TECHNICIAN' as const,
  maintenanceCompanyId: 'company-1',
  managerCapabilities: [],
};
const orphanedTechnician = {
  id: 'user-4',
  email: 'orphan@sf-manager.example',
  fullName: 'Test User',
  role: 'MAINTENANCE_TECHNICIAN' as const,
  maintenanceCompanyId: 'company-does-not-exist',
  managerCapabilities: [],
};
const grandfatheredTechnician = {
  id: 'user-5',
  email: 'grandfathered@sf-manager.example',
  fullName: 'Test User',
  role: 'MAINTENANCE_TECHNICIAN' as const,
  maintenanceCompanyId: null,
  managerCapabilities: [],
};

function renderPage() {
  return render(
    <MemoryRouter>
      <UsersListPage />
    </MemoryRouter>,
  );
}

describe('UsersListPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockedUseAuth.mockReturnValue({
      user: admin,
      isLoading: false,
      login: vi.fn(),
      logout: vi.fn(),
      sessionEnded: false,
      clearSessionEnded: vi.fn(),
      sessionUnavailable: false,
      retrySessionCheck: vi.fn(),
    });
    mockedListMaintenanceCompanies.mockResolvedValue([]);
  });

  it('shows a loading state while the list request is in flight', () => {
    mockedListUsers.mockReturnValue(new Promise(() => {}));

    renderPage();

    expect(screen.getByTestId('users-list-loading')).toBeInTheDocument();
  });

  it('shows an empty state when no active users exist', async () => {
    mockedListUsers.mockResolvedValue([]);

    renderPage();

    expect(await screen.findByTestId('users-list-empty')).toBeInTheDocument();
  });

  it('links to the deactivated users page', async () => {
    mockedListUsers.mockResolvedValue([admin]);

    renderPage();

    expect(await screen.findByTestId('users-list-deactivated-link')).toHaveAttribute(
      'href',
      '/users/deactivated',
    );
  });

  it('shows an error state (not blank or loading) when the list request fails', async () => {
    mockedListUsers.mockRejectedValue(new ApiError(0));

    renderPage();

    expect(await screen.findByTestId('users-list-error')).toBeInTheDocument();
    expect(screen.queryByTestId('users-list-loading')).not.toBeInTheDocument();
  });

  it('identifies each active user by email and role, without the internal id', async () => {
    mockedListUsers.mockResolvedValue([admin, otherUser]);

    renderPage();

    const row = await screen.findByTestId(`users-list-row-${otherUser.id}`);
    expect(row).not.toHaveTextContent(otherUser.id);
    expect(within(row).getAllByRole('cell')[0]).toHaveTextContent(otherUser.email);
    expect(screen.getAllByRole('columnheader').map((header) => header.textContent)).toEqual([
      'Email',
      'Role',
      'Maintenance company',
      'Actions',
    ]);
    expect(row).toHaveTextContent(otherUser.email);
    // otherUser.role is 'MANAGER' — asserts the translated label renders,
    // not the raw enum value (spec "Internationalization Coverage").
    expect(row).toHaveTextContent('Manager');
    expect(row).not.toHaveTextContent(otherUser.role);
  });

  it("renders a maintenance-role user's company name, resolved from the id->name map, never the raw id", async () => {
    mockedListUsers.mockResolvedValue([admin, technician]);
    mockedListMaintenanceCompanies.mockResolvedValue([
      { id: 'company-1', name: 'Acme Maintenance', taxId: 'A1', contactInfo: 'x' },
    ]);

    renderPage();

    const row = await screen.findByTestId(`users-list-row-${technician.id}`);
    expect(row).toHaveTextContent('Acme Maintenance');
    expect(row).not.toHaveTextContent(technician.maintenanceCompanyId);
  });

  it('renders maintenanceCompany.unknown for a maintenance-role user whose companyId does not resolve', async () => {
    mockedListUsers.mockResolvedValue([admin, orphanedTechnician]);
    mockedListMaintenanceCompanies.mockResolvedValue([
      { id: 'company-1', name: 'Acme Maintenance', taxId: 'A1', contactInfo: 'x' },
    ]);

    renderPage();

    const row = await screen.findByTestId(`users-list-row-${orphanedTechnician.id}`);
    expect(row).toHaveTextContent('Unknown maintenance company');
    expect(row).not.toHaveTextContent(orphanedTechnician.maintenanceCompanyId);
  });

  it('renders maintenanceCompany.unknown for a maintenance-role user with no company at all (grandfathered pre-migration row)', async () => {
    mockedListUsers.mockResolvedValue([admin, grandfatheredTechnician]);
    mockedListMaintenanceCompanies.mockResolvedValue([
      { id: 'company-1', name: 'Acme Maintenance', taxId: 'A1', contactInfo: 'x' },
    ]);

    renderPage();

    const row = await screen.findByTestId(`users-list-row-${grandfatheredTechnician.id}`);
    expect(row).toHaveTextContent('Unknown maintenance company');
  });

  it('renders no company text for a non-maintenance-role user', async () => {
    mockedListUsers.mockResolvedValue([admin, otherUser]);

    renderPage();

    const row = await screen.findByTestId(`users-list-row-${otherUser.id}`);
    expect(row).not.toHaveTextContent('Unknown maintenance company');
  });

  it("hides the deactivate action on the current admin's own row, shows it on others", async () => {
    mockedListUsers.mockResolvedValue([admin, otherUser]);

    renderPage();

    await screen.findByTestId(`users-list-row-${admin.id}`);

    expect(screen.queryByTestId(`users-list-deactivate-${admin.id}`)).not.toBeInTheDocument();
    expect(screen.getByTestId(`users-list-deactivate-${otherUser.id}`)).toBeInTheDocument();
  });

  it('requires confirmation before calling deactivateUser', async () => {
    mockedListUsers.mockResolvedValue([admin, otherUser]);

    renderPage();

    fireEvent.click(await screen.findByTestId(`users-list-deactivate-${otherUser.id}`));

    expect(mockedDeactivateUser).not.toHaveBeenCalled();
    expect(screen.getByTestId('confirm-dialog')).toHaveAttribute('open');
  });

  it('deactivates the user after confirmation and refetches the list', async () => {
    mockedListUsers.mockResolvedValueOnce([admin, otherUser]).mockResolvedValueOnce([admin]);
    mockedDeactivateUser.mockResolvedValue(undefined);

    renderPage();

    pressControl(await screen.findByTestId(`users-list-deactivate-${otherUser.id}`));
    fireEvent.click(screen.getByTestId('confirm-dialog-confirm'));

    await waitFor(() => expect(mockedDeactivateUser).toHaveBeenCalledWith(otherUser.id));
    await waitFor(() =>
      expect(screen.queryByTestId(`users-list-row-${otherUser.id}`)).not.toBeInTheDocument(),
    );
    expect(mockedListUsers).toHaveBeenCalledTimes(2);
    // EN-299: the button that opened the dialog went with the row.
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toHaveFocus());
  });

  it('keeps focus on the heading when the refetch after a deactivation fails', async () => {
    mockedListUsers
      .mockResolvedValueOnce([admin, otherUser])
      .mockRejectedValueOnce(new ApiError(500));
    mockedDeactivateUser.mockResolvedValue(undefined);

    renderPage();

    pressControl(await screen.findByTestId(`users-list-deactivate-${otherUser.id}`));
    fireEvent.click(screen.getByTestId('confirm-dialog-confirm'));

    expect(await screen.findByTestId('users-list-error')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toHaveFocus());
    // Still focusable in the error state; jsdom would keep focus without it.
    expect(screen.getByRole('heading', { level: 1 })).toHaveAttribute('tabindex', '-1');
  });

  // EN-308: each refetch is read by the server at its own moment, so an older
  // one that arrives last must not replace what a newer one already showed.
  describe('overlapping refetches', () => {
    async function deactivateBothRows() {
      const refetches: {
        resolve: (rows: usersApi.User[]) => void;
        reject: (error: Error) => void;
      }[] = [];
      mockedListUsers
        .mockResolvedValueOnce([otherUser, technician])
        .mockImplementation(
          () => new Promise((resolve, reject) => refetches.push({ resolve, reject })),
        );
      mockedDeactivateUser.mockResolvedValue(undefined);

      renderPage();

      await screen.findByTestId(`users-list-row-${otherUser.id}`);
      for (const [index, row] of [otherUser, technician].entries()) {
        fireEvent.click(screen.getByTestId(`users-list-deactivate-${row.id}`));
        fireEvent.click(screen.getByTestId('confirm-dialog-confirm'));
        await waitFor(() => expect(refetches).toHaveLength(index + 1));
      }
      return refetches;
    }

    it('does not bring back a deactivated row when the older refetch arrives last', async () => {
      const refetches = await deactivateBothRows();

      await act(async () => refetches[1].resolve([]));
      expect(screen.getByTestId('users-list-empty')).toBeInTheDocument();
      await act(async () => refetches[0].resolve([technician]));

      expect(screen.queryByTestId(`users-list-row-${technician.id}`)).not.toBeInTheDocument();
      expect(screen.getByTestId('users-list-empty')).toBeInTheDocument();
    });

    it('keeps the list when the older refetch fails last', async () => {
      const refetches = await deactivateBothRows();

      await act(async () => refetches[1].resolve([]));
      await act(async () => refetches[0].reject(new ApiError(500)));

      expect(screen.queryByTestId('users-list-error')).not.toBeInTheDocument();
      expect(screen.getByTestId('users-list-empty')).toBeInTheDocument();
    });

    it('keeps the error of the newer refetch when the older one succeeds last', async () => {
      const refetches = await deactivateBothRows();

      await act(async () => refetches[1].reject(new ApiError(500)));
      await act(async () => refetches[0].resolve([technician]));

      expect(screen.getByTestId('users-list-error')).toBeInTheDocument();
    });

    it('does not bring back the row of a user that no longer exists', async () => {
      let resolveRefetch: (rows: usersApi.User[]) => void = () => {};
      mockedListUsers.mockResolvedValueOnce([otherUser, technician]).mockReturnValueOnce(
        new Promise((resolve) => {
          resolveRefetch = resolve;
        }),
      );
      mockedDeactivateUser
        .mockResolvedValueOnce(undefined)
        .mockRejectedValueOnce(new ApiError(404));

      renderPage();

      fireEvent.click(await screen.findByTestId(`users-list-deactivate-${otherUser.id}`));
      fireEvent.click(screen.getByTestId('confirm-dialog-confirm'));
      await waitFor(() => expect(mockedListUsers).toHaveBeenCalledTimes(2));
      fireEvent.click(screen.getByTestId(`users-list-deactivate-${technician.id}`));
      fireEvent.click(screen.getByTestId('confirm-dialog-confirm'));
      await screen.findByTestId('users-list-action-error');

      // Read by the server before the other admin deactivated the second one.
      await act(async () => resolveRefetch([technician]));

      expect(screen.getByTestId('users-list-empty')).toBeInTheDocument();
    });

    it('shows the older refetch while the newer one has not arrived', async () => {
      const refetches = await deactivateBothRows();

      await act(async () => refetches[0].resolve([technician]));

      expect(screen.queryByTestId(`users-list-row-${otherUser.id}`)).not.toBeInTheDocument();
      expect(screen.getByTestId(`users-list-deactivate-${technician.id}`)).toBeDisabled();
    });
  });

  // EN-309: another admin deactivated the user after this list was loaded.
  it('drops only the row of a user that no longer exists and keeps the message', async () => {
    mockedListUsers.mockResolvedValue([otherUser, technician]);
    mockedDeactivateUser.mockRejectedValue(new ApiError(404));

    renderPage();

    pressControl(await screen.findByTestId(`users-list-deactivate-${otherUser.id}`));
    fireEvent.click(screen.getByTestId('confirm-dialog-confirm'));

    expect(await screen.findByTestId('users-list-action-error')).toHaveTextContent(
      'This user no longer exists.',
    );
    expect(screen.queryByTestId(`users-list-row-${otherUser.id}`)).not.toBeInTheDocument();
    expect(screen.getByTestId(`users-list-row-${technician.id}`)).toBeInTheDocument();
    expect(mockedListUsers).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toHaveFocus());
  });

  // EN-306: a second press could leave a dialog open over a row that is gone.
  it('disables only the Deactivate button of the row whose request is running', async () => {
    let rejectRequest: (error: Error) => void = () => {};
    mockedListUsers.mockResolvedValue([otherUser, technician]);
    mockedDeactivateUser.mockReturnValue(
      new Promise((_resolve, reject) => {
        rejectRequest = reject;
      }),
    );

    renderPage();

    const button = await screen.findByTestId(`users-list-deactivate-${otherUser.id}`);
    fireEvent.click(button);
    expect(button).toBeEnabled();
    fireEvent.click(screen.getByTestId('confirm-dialog-confirm'));

    await waitFor(() => expect(button).toBeDisabled());
    expect(screen.getByTestId(`users-list-deactivate-${technician.id}`)).toBeEnabled();

    rejectRequest(new ApiError(500));
    expect(await screen.findByTestId('users-list-action-error')).toBeInTheDocument();
    await waitFor(() => expect(button).toBeEnabled());
  });

  it('keeps a Deactivate button disabled until its own request and the refetch end, whatever other rows do', async () => {
    const finish: Record<string, () => void> = {};
    let finishRefetch: () => void = () => {};
    mockedListUsers.mockResolvedValueOnce([otherUser, technician]).mockReturnValueOnce(
      new Promise((resolve) => {
        finishRefetch = () => resolve([otherUser]);
      }),
    );
    mockedDeactivateUser.mockImplementation(
      (id) =>
        new Promise((resolve) => {
          finish[id] = () => resolve(undefined);
        }),
    );

    renderPage();

    const first = await screen.findByTestId(`users-list-deactivate-${otherUser.id}`);
    const second = screen.getByTestId(`users-list-deactivate-${technician.id}`);
    fireEvent.click(first);
    fireEvent.click(screen.getByTestId('confirm-dialog-confirm'));
    fireEvent.click(second);
    fireEvent.click(screen.getByTestId('confirm-dialog-confirm'));
    await waitFor(() => expect(second).toBeDisabled());
    expect(first).toBeDisabled();

    finish[technician.id]();
    await waitFor(() => expect(mockedListUsers).toHaveBeenCalledTimes(2));
    expect(second).toBeDisabled();

    finishRefetch();
    await waitFor(() =>
      expect(screen.queryByTestId(`users-list-row-${technician.id}`)).not.toBeInTheDocument(),
    );
    expect(first).toBeDisabled();
  });

  it('does not deactivate when the confirmation dialog is cancelled', async () => {
    mockedListUsers.mockResolvedValue([admin, otherUser]);

    renderPage();

    fireEvent.click(await screen.findByTestId(`users-list-deactivate-${otherUser.id}`));
    fireEvent.click(screen.getByTestId('confirm-dialog-cancel'));

    expect(mockedDeactivateUser).not.toHaveBeenCalled();
    expect(screen.getByTestId(`users-list-row-${otherUser.id}`)).toBeInTheDocument();
  });

  it('shows a "New user" link pointing to /users/new', async () => {
    mockedListUsers.mockResolvedValue([admin]);

    renderPage();

    const link = await screen.findByTestId('users-list-create-link');
    expect(link).toHaveAttribute('href', '/users/new');
  });

  it('shows a per-row "Edit" link pointing to /users/:id/edit', async () => {
    mockedListUsers.mockResolvedValue([admin, otherUser]);

    renderPage();

    const link = await screen.findByTestId(`users-list-edit-${otherUser.id}`);
    expect(link).toHaveAttribute('href', `/users/${otherUser.id}/edit`);
  });

  it('shows a cause-specific message (mapped via error-messages, not English server prose) when deactivation fails', async () => {
    mockedListUsers.mockResolvedValue([admin, otherUser]);
    mockedDeactivateUser.mockRejectedValue(new ApiError(409, 'LAST_SYSTEM_ADMIN'));

    renderPage();

    fireEvent.click(await screen.findByTestId(`users-list-deactivate-${otherUser.id}`));
    fireEvent.click(screen.getByTestId('confirm-dialog-confirm'));

    expect(await screen.findByTestId('users-list-action-error')).toHaveTextContent(
      'The last system administrator cannot be removed.',
    );
    expect(screen.getByTestId(`users-list-row-${otherUser.id}`)).toBeInTheDocument();
  });

  // EN-211: the alert stores the i18n key, so it follows a language switch.
  it('shows the deactivation error in the new language after a language switch', async () => {
    mockedListUsers.mockResolvedValue([admin, otherUser]);
    mockedDeactivateUser.mockRejectedValue(new ApiError(409, 'LAST_SYSTEM_ADMIN'));

    renderPage();

    fireEvent.click(await screen.findByTestId(`users-list-deactivate-${otherUser.id}`));
    fireEvent.click(screen.getByTestId('confirm-dialog-confirm'));
    await screen.findByTestId('users-list-action-error');

    await expectAlertFollowsLanguage('users-list-action-error', 'users.error.lastSystemAdmin');
  });

  it('names the table by its heading and scopes every column header', async () => {
    mockedListUsers.mockResolvedValue([admin]);

    renderPage();

    const table = await screen.findByRole('table', { name: i18n.t('users.list.title') });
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
    mockedListUsers.mockReturnValueOnce(new Promise(() => {}));
    const { unmount } = renderPage();
    expect(screen.getByTestId('users-list-loading')).toHaveClass('sf-empty');
    expect(screen.getByRole('heading', { level: 1 }).closest('header')).toHaveClass(
      'sf-page-header',
    );
    unmount();

    mockedListUsers.mockResolvedValueOnce([]);
    const empty = renderPage();
    expect(await screen.findByTestId('users-list-empty')).toHaveClass('sf-empty');
    expect(screen.getByRole('heading', { level: 1 }).closest('header')).toHaveClass(
      'sf-page-header',
    );
    empty.unmount();

    mockedListUsers.mockRejectedValueOnce(new ApiError(0));
    renderPage();
    expect(await screen.findByTestId('users-list-error')).toHaveClass('sf-empty');
    expect(screen.getByRole('heading', { level: 1 }).closest('header')).toHaveClass(
      'sf-page-header',
    );
  });

  it('shows the create link as the primary button in the page header and wraps the table', async () => {
    mockedListUsers.mockResolvedValue([admin, otherUser]);

    renderPage();

    const table = await screen.findByRole('table', { name: i18n.t('users.list.title') });
    expect(table.parentElement).toHaveClass('sf-table-wrap');
    const create = screen.getByTestId('users-list-create-link');
    expect(create).toHaveClass('sf-btn', 'sf-btn-primary');
    expect(create.closest('header')).toHaveClass('sf-page-header');
  });

  it('shows the row actions as buttons: Edit secondary, Deactivate danger', async () => {
    mockedListUsers.mockResolvedValue([admin, otherUser]);

    renderPage();

    const edit = await screen.findByTestId(`users-list-edit-${otherUser.id}`);
    expect(edit.tagName).toBe('A');
    expect(edit).toHaveClass('sf-btn');
    expect(edit).not.toHaveClass('sf-btn-primary');
    expect(screen.getByTestId(`users-list-deactivate-${otherUser.id}`)).toHaveClass(
      'sf-btn',
      'sf-btn-danger',
    );
  });

  it('shows a failed deactivation as a danger alert', async () => {
    mockedListUsers.mockResolvedValue([admin, otherUser]);
    mockedDeactivateUser.mockRejectedValue(new ApiError(409, 'LAST_SYSTEM_ADMIN'));

    renderPage();

    fireEvent.click(await screen.findByTestId(`users-list-deactivate-${otherUser.id}`));
    fireEvent.click(screen.getByTestId('confirm-dialog-confirm'));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveClass('sf-alert', 'sf-alert-danger');
    expect(alert).toBe(screen.getByTestId('users-list-action-error'));
  });
});
