import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import i18n from '../i18n';
import { expectAlertFollowsLanguage } from '../test/expect-alert-follows-language';
import type { ManagerCapability } from '@sf-manager/validation';
import { ApiError } from '../api/client';
import { pressControl } from '../test/press-control';
import * as maintenanceCompanyApi from '../api/maintenance-company';
import * as usersApi from '../api/users';
import { useAuth } from '../auth/AuthProvider';
import { UserEditPage } from './UserEditPage';

vi.mock('../api/users');
vi.mock('../api/maintenance-company');
vi.mock('../auth/AuthProvider', async () => {
  const actual =
    await vi.importActual<typeof import('../auth/AuthProvider')>('../auth/AuthProvider');
  return { ...actual, useAuth: vi.fn() };
});

const mockedUseAuth = vi.mocked(useAuth);
const mockedListUsers = vi.mocked(usersApi.listUsers);
const mockedUpdateUser = vi.mocked(usersApi.updateUser);
const mockedListMaintenanceCompanies = vi.mocked(maintenanceCompanyApi.listMaintenanceCompanies);

const COMPANIES = [
  { id: 'company-1', name: 'Acme Maintenance', taxId: 'A1', contactInfo: 'x' },
  { id: 'company-2', name: 'Beta Repairs', taxId: 'B2', contactInfo: 'y' },
];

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
  fullName: 'Second User',
  role: 'MANAGER' as const,
  maintenanceCompanyId: null,
  managerCapabilities: [],
};
const grantedManager = {
  id: 'user-4',
  email: 'manager@sf-manager.example',
  fullName: 'Test User',
  role: 'MANAGER' as const,
  maintenanceCompanyId: null,
  managerCapabilities: ['VIEW_ALL_REVIEWS'] as ManagerCapability[],
};
const technician = {
  id: 'user-3',
  email: 'tech@sf-manager.example',
  fullName: 'Test User',
  role: 'MAINTENANCE_TECHNICIAN' as const,
  maintenanceCompanyId: 'company-1',
  managerCapabilities: [],
};

