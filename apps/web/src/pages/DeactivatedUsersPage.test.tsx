import { render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../api/client';
import * as usersApi from '../api/users';
import { expectAlertFollowsLanguage } from '../test/expect-alert-follows-language';
import { pressControl } from '../test/press-control';
import { DeactivatedUsersPage } from './DeactivatedUsersPage';

vi.mock('../api/users');

const mockedList = vi.mocked(usersApi.listDeactivatedUsers);
const mockedErase = vi.mocked(usersApi.eraseUserData);

const ana = {
  id: 'user-1',
  email: 'ana@example.com',
  fullName: 'Ana Garcia',
  role: 'MAINTENANCE_TECHNICIAN' as const,
  deactivatedAt: '2026-01-15T09:30:00.000Z',
};
const pau = {
  id: 'user-2',
  email: 'pau@example.com',
  fullName: 'Pau Serra',
  role: 'MANAGER' as const,
  deactivatedAt: '2026-02-20T09:30:00.000Z',
};

function renderPage() {
  return render(
    <MemoryRouter>
      <DeactivatedUsersPage />
    </MemoryRouter>,
  );
}

async function openDialogFor(id: string) {
  pressControl(await screen.findByTestId(`deactivated-users-erase-${id}`));
  return screen.findByRole('dialog');
}

async function confirmErasureOf(id: string) {
  const dialog = await openDialogFor(id);
  pressControl(within(dialog).getByRole('button', { name: 'Erase personal data' }));
}

describe('DeactivatedUsersPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockedList.mockResolvedValue([ana, pau]);
    mockedErase.mockResolvedValue(undefined);
  });

  it('shows a loading state while the request is in flight', () => {
    mockedList.mockReturnValue(new Promise(() => {}));

    renderPage();

    expect(screen.getByTestId('deactivated-users-loading')).toBeInTheDocument();
  });

  it('shows an empty state', async () => {
    mockedList.mockResolvedValue([]);

    renderPage();

    expect(await screen.findByTestId('deactivated-users-empty')).toBeInTheDocument();
  });

  it('shows an error state when the request fails', async () => {
    mockedList.mockRejectedValue(new ApiError(0));

    renderPage();

    expect(await screen.findByTestId('deactivated-users-error')).toBeInTheDocument();
  });

  it('shows name, email, translated role and deactivation date of each user', async () => {
    renderPage();

    const row = await screen.findByTestId('deactivated-users-row-user-1');
    expect(row).toHaveTextContent('Ana Garcia');
    expect(row).toHaveTextContent('ana@example.com');
    expect(row).toHaveTextContent('Maintenance technician');
    expect(row).toHaveTextContent('Jan 15, 2026');
  });

  it('asks for confirmation, naming the user and that it cannot be undone, and erases nothing on cancel', async () => {
    renderPage();

    const dialog = await openDialogFor('user-1');
    expect(dialog).toHaveTextContent('ana@example.com');
    expect(dialog).toHaveTextContent('This cannot be undone.');
    pressControl(within(dialog).getByRole('button', { name: 'Cancel' }));

    expect(mockedErase).not.toHaveBeenCalled();
    expect(screen.getByTestId('deactivated-users-row-user-1')).toBeInTheDocument();
  });

  it('erases the confirmed user, removes only that row and moves focus to the heading', async () => {
    renderPage();

    await confirmErasureOf('user-1');

    await waitFor(() =>
      expect(screen.queryByTestId('deactivated-users-row-user-1')).not.toBeInTheDocument(),
    );
    expect(mockedErase).toHaveBeenCalledExactlyOnceWith('user-1');
    expect(screen.getByTestId('deactivated-users-row-user-2')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toHaveFocus());
  });

  it('disables only that row while its erasure runs', async () => {
    mockedErase.mockReturnValue(new Promise(() => {}));
    renderPage();

    await confirmErasureOf('user-1');

    await waitFor(() =>
      expect(screen.getByTestId('deactivated-users-erase-user-1')).toBeDisabled(),
    );
    expect(screen.getByTestId('deactivated-users-erase-user-2')).toBeEnabled();
  });

  it('on a 404 says the data was already erased and removes the row', async () => {
    mockedErase.mockRejectedValue(new ApiError(404));
    renderPage();

    await confirmErasureOf('user-1');

    await screen.findByTestId('deactivated-users-action-error');
    await expectAlertFollowsLanguage(
      'deactivated-users-action-error',
      'users.deactivated.notFound',
    );
    expect(screen.queryByTestId('deactivated-users-row-user-1')).not.toBeInTheDocument();
  });

  it('on any other failure shows the error, keeps the row and enables it again', async () => {
    mockedErase.mockRejectedValue(new ApiError(500));
    renderPage();

    await confirmErasureOf('user-1');

    expect(await screen.findByTestId('deactivated-users-action-error')).toHaveTextContent(
      'Something went wrong. Please try again.',
    );
    expect(screen.getByTestId('deactivated-users-erase-user-1')).toBeEnabled();
  });
});
