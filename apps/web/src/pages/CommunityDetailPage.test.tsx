import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import '../i18n';
import { ApiError } from '../api/client';
import * as communityApi from '../api/community';
import * as usersApi from '../api/users';
import { pressControl } from '../test/press-control';
import { CommunityDetailPage } from './CommunityDetailPage';

vi.mock('../api/community');
vi.mock('../api/users');

const mockedListCommunities = vi.mocked(communityApi.listCommunities);
const mockedListRepresentatives = vi.mocked(communityApi.listRepresentatives);
const mockedListTechnicians = vi.mocked(communityApi.listTechnicians);
const mockedAddRepresentative = vi.mocked(communityApi.addRepresentative);
const mockedDeactivateRepresentative = vi.mocked(communityApi.deactivateRepresentative);
const mockedListUsers = vi.mocked(usersApi.listUsers);
const mockedListDeactivatedUsers = vi.mocked(usersApi.listDeactivatedUsers);

function makeUser(id: string, role: usersApi.User['role']): usersApi.User {
  return {
    id,
    email: `${id}@example.com`,
    fullName: `Test User ${id}`,
    role,
    maintenanceCompanyId: null,
    managerCapabilities: [],
  };
}

const deactivatedUser: usersApi.DeactivatedUser = {
  id: 'user-1',
  email: 'gone@example.com',
  fullName: 'Gone User',
  role: 'COMMUNITY_REPRESENTATIVE',
  deactivatedAt: '2026-08-01T00:00:00.000Z',
};

const communityA = {
  id: 'community-1',
  name: 'Sunrise',
  address: '1 Main St',
  locale: 'en' as const,
};