function renderPage(id: string) {
  return render(
    <MemoryRouter initialEntries={[`/users/${id}/edit`]}>
      <Routes>
        <Route path="/users/:id/edit" element={<UserEditPage />} />
        <Route path="/users" element={<div data-testid="users-list-sentinel" />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('UserEditPage', () => {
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
    mockedListMaintenanceCompanies.mockResolvedValue(COMPANIES);
  });

  it("prefills email, full name and role from the list, and does not present a password field, when editing another user's row", async () => {
    mockedListUsers.mockResolvedValue([admin, otherUser]);
    renderPage(otherUser.id);

    expect(await screen.findByTestId('user-edit-email')).toHaveValue(otherUser.email);
    expect(screen.getByTestId('user-edit-full-name')).toHaveValue('Second User');
    expect(screen.getByTestId('user-edit-role')).toHaveValue(otherUser.role);
    expect(screen.queryByTestId('user-edit-password')).not.toBeInTheDocument();
  });

  it("disables the role field when editing the admin's own row", async () => {
    mockedListUsers.mockResolvedValue([admin, otherUser]);
    renderPage(admin.id);

    expect(await screen.findByTestId('user-edit-role')).toBeDisabled();
  });

  it("leaves the role field enabled when editing another user's row", async () => {
    mockedListUsers.mockResolvedValue([admin, otherUser]);
    renderPage(otherUser.id);

    expect(await screen.findByTestId('user-edit-role')).not.toBeDisabled();
  });

  it('shows a not-found state when :id is absent from the list', async () => {
    mockedListUsers.mockResolvedValue([admin, otherUser]);
    renderPage('user-missing');

    expect(await screen.findByTestId('user-edit-not-found')).toBeInTheDocument();
    expect(screen.queryByTestId('user-edit-email')).not.toBeInTheDocument();
  });

  it('shows a network-error state, not not-found, when listUsers() itself rejects', async () => {
    mockedListUsers.mockRejectedValue(new ApiError(0));
    renderPage(otherUser.id);

    expect(await screen.findByTestId('user-edit-error-state')).toHaveTextContent(
      'Something went wrong. Please try again.',
    );
    expect(screen.queryByTestId('user-edit-not-found')).not.toBeInTheDocument();
    expect(screen.queryByTestId('user-edit-email')).not.toBeInTheDocument();
  });

  it('saves changes and navigates to the users list without a manual reload', async () => {
    mockedListUsers.mockResolvedValue([admin, otherUser]);
    mockedUpdateUser.mockResolvedValue({ ...otherUser, email: 'updated@sf-manager.example' });
    renderPage(otherUser.id);

    fireEvent.change(await screen.findByTestId('user-edit-email'), {
      target: { value: 'updated@sf-manager.example' },
    });
    fireEvent.click(screen.getByTestId('user-edit-submit'));

    await waitFor(() =>
      expect(mockedUpdateUser).toHaveBeenCalledWith(otherUser.id, {
        email: 'updated@sf-manager.example',
        fullName: otherUser.fullName,
        role: otherUser.role,
        managerCapabilities: [],
      }),
    );
    expect(await screen.findByTestId('users-list-sentinel')).toBeInTheDocument();
  });

  it('blocks submission client-side and shows a validation error for an invalid email', async () => {
    mockedListUsers.mockResolvedValue([admin, otherUser]);
    renderPage(otherUser.id);

    fireEvent.change(await screen.findByTestId('user-edit-email'), {
      target: { value: 'not-an-email' },
    });
    fireEvent.click(screen.getByTestId('user-edit-submit'));

    expect(await screen.findByTestId('user-edit-error')).toBeInTheDocument();
    expect(mockedUpdateUser).not.toHaveBeenCalled();
  });

  // EN-76: the handler clears the error and sets the same text again in
  // one tick; the alert must still be a new element so it is announced.
  it('announces the validation error again when the same invalid form is submitted again', async () => {
    mockedListUsers.mockResolvedValue([admin, otherUser]);
    renderPage(otherUser.id);

    fireEvent.change(await screen.findByTestId('user-edit-email'), {
      target: { value: 'not-an-email' },
    });
    fireEvent.click(screen.getByTestId('user-edit-submit'));

    const first = await screen.findByTestId('user-edit-error');
    fireEvent.click(screen.getByTestId('user-edit-submit'));

    const second = screen.getByTestId('user-edit-error');
    expect(second).toHaveTextContent(first.textContent ?? '');
    expect(second).not.toBe(first);
  });

  // EN-203: the alert stores the i18n key, so it follows a language switch.
  it('shows the validation error in the new language after a language switch', async () => {
    mockedListUsers.mockResolvedValue([admin, otherUser]);
    renderPage(otherUser.id);

    fireEvent.change(await screen.findByTestId('user-edit-email'), {
      target: { value: 'not-an-email' },
    });
    fireEvent.click(screen.getByTestId('user-edit-submit'));

    await screen.findByTestId('user-edit-error');

    await expectAlertFollowsLanguage('user-edit-error', 'users.edit.validationError');
  });

  it('shows a distinct last-admin-lockout message on a 409 LAST_SYSTEM_ADMIN response', async () => {
    mockedListUsers.mockResolvedValue([admin, otherUser]);
    mockedUpdateUser.mockRejectedValue(new ApiError(409, 'LAST_SYSTEM_ADMIN'));
    renderPage(otherUser.id);

    pressControl(await screen.findByTestId('user-edit-submit'));

    expect(await screen.findByTestId('user-edit-error')).toHaveTextContent(
      'The last system administrator cannot be removed.',
    );
    expect(screen.queryByTestId('users-list-sentinel')).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId('user-edit-submit')).toHaveFocus());
  });

  // EN-309: the message is shared with the users list.
  it('says the user no longer exists when saving one that was deactivated meanwhile', async () => {
    mockedListUsers.mockResolvedValue([admin, otherUser]);
    mockedUpdateUser.mockRejectedValue(new ApiError(404));
    renderPage(otherUser.id);

    fireEvent.change(await screen.findByTestId('user-edit-email'), {
      target: { value: 'new@example.com' },
    });
    fireEvent.click(screen.getByTestId('user-edit-submit'));

    expect(await screen.findByTestId('user-edit-error')).toHaveTextContent(
      'This user no longer exists.',
    );
    expect(screen.getByTestId('user-edit-email')).toHaveValue('new@example.com');
  });

  // EN-209: the alert stores the i18n key, so it follows a language switch.
  it('shows the API error in the new language after a language switch', async () => {
    mockedListUsers.mockResolvedValue([admin, otherUser]);
    mockedUpdateUser.mockRejectedValue(new ApiError(409, 'LAST_SYSTEM_ADMIN'));
    renderPage(otherUser.id);

    fireEvent.click(await screen.findByTestId('user-edit-submit'));

    await screen.findByTestId('user-edit-error');

    await expectAlertFollowsLanguage('user-edit-error', 'users.error.lastSystemAdmin');
  });

  it('shows a distinct concurrency-conflict message on a 409 TRANSACTION_CONFLICT response, without retrying', async () => {
    mockedListUsers.mockResolvedValue([admin, otherUser]);
    mockedUpdateUser.mockRejectedValue(new ApiError(409, 'TRANSACTION_CONFLICT'));
    renderPage(otherUser.id);

    fireEvent.click(await screen.findByTestId('user-edit-submit'));

    expect(await screen.findByTestId('user-edit-error')).toHaveTextContent(
      'Something changed while saving. Please try again.',
    );
    expect(mockedUpdateUser).toHaveBeenCalledTimes(1);
  });

  it('does not show the company selector when the row being edited has a non-maintenance role', async () => {
    mockedListUsers.mockResolvedValue([admin, otherUser]);
    renderPage(otherUser.id);

    await screen.findByTestId('user-edit-email');
    expect(screen.queryByTestId('user-edit-company')).not.toBeInTheDocument();
  });

  it('shows the company selector preselected to the current company for a maintenance-role user', async () => {
    mockedListUsers.mockResolvedValue([admin, technician]);
    renderPage(technician.id);

    const select = await screen.findByTestId('user-edit-company');
    expect(select).toBeRequired();
    expect(select).toHaveValue(technician.maintenanceCompanyId);
    expect(screen.getByText('Acme Maintenance')).toBeInTheDocument();
  });

  it('hides the company selector, and omits maintenanceCompanyId from the payload, when the role is changed away from maintenance', async () => {
    mockedListUsers.mockResolvedValue([admin, technician]);
    mockedUpdateUser.mockResolvedValue({
      ...technician,
      role: 'MANAGER',
      maintenanceCompanyId: null,
    });
    renderPage(technician.id);

    await screen.findByTestId('user-edit-company');
    fireEvent.change(screen.getByTestId('user-edit-role'), { target: { value: 'MANAGER' } });

    expect(screen.queryByTestId('user-edit-company')).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId('user-edit-submit'));

    await waitFor(() =>
      expect(mockedUpdateUser).toHaveBeenCalledWith(technician.id, {
        email: technician.email,
        fullName: technician.fullName,
        role: 'MANAGER',
        managerCapabilities: [],
      }),
    );
  });

  it('submits the selected maintenanceCompanyId for a maintenance-role user', async () => {
    mockedListUsers.mockResolvedValue([admin, technician]);
    mockedUpdateUser.mockResolvedValue({ ...technician, maintenanceCompanyId: 'company-2' });
    renderPage(technician.id);

    fireEvent.change(await screen.findByTestId('user-edit-company'), {
      target: { value: 'company-2' },
    });
    fireEvent.click(screen.getByTestId('user-edit-submit'));

    await waitFor(() =>
      expect(mockedUpdateUser).toHaveBeenCalledWith(technician.id, {
        email: technician.email,
        fullName: technician.fullName,
        role: technician.role,
        maintenanceCompanyId: 'company-2',
      }),
    );
  });

  it('sends only a changed full name along with the unchanged fields, trimmed', async () => {
    mockedListUsers.mockResolvedValue([admin, otherUser]);
    mockedUpdateUser.mockResolvedValue({ ...otherUser, fullName: 'Grace Hopper' });
    renderPage(otherUser.id);

    fireEvent.change(await screen.findByTestId('user-edit-full-name'), {
      target: { value: '  Grace Hopper  ' },
    });
    fireEvent.click(screen.getByTestId('user-edit-submit'));

    await waitFor(() =>
      expect(mockedUpdateUser).toHaveBeenCalledWith(otherUser.id, {
        email: otherUser.email,
        fullName: 'Grace Hopper',
        role: otherUser.role,
        managerCapabilities: [],
      }),
    );
    expect(await screen.findByTestId('users-list-sentinel')).toBeInTheDocument();
  });

  it('blocks submission and marks the full name field when the full name is cleared', async () => {
    mockedListUsers.mockResolvedValue([admin, otherUser]);
    renderPage(otherUser.id);

    fireEvent.change(await screen.findByTestId('user-edit-full-name'), {
      target: { value: '   ' },
    });
    fireEvent.click(screen.getByTestId('user-edit-submit'));

    expect(await screen.findByTestId('user-edit-error')).toHaveTextContent(
      'Fix the fields marked below.',
    );
    expect(screen.getByTestId('user-edit-full-name-error')).toHaveTextContent(
      'Enter a full name of up to 100 characters.',
    );
    expect(screen.getByTestId('user-edit-full-name')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.queryByTestId('user-edit-email-error')).not.toBeInTheDocument();
    expect(mockedUpdateUser).not.toHaveBeenCalled();
  });

  // user-admin-ui spec "The edit form marks each failing field" (EN-291).
  it('marks the email and the full name on their own fields, and clears only the edited one', async () => {
    mockedListUsers.mockResolvedValue([admin, otherUser]);
    renderPage(otherUser.id);

    fireEvent.change(await screen.findByTestId('user-edit-email'), {
      target: { value: 'not-an-email' },
    });
    fireEvent.change(screen.getByTestId('user-edit-full-name'), { target: { value: '' } });
    fireEvent.click(screen.getByTestId('user-edit-submit'));

    expect(await screen.findByTestId('user-edit-email-error')).toHaveTextContent(
      'Enter a valid email address.',
    );
    expect(screen.getByTestId('user-edit-email')).toHaveAttribute(
      'aria-describedby',
      'user-edit-email-error',
    );
    expect(screen.getByTestId('user-edit-full-name-error')).toBeInTheDocument();
    expect(screen.queryByTestId('user-edit-company-error')).not.toBeInTheDocument();
    expect(mockedUpdateUser).not.toHaveBeenCalled();

    fireEvent.change(screen.getByTestId('user-edit-email'), {
      target: { value: 'fixed@sf-manager.example' },
    });

    expect(screen.queryByTestId('user-edit-email-error')).not.toBeInTheDocument();
    expect(screen.getByTestId('user-edit-full-name-error')).toBeInTheDocument();
    expect(screen.getByTestId('user-edit-error')).toBeInTheDocument();

    fireEvent.change(screen.getByTestId('user-edit-full-name'), {
      target: { value: 'Second User' },
    });

    expect(screen.queryByTestId('user-edit-full-name-error')).not.toBeInTheDocument();
    expect(screen.queryByTestId('user-edit-error')).not.toBeInTheDocument();
  });

  it('marks a missing maintenance company, and clears it when the role leaves maintenance', async () => {
    mockedListUsers.mockResolvedValue([admin, otherUser]);
    renderPage(otherUser.id);

    fireEvent.change(await screen.findByTestId('user-edit-role'), {
      target: { value: 'MAINTENANCE_TECHNICIAN' },
    });
    fireEvent.click(screen.getByTestId('user-edit-submit'));

    expect(await screen.findByTestId('user-edit-company-error')).toHaveTextContent(
      'Select a maintenance company.',
    );
    expect(mockedUpdateUser).not.toHaveBeenCalled();

    fireEvent.change(screen.getByTestId('user-edit-role'), { target: { value: 'MANAGER' } });

    expect(screen.queryByTestId('user-edit-company-error')).not.toBeInTheDocument();
    expect(screen.queryByTestId('user-edit-error')).not.toBeInTheDocument();
  });

  it('shows a distinct message for a 400 MAINTENANCE_COMPANY_REQUIRED response', async () => {
    mockedListUsers.mockResolvedValue([admin, otherUser]);
    mockedUpdateUser.mockRejectedValue(new ApiError(400, 'MAINTENANCE_COMPANY_REQUIRED'));
    renderPage(otherUser.id);

    fireEvent.click(await screen.findByTestId('user-edit-submit'));

    expect(await screen.findByTestId('user-edit-error')).toHaveTextContent(
      'This role requires selecting a maintenance company.',
    );
  });

  it('shows a distinct message for a 400 MAINTENANCE_COMPANY_NOT_ALLOWED response', async () => {
    mockedListUsers.mockResolvedValue([admin, otherUser]);
    mockedUpdateUser.mockRejectedValue(new ApiError(400, 'MAINTENANCE_COMPANY_NOT_ALLOWED'));
    renderPage(otherUser.id);

    fireEvent.click(await screen.findByTestId('user-edit-submit'));

    expect(await screen.findByTestId('user-edit-error')).toHaveTextContent(
      'This role does not accept a maintenance company.',
    );
  });

  it('shows a distinct message for a 400 MAINTENANCE_COMPANY_NOT_FOUND response', async () => {
    mockedListUsers.mockResolvedValue([admin, technician]);
    mockedUpdateUser.mockRejectedValue(new ApiError(400, 'MAINTENANCE_COMPANY_NOT_FOUND'));
    renderPage(technician.id);

    fireEvent.click(await screen.findByTestId('user-edit-submit'));

    expect(await screen.findByTestId('user-edit-error')).toHaveTextContent(
      'The selected maintenance company no longer exists.',
    );
  });

  // review-history-manager-capability design.md Decision 7: the capability
  // toggle exists ONLY for the exact structural shape showCompanySelector
  // already uses for maintenanceCompanyId — role-conditional, prefilled from
  // listUsers() (no GET /users/:id), reset on a role change away, and always
  // submitted while the CURRENT role is MANAGER so a revoke arrives as `[]`
  // rather than as an absent field (Decision 6).
  it('does not render the capability toggle for a non-MANAGER row', async () => {
    mockedListUsers.mockResolvedValue([admin, technician]);
    renderPage(technician.id);

    await screen.findByTestId('user-edit-email');
    expect(screen.queryByTestId('user-edit-view-all-reviews')).not.toBeInTheDocument();
  });

  it('renders the capability toggle, unchecked, for an ungranted MANAGER row', async () => {
    mockedListUsers.mockResolvedValue([admin, otherUser]);
    renderPage(otherUser.id);

    expect(await screen.findByTestId('user-edit-view-all-reviews')).not.toBeChecked();
  });

  // review-schedule design.md Decision 12: the label names both surfaces the
  // capability gates, in every locale, never the raw enum.
  it.each([
    ['en', 'Can view every completed review and the review schedule of the installation'],
    [
      'es',
      'Puede ver todas las revisiones completadas y el calendario de revisiones de la instalación',
    ],
    [
      'ca',
      'Pot veure totes les revisions completades i el calendari de revisions de la instal·lació',
    ],
  ])(
    'labels the capability toggle for a MANAGER with the history-and-schedule text in %s',
    async (locale, label) => {
      await i18n.changeLanguage(locale);
      try {
        mockedListUsers.mockResolvedValue([admin, otherUser]);
        renderPage(otherUser.id);

        const toggle = await screen.findByTestId('user-edit-view-all-reviews');
        expect(screen.getByLabelText(label)).toBe(toggle);
        expect(screen.queryByText('VIEW_ALL_REVIEWS')).not.toBeInTheDocument();
        expect(screen.getAllByRole('checkbox')).toHaveLength(1);
      } finally {
        await i18n.changeLanguage('en');
      }
    },
  );

  it('renders the capability toggle, prefilled checked, for a granted MANAGER row', async () => {
    mockedListUsers.mockResolvedValue([admin, grantedManager]);
    renderPage(grantedManager.id);

    expect(await screen.findByTestId('user-edit-view-all-reviews')).toBeChecked();
  });

  it('hides the capability toggle, and omits it from the payload, when the role is changed away from MANAGER', async () => {
    mockedListUsers.mockResolvedValue([admin, grantedManager]);
    mockedUpdateUser.mockResolvedValue({
      ...grantedManager,
      role: 'SYSTEM_ADMIN',
      managerCapabilities: [],
    });
    renderPage(grantedManager.id);

    await screen.findByTestId('user-edit-view-all-reviews');
    fireEvent.change(screen.getByTestId('user-edit-role'), { target: { value: 'SYSTEM_ADMIN' } });

    expect(screen.queryByTestId('user-edit-view-all-reviews')).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId('user-edit-submit'));

    await waitFor(() =>
      expect(mockedUpdateUser).toHaveBeenCalledWith(grantedManager.id, {
        email: grantedManager.email,
        fullName: grantedManager.fullName,
        role: 'SYSTEM_ADMIN',
      }),
    );
  });

  it('submits managerCapabilities: ["VIEW_ALL_REVIEWS"] when the toggle is ticked', async () => {
    mockedListUsers.mockResolvedValue([admin, otherUser]);
    mockedUpdateUser.mockResolvedValue({ ...otherUser, managerCapabilities: ['VIEW_ALL_REVIEWS'] });
    renderPage(otherUser.id);

    fireEvent.click(await screen.findByTestId('user-edit-view-all-reviews'));
    fireEvent.click(screen.getByTestId('user-edit-submit'));

    await waitFor(() =>
      expect(mockedUpdateUser).toHaveBeenCalledWith(otherUser.id, {
        email: otherUser.email,
        fullName: otherUser.fullName,
        role: otherUser.role,
        managerCapabilities: ['VIEW_ALL_REVIEWS'],
      }),
    );
  });

  it('submits managerCapabilities: [] (an explicit revoke) when the toggle is unticked', async () => {
    mockedListUsers.mockResolvedValue([admin, grantedManager]);
    mockedUpdateUser.mockResolvedValue({ ...grantedManager, managerCapabilities: [] });
    renderPage(grantedManager.id);

    fireEvent.click(await screen.findByTestId('user-edit-view-all-reviews'));
    fireEvent.click(screen.getByTestId('user-edit-submit'));

    await waitFor(() =>
      expect(mockedUpdateUser).toHaveBeenCalledWith(grantedManager.id, {
        email: grantedManager.email,
        fullName: grantedManager.fullName,
        role: grantedManager.role,
        managerCapabilities: [],
      }),
    );
  });

  it('shows a distinct message for a 400 MANAGER_CAPABILITIES_NOT_ALLOWED response', async () => {
    mockedListUsers.mockResolvedValue([admin, otherUser]);
    mockedUpdateUser.mockRejectedValue(new ApiError(400, 'MANAGER_CAPABILITIES_NOT_ALLOWED'));
    renderPage(otherUser.id);

    fireEvent.click(await screen.findByTestId('user-edit-submit'));

    expect(await screen.findByTestId('user-edit-error')).toHaveTextContent(
      'This role does not accept manager capabilities.',
    );
  });

  describe('design system', () => {
    it('renders the loading, not-found and error states in empty-state boxes under a page header', async () => {
      mockedListUsers.mockReturnValue(new Promise(() => {}));
      const loading = renderPage(otherUser.id);
      expect(screen.getByTestId('user-edit-loading')).toHaveClass('sf-empty');
      expect(screen.getByRole('heading', { level: 1 }).parentElement).toHaveClass('sf-page-header');
      loading.unmount();

      mockedListUsers.mockResolvedValue([admin, otherUser]);
      const notFound = renderPage('user-missing');
      expect(await screen.findByTestId('user-edit-not-found')).toHaveClass('sf-empty');
      expect(screen.getByRole('heading', { level: 1 }).parentElement).toHaveClass('sf-page-header');
      notFound.unmount();

      mockedListUsers.mockRejectedValue(new ApiError(0));
      renderPage(otherUser.id);
      expect(await screen.findByTestId('user-edit-error-state')).toHaveClass('sf-empty');
      expect(screen.getByRole('heading', { level: 1 }).parentElement).toHaveClass('sf-page-header');
    });

    it('renders the form as field groups with the submit as the primary action', async () => {
      mockedListUsers.mockResolvedValue([admin, technician]);
      renderPage(technician.id);

      const submit = await screen.findByTestId('user-edit-submit');
      await screen.findByTestId('user-edit-company');
      expect(screen.getByRole('heading', { level: 1 }).parentElement).toHaveClass('sf-page-header');
      expect(submit.closest('form')).toHaveClass('sf-form');
      expect(submit).toHaveClass('sf-btn', 'sf-btn-primary');
      expect(submit.parentElement).toHaveClass('sf-actions');
      for (const field of ['email', 'role', 'company']) {
        const control = screen.getByTestId(`user-edit-${field}`);
        const group = control.parentElement;
        expect(group).toHaveClass('sf-field');
        expect(group?.querySelector(`label[for="${control.id}"]`)).not.toBeNull();
      }
    });

    it('renders the capability checkbox as a choice inside the capabilities field group', async () => {
      mockedListUsers.mockResolvedValue([admin, grantedManager]);
      renderPage(grantedManager.id);

      const checkbox = await screen.findByTestId('user-edit-view-all-reviews');
      expect(checkbox.parentElement).toHaveClass('sf-choice');
      expect(checkbox.parentElement?.tagName).toBe('LABEL');
      expect(checkbox.parentElement).toHaveAttribute('for', checkbox.id);
      expect(checkbox.closest('fieldset')).toHaveClass('sf-field');
    });

    it('shows the form error as a danger alert', async () => {
      mockedListUsers.mockResolvedValue([admin, otherUser]);
      mockedUpdateUser.mockRejectedValue(new ApiError(0));
      renderPage(otherUser.id);

      fireEvent.click(await screen.findByTestId('user-edit-submit'));

      const error = await screen.findByTestId('user-edit-error');
      expect(mockedUpdateUser).toHaveBeenCalled();
      expect(error).toHaveClass('sf-alert', 'sf-alert-danger');
      expect(error).toHaveAttribute('role', 'alert');
    });
  });
});
