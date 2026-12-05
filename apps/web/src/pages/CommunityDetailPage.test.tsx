import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import '../i18n';
import { ApiError } from '../api/client';
import * as communityApi from '../api/community';
import * as usersApi from '../api/users';
import { CommunityDetailPage } from './CommunityDetailPage';

vi.mock('../api/community');
vi.mock('../api/users');

const mockedListCommunities = vi.mocked(communityApi.listCommunities);
const mockedListRepresentatives = vi.mocked(communityApi.listRepresentatives);
const mockedListTechnicians = vi.mocked(communityApi.listTechnicians);
const mockedAddRepresentative = vi.mocked(communityApi.addRepresentative);
const mockedDeactivateRepresentative = vi.mocked(communityApi.deactivateRepresentative);
const mockedListUsers = vi.mocked(usersApi.listUsers);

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