function renderPage(id: string) {
  return render(
    <MemoryRouter initialEntries={[`/communities/${id}`]}>
      <Routes>
        <Route path="/communities/:id" element={<CommunityDetailPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

// Finds the enclosing <section> for a given AssignmentSection instance via
// one of its stable inner testids, since the <section> element itself
// carries no testid of its own (mirrors AssignmentSection.tsx's markup).
function getSectionContainer(testIdPrefix: string) {
  const marker = screen.getByTestId(`${testIdPrefix}-assign-input`);
  const section = marker.closest('section');
  if (!section) {
    throw new Error(`no <section> ancestor found for ${testIdPrefix}`);
  }
  return section;
}

describe('CommunityDetailPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockedListRepresentatives.mockResolvedValue([]);
    mockedListTechnicians.mockResolvedValue([]);
    mockedListUsers.mockResolvedValue([]);
    mockedListDeactivatedUsers.mockResolvedValue([]);
  });

  it('offers each section only the users with its eligible role', async () => {
    mockedListCommunities.mockResolvedValue([communityA]);
    mockedListUsers.mockResolvedValue([
      makeUser('rep-1', 'COMMUNITY_REPRESENTATIVE'),
      makeUser('tech-1', 'MAINTENANCE_TECHNICIAN'),
      makeUser('admin-1', 'SYSTEM_ADMIN'),
    ]);

    renderPage(communityA.id);

    const optionValues = async (testIdPrefix: string) => {
      const select = await screen.findByTestId(`${testIdPrefix}-assign-input`);
      return within(select)
        .getAllByRole('option')
        .map((option) => option.getAttribute('value'));
    };
    expect(await optionValues('representatives')).toEqual(['', 'rep-1']);
    expect(await optionValues('technicians')).toEqual(['', 'tech-1']);
  });

  it('requests the user list once for both sections, and not again after an assignment action', async () => {
    mockedListCommunities.mockResolvedValue([communityA]);
    mockedListUsers.mockResolvedValue([makeUser('rep-1', 'COMMUNITY_REPRESENTATIVE')]);
    mockedListRepresentatives
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        { communityId: communityA.id, userId: 'rep-1', deactivatedAt: null },
      ]);
    mockedAddRepresentative.mockResolvedValue({
      communityId: communityA.id,
      userId: 'rep-1',
      deactivatedAt: null,
    });

    renderPage(communityA.id);

    const select = await screen.findByTestId('representatives-assign-input');
    await within(select).findByRole('option', { name: 'rep-1@example.com' });
    fireEvent.change(select, { target: { value: 'rep-1' } });
    fireEvent.click(screen.getByTestId('representatives-assign-submit'));

    expect(await screen.findByTestId('representatives-row-rep-1')).toHaveTextContent(
      'rep-1@example.com',
    );
    expect(mockedListRepresentatives).toHaveBeenCalledTimes(2);
    expect(mockedListUsers).toHaveBeenCalledTimes(1);
  });

  it('keeps the assignment rows and replaces each picker with an error when the user list fails', async () => {
    mockedListCommunities.mockResolvedValue([communityA]);
    mockedListUsers.mockRejectedValue(new ApiError(0));
    mockedListRepresentatives.mockResolvedValue([
      { communityId: communityA.id, userId: 'rep-1', deactivatedAt: null },
    ]);

    renderPage(communityA.id);

    expect(await screen.findByTestId('representatives-candidates-error')).toBeInTheDocument();
    expect(await screen.findByTestId('technicians-candidates-error')).toBeInTheDocument();
    // Without the user list the row falls back to its userId.
    expect(screen.getByTestId('representatives-row-rep-1')).toHaveTextContent('rep-1');
    expect(screen.getByTestId('representatives-deactivate-rep-1')).toBeInTheDocument();
    expect(screen.getByTestId('technicians-empty')).toBeInTheDocument();
    expect(screen.queryByTestId('representatives-error')).not.toBeInTheDocument();
    expect(screen.queryByTestId('technicians-error')).not.toBeInTheDocument();
    expect(screen.queryByTestId('representatives-assign-input')).not.toBeInTheDocument();
    expect(screen.queryByTestId('representatives-assign-submit')).not.toBeInTheDocument();
    expect(screen.queryByTestId('technicians-assign-input')).not.toBeInTheDocument();
  });

  describe('naming the user of a row the section cannot assign (EN-312)', () => {
    const rowText = async (userId: string) => {
      const row = await screen.findByTestId(`representatives-row-${userId}`);
      return within(row).getAllByRole('cell')[0];
    };

    beforeEach(() => {
      mockedListCommunities.mockResolvedValue([communityA]);
      mockedListRepresentatives.mockResolvedValue([
        { communityId: communityA.id, userId: 'user-1', deactivatedAt: null },
      ]);
    });

    it('shows the email of an active user whose role changed, without offering them', async () => {
      mockedListUsers.mockResolvedValue([makeUser('user-1', 'MANAGER')]);

      renderPage(communityA.id);

      const cell = await rowText('user-1');
      await waitFor(() => expect(cell.textContent).toBe('user-1@example.com'));
      expect(
        within(screen.getByTestId('representatives-assign-input')).getAllByRole('option'),
      ).toHaveLength(1);
    });

    it('shows the email of a deactivated user, marked as such, without offering them', async () => {
      mockedListDeactivatedUsers.mockResolvedValue([deactivatedUser]);

      renderPage(communityA.id);

      const cell = await rowText('user-1');
      await waitFor(() => expect(cell).toHaveTextContent('gone@example.com'));
      expect(within(cell).getByText('Account deactivated')).toHaveClass('sf-badge');
      expect(cell).not.toHaveTextContent('user-1');
      expect(
        within(screen.getByTestId('representatives-assign-input')).getAllByRole('option'),
      ).toHaveLength(1);
      expect(mockedListDeactivatedUsers).toHaveBeenCalledTimes(1);
    });

    it('shows "Deleted user" when neither list has the user, keeping the row action', async () => {
      renderPage(communityA.id);

      const cell = await rowText('user-1');
      await waitFor(() => expect(cell.textContent).toBe('Deleted user'));
      expect(screen.getByTestId('representatives-deactivate-user-1')).toBeInTheDocument();
    });

    it('keeps the user id, not "Deleted user", when the deactivated users cannot be loaded', async () => {
      mockedListUsers.mockResolvedValue([makeUser('rep-2', 'COMMUNITY_REPRESENTATIVE')]);
      mockedListDeactivatedUsers.mockRejectedValue(new ApiError(0));

      renderPage(communityA.id);

      const select = await screen.findByTestId('representatives-assign-input');
      // The picker does not depend on the deactivated users.
      await within(select).findByRole('option', { name: 'rep-2@example.com' });
      expect((await rowText('user-1')).textContent).toBe('user-1');
    });

    it('keeps the user id while the user list is loading, and only then asks for the deactivated users', async () => {
      let answerUsers: (users: usersApi.User[]) => void = () => {};
      mockedListUsers.mockReturnValue(new Promise((resolve) => (answerUsers = resolve)));

      renderPage(communityA.id);

      const cell = await rowText('user-1');
      expect(cell.textContent).toBe('user-1');
      // In this order, a user deactivated meanwhile is in at least one list.
      expect(mockedListDeactivatedUsers).not.toHaveBeenCalled();

      answerUsers([]);
      await waitFor(() => expect(cell.textContent).toBe('Deleted user'));
      expect(mockedListDeactivatedUsers).toHaveBeenCalledTimes(1);
    });

    it('keeps the user id while the deactivated users are loading', async () => {
      mockedListUsers.mockResolvedValue([makeUser('rep-2', 'COMMUNITY_REPRESENTATIVE')]);
      mockedListDeactivatedUsers.mockReturnValue(new Promise(() => {}));

      renderPage(communityA.id);

      const select = await screen.findByTestId('representatives-assign-input');
      await within(select).findByRole('option', { name: 'rep-2@example.com' });
      expect((await rowText('user-1')).textContent).toBe('user-1');
    });

    it('marks a user deactivated between the two requests, who is in both lists', async () => {
      mockedListUsers.mockResolvedValue([makeUser('user-1', 'COMMUNITY_REPRESENTATIVE')]);
      mockedListDeactivatedUsers.mockResolvedValue([deactivatedUser]);

      renderPage(communityA.id);

      const cell = await rowText('user-1');
      expect(await within(cell).findByText('Account deactivated')).toBeInTheDocument();
    });

    it('still names a deactivated user when the user list cannot be loaded', async () => {
      mockedListUsers.mockRejectedValue(new ApiError(0));
      mockedListDeactivatedUsers.mockResolvedValue([deactivatedUser]);
      mockedListTechnicians.mockResolvedValue([
        { communityId: communityA.id, userId: 'tech-1', deactivatedAt: null },
      ]);

      renderPage(communityA.id);

      const cell = await rowText('user-1');
      await waitFor(() => expect(cell).toHaveTextContent('gone@example.com'));
      const unknown = within(await screen.findByTestId('technicians-row-tech-1'));
      expect(unknown.getAllByRole('cell')[0].textContent).toBe('tech-1');
    });
  });

  describe('offering Reactivate only when the API can accept it (EN-313)', () => {
    const reactivateButton = () => screen.queryByTestId('representatives-reactivate-user-1');
    const firstCell = async () => {
      const row = await screen.findByTestId('representatives-row-user-1');
      return within(row).getAllByRole('cell')[0];
    };

    beforeEach(() => {
      mockedListCommunities.mockResolvedValue([communityA]);
      mockedListRepresentatives.mockResolvedValue([
        { communityId: communityA.id, userId: 'user-1', deactivatedAt: '2026-08-01T00:00:00.000Z' },
      ]);
    });

    it('offers it for an active user with the role of the section', async () => {
      mockedListUsers.mockResolvedValue([makeUser('user-1', 'COMMUNITY_REPRESENTATIVE')]);

      renderPage(communityA.id);

      const cell = await firstCell();
      await waitFor(() => expect(cell).toHaveTextContent('user-1@example.com'));
      expect(reactivateButton()).toBeInTheDocument();
    });

    it('does not offer it for an active user who lost the role of the section', async () => {
      mockedListUsers.mockResolvedValue([makeUser('user-1', 'MAINTENANCE_TECHNICIAN')]);

      renderPage(communityA.id);

      const cell = await firstCell();
      await waitFor(() => expect(cell).toHaveTextContent('user-1@example.com'));
      expect(reactivateButton()).not.toBeInTheDocument();
    });

    it('does not offer it for a deactivated account', async () => {
      mockedListDeactivatedUsers.mockResolvedValue([deactivatedUser]);

      renderPage(communityA.id);

      expect(await within(await firstCell()).findByText('Account deactivated')).toBeInTheDocument();
      expect(reactivateButton()).not.toBeInTheDocument();
    });

    it('does not offer it for an account deactivated between the two requests, in both lists', async () => {
      mockedListUsers.mockResolvedValue([makeUser('user-1', 'COMMUNITY_REPRESENTATIVE')]);
      mockedListDeactivatedUsers.mockResolvedValue([deactivatedUser]);

      renderPage(communityA.id);

      expect(await within(await firstCell()).findByText('Account deactivated')).toBeInTheDocument();
      expect(reactivateButton()).not.toBeInTheDocument();
    });

    it('does not offer it for a deleted user', async () => {
      renderPage(communityA.id);

      const cell = await firstCell();
      await waitFor(() => expect(cell).toHaveTextContent('Deleted user'));
      expect(reactivateButton()).not.toBeInTheDocument();
    });

    it('still offers it when the user is unknown because a list failed', async () => {
      mockedListUsers.mockResolvedValue([makeUser('rep-2', 'COMMUNITY_REPRESENTATIVE')]);
      mockedListDeactivatedUsers.mockRejectedValue(new ApiError(0));

      renderPage(communityA.id);

      const select = await screen.findByTestId('representatives-assign-input');
      await within(select).findByRole('option', { name: 'rep-2@example.com' });
      expect((await firstCell()).textContent).toBe('user-1');
      expect(reactivateButton()).toBeInTheDocument();
    });

    it('leaves the focus on the section heading after deactivating a row it cannot reactivate', async () => {
      mockedListDeactivatedUsers.mockResolvedValue([deactivatedUser]);
      mockedListRepresentatives
        .mockReset()
        .mockResolvedValueOnce([
          { communityId: communityA.id, userId: 'user-1', deactivatedAt: null },
        ])
        .mockResolvedValue([
          {
            communityId: communityA.id,
            userId: 'user-1',
            deactivatedAt: '2026-08-01T00:00:00.000Z',
          },
        ]);
      mockedDeactivateRepresentative.mockResolvedValue(undefined);

      renderPage(communityA.id);

      await within(await firstCell()).findByText('Account deactivated');
      pressControl(screen.getByTestId('representatives-deactivate-user-1'));
      pressControl(
        within(getSectionContainer('representatives')).getByTestId('confirm-dialog-confirm'),
      );

      await waitFor(() =>
        expect(
          within(getSectionContainer('representatives')).getByRole('heading', { level: 2 }),
        ).toHaveFocus(),
      );
      expect(mockedDeactivateRepresentative).toHaveBeenCalledTimes(1);
      expect(reactivateButton()).not.toBeInTheDocument();
    });
  });

  describe('saying in the row that the user lost the role (EN-314)', () => {
    const LOST_REPRESENTATIVE = 'No longer has the representative role';
    const LOST_TECHNICIAN = 'No longer has the technician role';
    const firstCell = async (section: 'representatives' | 'technicians') => {
      const row = await screen.findByTestId(`${section}-row-user-1`);
      return within(row).getAllByRole('cell')[0];
    };

    beforeEach(() => {
      const row = {
        communityId: communityA.id,
        userId: 'user-1',
        deactivatedAt: '2026-08-01T00:00:00.000Z',
      };
      mockedListCommunities.mockResolvedValue([communityA]);
      mockedListRepresentatives.mockResolvedValue([row]);
      mockedListTechnicians.mockResolvedValue([row]);
    });

    it('marks a deactivated representative who is no longer one, and not their technician row', async () => {
      mockedListUsers.mockResolvedValue([makeUser('user-1', 'MAINTENANCE_TECHNICIAN')]);

      renderPage(communityA.id);

      const cell = await firstCell('representatives');
      expect(await within(cell).findByText(LOST_REPRESENTATIVE)).toHaveClass('sf-badge');
      expect(cell).toHaveTextContent('user-1@example.com');
      expect((await firstCell('technicians')).textContent).toBe('user-1@example.com');
    });

    it('marks a deactivated technician who is no longer one, and not their representative row', async () => {
      mockedListUsers.mockResolvedValue([makeUser('user-1', 'COMMUNITY_REPRESENTATIVE')]);

      renderPage(communityA.id);

      const cell = await firstCell('technicians');
      expect(await within(cell).findByText(LOST_TECHNICIAN)).toHaveClass('sf-badge');
      expect((await firstCell('representatives')).textContent).toBe('user-1@example.com');
    });

    it('does not mark an active row, which keeps Deactivate', async () => {
      mockedListRepresentatives.mockResolvedValue([
        { communityId: communityA.id, userId: 'user-1', deactivatedAt: null },
      ]);
      mockedListUsers.mockResolvedValue([makeUser('user-1', 'MAINTENANCE_TECHNICIAN')]);

      renderPage(communityA.id);

      const cell = await firstCell('representatives');
      await waitFor(() => expect(cell.textContent).toBe('user-1@example.com'));
      expect(screen.getByTestId('representatives-deactivate-user-1')).toBeInTheDocument();
    });

    it('shows only the account mark for a deactivated account', async () => {
      mockedListDeactivatedUsers.mockResolvedValue([deactivatedUser]);

      renderPage(communityA.id);

      const cell = await firstCell('representatives');
      expect(await within(cell).findByText('Account deactivated')).toBeInTheDocument();
      expect(within(cell).queryByText(LOST_REPRESENTATIVE)).not.toBeInTheDocument();
    });

    it.each([
      ['is loading', () => new Promise<usersApi.User[]>(() => {}), 'assign-input'],
      ['failed', () => Promise.reject(new ApiError(0)), 'candidates-error'],
    ])('does not mark anyone while the user list %s', async (_state, load, shownPicker) => {
      mockedListUsers.mockImplementation(load);

      renderPage(communityA.id);

      const cell = await firstCell('representatives');
      await screen.findByTestId(`representatives-${shownPicker}`);
      expect(cell.textContent).toBe('user-1');
      expect(screen.getByTestId('representatives-reactivate-user-1')).toBeInTheDocument();
    });

    it('does not mark an unknown user', async () => {
      mockedListUsers.mockResolvedValue([makeUser('rep-2', 'COMMUNITY_REPRESENTATIVE')]);
      mockedListDeactivatedUsers.mockRejectedValue(new ApiError(0));

      renderPage(communityA.id);

      const select = await screen.findByTestId('representatives-assign-input');
      await within(select).findByRole('option', { name: 'rep-2@example.com' });
      expect((await firstCell('representatives')).textContent).toBe('user-1');
    });
  });

  it('shows a loading state while the community fetch is in flight', () => {
    mockedListCommunities.mockReturnValue(new Promise(() => {}));

    renderPage(communityA.id);

    expect(screen.getByTestId('community-detail-loading')).toBeInTheDocument();
  });

  it('renders the community name, address, and locale once loaded', async () => {
    mockedListCommunities.mockResolvedValue([communityA]);

    renderPage(communityA.id);

    expect(await screen.findByTestId('community-detail-name')).toHaveTextContent(communityA.name);
    expect(screen.getByTestId('community-detail-address')).toHaveTextContent(communityA.address);
    // 'en' must render through the locale label map, not as the raw enum value.
    expect(screen.getByTestId('community-detail-locale')).toHaveTextContent('English');
    expect(screen.getByTestId('community-detail-locale')).not.toHaveTextContent('en');
  });

  it('links to the community-scoped inspectable elements list once loaded', async () => {
    mockedListCommunities.mockResolvedValue([communityA]);

    renderPage(communityA.id);

    const link = await screen.findByTestId('community-detail-elements-link');
    expect(link).toHaveAttribute('href', `/communities/${communityA.id}/inspectable-elements`);
  });

  it('does not render the elements link when the community is not found', async () => {
    mockedListCommunities.mockResolvedValue([]);

    renderPage(communityA.id);

    await screen.findByTestId('community-detail-not-found');
    expect(screen.queryByTestId('community-detail-elements-link')).not.toBeInTheDocument();
  });

  it('fetches representatives and technicians independently, not waiting on the community fetch', async () => {
    // The community fetch never resolves; the two assignment lists still do —
    // proving they are independent parallel requests, not sequenced/Promise.all'd
    // behind the community fetch (design.md Decision 4).
    mockedListCommunities.mockReturnValue(new Promise(() => {}));

    renderPage(communityA.id);

    expect(screen.getByTestId('community-detail-loading')).toBeInTheDocument();
    expect(await screen.findByTestId('representatives-empty')).toBeInTheDocument();
    expect(await screen.findByTestId('technicians-empty')).toBeInTheDocument();
  });

  it('still renders both assignment sections when the community fetch itself errors', async () => {
    mockedListCommunities.mockRejectedValue(new ApiError(0));

    renderPage(communityA.id);

    expect(await screen.findByTestId('community-detail-error-state')).toBeInTheDocument();
    expect(await screen.findByTestId('representatives-empty')).toBeInTheDocument();
    expect(await screen.findByTestId('technicians-empty')).toBeInTheDocument();
  });

  it('renders neither assignment section when the community is not found', async () => {
    mockedListCommunities.mockResolvedValue([]);

    renderPage('community-missing');

    expect(await screen.findByTestId('community-detail-not-found')).toBeInTheDocument();
    expect(screen.queryByTestId('representatives-assign-input')).not.toBeInTheDocument();
    expect(screen.queryByTestId('technicians-assign-input')).not.toBeInTheDocument();
  });

  it('composes two independent AssignmentSection instances, each with its own ConfirmDialog', async () => {
    mockedListCommunities.mockResolvedValue([communityA]);
    mockedListRepresentatives.mockResolvedValue([
      { communityId: communityA.id, userId: 'rep-a', deactivatedAt: null },
    ]);
    mockedListTechnicians.mockResolvedValue([
      { communityId: communityA.id, userId: 'tech-a', deactivatedAt: null },
    ]);

    renderPage(communityA.id);

    await screen.findByTestId('representatives-row-rep-a');
    await screen.findByTestId('technicians-row-tech-a');

    // Both AssignmentSection instances are mounted simultaneously, so BOTH
    // render a ConfirmDialog with the SAME fixed `confirm-dialog` testid
    // (ConfirmDialog.tsx does not parameterize it). An unscoped query must
    // fail with "found multiple elements" — this assertion documents and
    // proves that risk instead of silently avoiding it.
    expect(() => screen.getByTestId('confirm-dialog')).toThrow();

    fireEvent.click(screen.getByTestId('representatives-deactivate-rep-a'));

    const repSection = getSectionContainer('representatives');
    const techSection = getSectionContainer('technicians');

    expect(within(repSection).getByTestId('confirm-dialog')).toHaveAttribute('open');
    expect(within(techSection).getByTestId('confirm-dialog')).not.toHaveAttribute('open');

    fireEvent.click(within(repSection).getByTestId('confirm-dialog-confirm'));

    await waitFor(() =>
      expect(mockedDeactivateRepresentative).toHaveBeenCalledWith(communityA.id, 'rep-a'),
    );
  });

  it('renders the representative exclusivity swap after a mocked add, scoped to the representatives section', async () => {
    mockedListCommunities.mockResolvedValue([communityA]);
    mockedListUsers.mockResolvedValue([makeUser('new-rep', 'COMMUNITY_REPRESENTATIVE')]);
    mockedListRepresentatives
      .mockResolvedValueOnce([
        { communityId: communityA.id, userId: 'incumbent', deactivatedAt: null },
      ])
      .mockResolvedValueOnce([
        {
          communityId: communityA.id,
          userId: 'incumbent',
          deactivatedAt: '2026-08-26T00:00:00.000Z',
        },
        { communityId: communityA.id, userId: 'new-rep', deactivatedAt: null },
      ]);
    mockedAddRepresentative.mockResolvedValue({
      communityId: communityA.id,
      userId: 'new-rep',
      deactivatedAt: null,
    });

    renderPage(communityA.id);

    await screen.findByTestId('representatives-row-incumbent');
    fireEvent.change(screen.getByTestId('representatives-assign-input'), {
      target: { value: 'new-rep' },
    });
    fireEvent.click(screen.getByTestId('representatives-assign-submit'));

    await waitFor(() =>
      expect(screen.getByTestId('representatives-row-incumbent')).toHaveTextContent('Deactivated'),
    );
    expect(screen.getByTestId('representatives-row-new-rep')).toHaveTextContent('Active');
    // Technicians section is untouched by the representative-only swap.
    expect(screen.getByTestId('technicians-empty')).toBeInTheDocument();
  });

  describe('design system styling', () => {
    it('puts the heading in a page header and the loading state in an empty-state box', () => {
      mockedListCommunities.mockReturnValue(new Promise(() => {}));

      renderPage(communityA.id);

      expect(screen.getByTestId('community-detail-loading')).toHaveClass('sf-empty');
      expect(screen.getByRole('heading', { level: 1 }).parentElement).toHaveClass('sf-page-header');
    });

    it('renders the not-found state in an empty-state box', async () => {
      mockedListCommunities.mockResolvedValue([]);

      renderPage(communityA.id);

      expect(await screen.findByTestId('community-detail-not-found')).toHaveClass('sf-empty');
    });

    it('renders the error state in an empty-state box', async () => {
      mockedListCommunities.mockRejectedValue(new ApiError(0));

      renderPage(communityA.id);

      expect(await screen.findByTestId('community-detail-error-state')).toHaveClass('sf-empty');
    });

    it('shows the community fields as a detail list inside a panel', async () => {
      mockedListCommunities.mockResolvedValue([communityA]);

      renderPage(communityA.id);

      const name = await screen.findByTestId('community-detail-name');
      const list = name.closest('dl');
      expect(list).not.toBeNull();
      expect(list?.parentElement).toHaveClass('sf-panel');
      expect(
        within(list as HTMLElement)
          .getAllByRole('term')
          .map((term) => term.textContent),
      ).toEqual(['Name', 'Address', 'Locale']);
    });

    it('renders the elements link as the primary action in the page header', async () => {
      mockedListCommunities.mockResolvedValue([communityA]);

      renderPage(communityA.id);

      const link = await screen.findByTestId('community-detail-elements-link');
      expect(link).toHaveClass('sf-btn', 'sf-btn-primary');
      expect(link.closest('.sf-page-header')).toBe(
        screen.getByRole('heading', { level: 1 }).parentElement,
      );
    });
  });
});
