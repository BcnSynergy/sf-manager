import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import i18n from '../i18n';
import { expectAlertFollowsLanguage } from '../test/expect-alert-follows-language';
import { ApiError } from '../api/client';
import { pressControl } from '../test/press-control';
import type { Assignment } from '../api/community';
import {
  AssignmentSection,
  type AssignmentCandidate,
  type AssignmentCandidates,
  type AssignmentSectionKeys,
  type KnownUsers,
} from './AssignmentSection';

const keys: AssignmentSectionKeys = {
  title: 'test.section.title',
  empty: 'test.section.empty',
  assignLabel: 'test.section.assignLabel',
  confirmTitle: 'test.section.confirmTitle',
  confirmMessage: 'test.section.confirmMessage',
  // A real key (show only takes one), but the technicians' key on a section
  // rendered as representatives: a section that ignored keys.ineligible and
  // used the representatives' copy would fail the ineligible-role test.
  ineligible: 'community.technicians.ineligible',
  lostRole: 'test.section.lostRole',
};

// Every user id the assign tests pick from the select must be a candidate:
// a <select> only takes a value that one of its options carries.
const defaultCandidates: AssignmentCandidate[] = [
  'user-new',
  'user-dup',
  'user-ineligible',
  'user-pending',
  'new-active',
  'user-x',
].map((id) => ({ id, email: `${id}@example.com` }));

function makeOps(
  overrides: Partial<{
    list: () => Promise<Assignment[]>;
    assign: (userId: string) => Promise<unknown>;
    deactivate: (userId: string) => Promise<unknown>;
    reactivate: (userId: string) => Promise<unknown>;
  }> = {},
) {
  return {
    list: vi.fn<() => Promise<Assignment[]>>().mockResolvedValue([]),
    assign: vi.fn().mockResolvedValue(undefined),
    deactivate: vi.fn().mockResolvedValue(undefined),
    reactivate: vi.fn().mockResolvedValue(undefined),
    ...overrides,
  };
}

function loaded(users: AssignmentCandidate[]): AssignmentCandidates {
  return { state: 'loaded', users };
}

// The candidates as active users, from lists that did not all load, so an
// unknown user keeps showing its id.
function knownFrom(candidates: AssignmentCandidates): KnownUsers {
  const users = candidates.state === 'loaded' ? candidates.users : [];
  return {
    byId: new Map(users.map(({ id, email }) => [id, { email, accountDeactivated: false }])),
    complete: false,
  };
}

function renderSection(
  ops: ReturnType<typeof makeOps>,
  testIdPrefix = 'representatives',
  candidates: AssignmentCandidates = loaded(defaultCandidates),
  knownUsers: KnownUsers = knownFrom(candidates),
) {
  return render(
    <AssignmentSection
      ops={ops}
      candidates={candidates}
      knownUsers={knownUsers}
      testIdPrefix={testIdPrefix}
      keys={keys}
    />,
  );
}

describe('AssignmentSection', () => {
  it('shows a loading state while the list request is in flight', () => {
    const ops = makeOps({ list: vi.fn(() => new Promise<Assignment[]>(() => {})) });

    renderSection(ops);

    expect(screen.getByTestId('representatives-loading')).toBeInTheDocument();
  });

  it('shows an empty state when the list resolves with no rows', async () => {
    const ops = makeOps({ list: vi.fn().mockResolvedValue([]) });

    renderSection(ops);

    expect(await screen.findByTestId('representatives-empty')).toBeInTheDocument();
  });

  it('shows an error state (not blank or loading) when the list request fails', async () => {
    const ops = makeOps({ list: vi.fn().mockRejectedValue(new ApiError(0)) });

    renderSection(ops);

    expect(await screen.findByTestId('representatives-error')).toBeInTheDocument();
    expect(screen.queryByTestId('representatives-loading')).not.toBeInTheDocument();
  });

  it('keeps the rows and their actions but replaces the picker with an error when the user list failed', async () => {
    const ops = makeOps({
      list: vi
        .fn()
        .mockResolvedValue([{ communityId: 'c1', userId: 'user-x', deactivatedAt: null }]),
    });

    renderSection(ops, 'representatives', { state: 'error', errorKey: 'common.error.network' });

    const row = await screen.findByTestId('representatives-row-user-x');
    expect(row).toHaveTextContent('user-x');
    expect(screen.getByTestId('representatives-deactivate-user-x')).toBeInTheDocument();
    expect(screen.queryByTestId('representatives-error')).not.toBeInTheDocument();
    expect(screen.getByTestId('representatives-candidates-error')).toHaveTextContent(
      'Something went wrong. Please try again.',
    );
    expect(screen.queryByTestId('representatives-assign-input')).not.toBeInTheDocument();
    expect(screen.queryByTestId('representatives-assign-submit')).not.toBeInTheDocument();
  });

  it('offers no user when the assignment list failed, since it cannot tell who has a row', async () => {
    const ops = makeOps({ list: vi.fn().mockRejectedValue(new ApiError(0)) });

    renderSection(ops, 'representatives', loaded([{ id: 'rep-1', email: 'rep-1@example.com' }]));

    await screen.findByTestId('representatives-error');
    const select = screen.getByTestId('representatives-assign-input');
    expect(
      within(select)
        .getAllByRole('option')
        .map((option) => option.getAttribute('value')),
    ).toEqual(['']);
  });

  it('still reactivates a deactivated row when the user list failed', async () => {
    const ops = makeOps({
      list: vi
        .fn()
        .mockResolvedValueOnce([
          { communityId: 'c1', userId: 'user-old', deactivatedAt: '2026-08-01T00:00:00.000Z' },
        ])
        .mockResolvedValue([{ communityId: 'c1', userId: 'user-old', deactivatedAt: null }]),
    });

    renderSection(ops, 'representatives', { state: 'error', errorKey: 'common.error.network' });

    fireEvent.click(await screen.findByTestId('representatives-reactivate-user-old'));

    await waitFor(() => expect(ops.reactivate).toHaveBeenCalledWith('user-old'));
    expect(await screen.findByTestId('representatives-deactivate-user-old')).toBeInTheDocument();
    expect(screen.getByTestId('representatives-candidates-error')).toBeInTheDocument();
  });

  it('shows a disabled, empty picker while the user list is loading', async () => {
    renderSection(makeOps(), 'representatives', { state: 'loading' });

    await screen.findByTestId('representatives-empty');
    const select = screen.getByTestId('representatives-assign-input');
    expect(select).toBeDisabled();
    expect(
      within(select)
        .getAllByRole('option')
        .map((option) => option.getAttribute('value')),
    ).toEqual(['']);
  });

  it('identifies each row by the user email, falling back to the userId when unknown', async () => {
    const ops = makeOps({
      list: vi.fn().mockResolvedValue([
        { communityId: 'c1', userId: 'user-known', deactivatedAt: null },
        { communityId: 'c1', userId: 'user-unknown', deactivatedAt: null },
      ]),
    });

    renderSection(
      ops,
      'representatives',
      loaded([{ id: 'user-known', email: 'known@example.com' }]),
    );

    const knownRow = await screen.findByTestId('representatives-row-user-known');
    expect(knownRow).toHaveTextContent('known@example.com');
    expect(knownRow).not.toHaveTextContent('user-known');
    expect(screen.getByTestId('representatives-row-user-unknown')).toHaveTextContent(
      'user-unknown',
    );
  });

  it('offers only candidates without an assignment row, listed by email', async () => {
    const ops = makeOps({
      list: vi.fn().mockResolvedValue([
        { communityId: 'c1', userId: 'user-active', deactivatedAt: null },
        { communityId: 'c1', userId: 'user-old', deactivatedAt: '2026-08-01T00:00:00.000Z' },
      ]),
    });

    renderSection(
      ops,
      'representatives',
      loaded([
        { id: 'user-active', email: 'active@example.com' },
        { id: 'user-old', email: 'old@example.com' },
        { id: 'user-free', email: 'free@example.com' },
      ]),
    );

    await screen.findByTestId('representatives-row-user-active');
    const select = screen.getByTestId('representatives-assign-input');
    expect(select.tagName).toBe('SELECT');
    const options = within(select).getAllByRole('option');
    expect(options.map((option) => option.getAttribute('value'))).toEqual(['', 'user-free']);
    expect(options[1]).toHaveTextContent('free@example.com');
  });

  it('drops a selection that a refresh no longer offers', async () => {
    const deactivatedRow = {
      communityId: 'c1',
      userId: 'user-old',
      deactivatedAt: '2026-08-01T00:00:00.000Z',
    };
    const ops = makeOps({
      list: vi
        .fn()
        .mockResolvedValueOnce([deactivatedRow])
        // Meanwhile another admin assigned user-new, so the refresh after the
        // reactivation brings a row for the user still selected here.
        .mockResolvedValueOnce([
          { ...deactivatedRow, deactivatedAt: null },
          { communityId: 'c1', userId: 'user-new', deactivatedAt: null },
        ]),
    });

    renderSection(ops);

    await screen.findByTestId('representatives-row-user-old');
    fireEvent.change(screen.getByTestId('representatives-assign-input'), {
      target: { value: 'user-new' },
    });
    expect(screen.getByTestId('representatives-assign-input')).toHaveValue('user-new');
    fireEvent.click(screen.getByTestId('representatives-reactivate-user-old'));
    await screen.findByTestId('representatives-row-user-new');
    fireEvent.click(screen.getByTestId('representatives-assign-submit'));

    expect(screen.getByTestId('representatives-assign-input')).toHaveValue('');
    expect(ops.assign).not.toHaveBeenCalled();
  });

  it('does not call assign when no user is selected', async () => {
    const ops = makeOps();

    renderSection(ops);

    await screen.findByTestId('representatives-empty');
    fireEvent.click(screen.getByTestId('representatives-assign-submit'));

    expect(ops.assign).not.toHaveBeenCalled();
  });

  it('renders each row with its user and its status label, not the raw enum value', async () => {
    const ops = makeOps({
      list: vi.fn().mockResolvedValue([
        { communityId: 'c1', userId: 'user-active', deactivatedAt: null },
        {
          communityId: 'c1',
          userId: 'user-deactivated',
          deactivatedAt: '2026-08-01T00:00:00.000Z',
        },
      ]),
    });

    renderSection(ops);

    const activeRow = await screen.findByTestId('representatives-row-user-active');
    expect(activeRow).toHaveTextContent('user-active');
    expect(activeRow).toHaveTextContent('Active');

    const deactivatedRow = screen.getByTestId('representatives-row-user-deactivated');
    expect(deactivatedRow).toHaveTextContent('user-deactivated');
    expect(deactivatedRow).toHaveTextContent('Deactivated');
  });

  it('assigns the selected user and refetches the list on success', async () => {
    const ops = makeOps({
      list: vi
        .fn()
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([{ communityId: 'c1', userId: 'user-new', deactivatedAt: null }]),
      assign: vi
        .fn()
        .mockResolvedValue({ communityId: 'c1', userId: 'user-new', deactivatedAt: null }),
    });

    renderSection(ops);

    await screen.findByTestId('representatives-empty');
    fireEvent.change(screen.getByTestId('representatives-assign-input'), {
      target: { value: 'user-new' },
    });
    pressControl(screen.getByTestId('representatives-assign-submit'));

    await waitFor(() => expect(ops.assign).toHaveBeenCalledWith('user-new'));
    expect(await screen.findByTestId('representatives-row-user-new')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId('representatives-assign-submit')).toHaveFocus());
    expect(ops.list).toHaveBeenCalledTimes(2);
    // The picker is filtered by the refreshed rows, so the user who just got
    // a row is no longer offered and the selection is cleared.
    const select = screen.getByTestId('representatives-assign-input');
    expect(select).toHaveValue('');
    expect(
      within(select)
        .getAllByRole('option')
        .map((option) => option.getAttribute('value')),
    ).not.toContain('user-new');
  });

  it('shows the generic mapped message on an ASSIGNMENT_ALREADY_EXISTS 409', async () => {
    const ops = makeOps({
      assign: vi.fn().mockRejectedValue(new ApiError(409, 'ASSIGNMENT_ALREADY_EXISTS')),
    });

    renderSection(ops);

    await screen.findByTestId('representatives-empty');
    fireEvent.change(screen.getByTestId('representatives-assign-input'), {
      target: { value: 'user-dup' },
    });
    fireEvent.click(screen.getByTestId('representatives-assign-submit'));

    // community.error.assignmentExists now has a real (non-placeholder)
    // translation (community-minimal-ui PR8, task 8.1's known-gap fix) —
    // assert the rendered EN copy, not the raw i18n key.
    expect(await screen.findByTestId('representatives-assign-error')).toHaveTextContent(
      'This user is already assigned.',
    );
  });

  // EN-211: the alert stores the i18n key, so it follows a language switch.
  it('shows the assign error in the new language after a language switch', async () => {
    const ops = makeOps({
      assign: vi.fn().mockRejectedValue(new ApiError(409, 'ASSIGNMENT_ALREADY_EXISTS')),
    });

    renderSection(ops);

    await screen.findByTestId('representatives-empty');
    fireEvent.change(screen.getByTestId('representatives-assign-input'), {
      target: { value: 'user-dup' },
    });
    fireEvent.click(screen.getByTestId('representatives-assign-submit'));
    await screen.findByTestId('representatives-assign-error');

    await expectAlertFollowsLanguage(
      'representatives-assign-error',
      'community.error.assignmentExists',
    );
  });

  // tasks.md 3.2 (PR2 review flag) — a mocked assign whose failure carries
  // INELIGIBLE_ROLE (409) MUST render AssignmentSection's own
  // keys.ineligible-derived copy, NOT community/error-messages.ts's generic
  // `community.error.ineligibleRole` fallback key. error-messages.ts
  // deliberately returns the generic key expecting this component to
  // override it (design.md Interfaces/Contracts AssignmentSectionProps.keys.ineligible).
  it('overrides the generic INELIGIBLE_ROLE message with keys.ineligible', async () => {
    const ops = makeOps({
      assign: vi.fn().mockRejectedValue(new ApiError(409, 'INELIGIBLE_ROLE')),
    });

    renderSection(ops);

    await screen.findByTestId('representatives-empty');
    fireEvent.change(screen.getByTestId('representatives-assign-input'), {
      target: { value: 'user-ineligible' },
    });
    fireEvent.click(screen.getByTestId('representatives-assign-submit'));

    const errorNode = await screen.findByTestId('representatives-assign-error');
    expect(errorNode).toHaveTextContent(i18n.t(keys.ineligible));
    expect(errorNode).not.toHaveTextContent(i18n.t('community.error.ineligibleRole'));
  });

  // Spec "Generic Not-Found Handling on Assignment Actions": a 404 here may be
  // the community or the user, unlike the community's own edit and delete
  // (EN-63), so it keeps the shared wording.
  it.each(['assign', 'deactivate', 'reactivate'] as const)(
    'shows the generic community-or-user message on a 404 from %s',
    async (action) => {
      const ops = makeOps({
        list: vi.fn().mockResolvedValue([
          { communityId: 'c1', userId: 'user-active', deactivatedAt: null },
          { communityId: 'c1', userId: 'user-inactive', deactivatedAt: '2026-01-01T00:00:00.000Z' },
        ]),
        [action]: vi.fn().mockRejectedValue(new ApiError(404)),
      });
      renderSection(ops);
      await screen.findByTestId('representatives-row-user-active');

      if (action === 'assign') {
        fireEvent.change(screen.getByTestId('representatives-assign-input'), {
          target: { value: 'user-new' },
        });
        fireEvent.click(screen.getByTestId('representatives-assign-submit'));
      } else if (action === 'deactivate') {
        fireEvent.click(screen.getByTestId('representatives-deactivate-user-active'));
        fireEvent.click(screen.getByTestId('confirm-dialog-confirm'));
      } else {
        fireEvent.click(screen.getByTestId('representatives-reactivate-user-inactive'));
      }

      expect((await screen.findByRole('alert')).querySelector('p')?.textContent).toBe(
        'This community or user could not be found.',
      );
      expect(ops[action]).toHaveBeenCalledTimes(1);
    },
  );

  it('requires confirmation before calling ops.deactivate', async () => {
    const ops = makeOps({
      list: vi
        .fn()
        .mockResolvedValue([{ communityId: 'c1', userId: 'user-a', deactivatedAt: null }]),
    });

    renderSection(ops);

    fireEvent.click(await screen.findByTestId('representatives-deactivate-user-a'));

    expect(ops.deactivate).not.toHaveBeenCalled();
    expect(screen.getByTestId('confirm-dialog')).toHaveAttribute('open');
  });

  it('deactivates after confirmation and refetches the list', async () => {
    const ops = makeOps({
      list: vi
        .fn()
        .mockResolvedValueOnce([{ communityId: 'c1', userId: 'user-a', deactivatedAt: null }])
        .mockResolvedValueOnce([
          { communityId: 'c1', userId: 'user-a', deactivatedAt: '2026-08-01T00:00:00.000Z' },
        ]),
    });

    renderSection(ops);

    pressControl(await screen.findByTestId('representatives-deactivate-user-a'));
    fireEvent.click(screen.getByTestId('confirm-dialog-confirm'));

    await waitFor(() => expect(ops.deactivate).toHaveBeenCalledWith('user-a'));
    await waitFor(() =>
      expect(screen.getByTestId('representatives-row-user-a')).toHaveTextContent('Deactivated'),
    );
    expect(ops.list).toHaveBeenCalledTimes(2);
    await waitFor(() =>
      expect(screen.getByTestId('representatives-reactivate-user-a')).toHaveFocus(),
    );
  });

  it('does not deactivate when the confirmation dialog is cancelled', async () => {
    const ops = makeOps({
      list: vi
        .fn()
        .mockResolvedValue([{ communityId: 'c1', userId: 'user-a', deactivatedAt: null }]),
    });

    renderSection(ops);

    fireEvent.click(await screen.findByTestId('representatives-deactivate-user-a'));
    fireEvent.click(screen.getByTestId('confirm-dialog-cancel'));

    expect(ops.deactivate).not.toHaveBeenCalled();
  });

  it('reactivates a deactivated row without a confirmation step and refetches', async () => {
    const ops = makeOps({
      list: vi
        .fn()
        .mockResolvedValueOnce([
          { communityId: 'c1', userId: 'user-a', deactivatedAt: '2026-08-01T00:00:00.000Z' },
        ])
        .mockResolvedValueOnce([{ communityId: 'c1', userId: 'user-a', deactivatedAt: null }]),
    });

    renderSection(ops);

    pressControl(await screen.findByTestId('representatives-reactivate-user-a'));

    await waitFor(() => expect(ops.reactivate).toHaveBeenCalledWith('user-a'));
    await waitFor(() =>
      expect(screen.getByTestId('representatives-row-user-a')).toHaveTextContent('Active'),
    );
    expect(ops.list).toHaveBeenCalledTimes(2);
    await waitFor(() =>
      expect(screen.getByTestId('representatives-deactivate-user-a')).toHaveFocus(),
    );
  });

  it('disables action buttons while a mutation is in flight', async () => {
    let resolveAssign: (() => void) | undefined;
    const ops = makeOps({
      assign: vi.fn(
        () =>
          new Promise((resolve) => {
            resolveAssign = () => resolve(undefined);
          }),
      ),
    });

    renderSection(ops);

    await screen.findByTestId('representatives-empty');
    fireEvent.change(screen.getByTestId('representatives-assign-input'), {
      target: { value: 'user-pending' },
    });
    fireEvent.click(screen.getByTestId('representatives-assign-submit'));

    await waitFor(() => expect(screen.getByTestId('representatives-assign-submit')).toBeDisabled());
    resolveAssign?.();
  });

  // Testing Strategy: "a mocked assign whose refetch returns the incumbent
  // deactivated renders that row as deactivated (the swap, at component
  // level)" — design.md Decision 3 / Data Flow. Nothing in the component
  // predicts this; it only re-renders from what ops.list() returns.
  it('renders the server-driven exclusivity swap after a refetch, at component level', async () => {
    const ops = makeOps({
      list: vi
        .fn()
        .mockResolvedValueOnce([{ communityId: 'c1', userId: 'incumbent', deactivatedAt: null }])
        .mockResolvedValueOnce([
          { communityId: 'c1', userId: 'incumbent', deactivatedAt: '2026-08-26T00:00:00.000Z' },
          { communityId: 'c1', userId: 'new-active', deactivatedAt: null },
        ]),
      assign: vi.fn().mockResolvedValue(undefined),
    });

    renderSection(ops);

    await screen.findByTestId('representatives-row-incumbent');
    fireEvent.change(screen.getByTestId('representatives-assign-input'), {
      target: { value: 'new-active' },
    });
    fireEvent.click(screen.getByTestId('representatives-assign-submit'));

    await waitFor(() =>
      expect(screen.getByTestId('representatives-row-incumbent')).toHaveTextContent('Deactivated'),
    );
    expect(screen.getByTestId('representatives-row-new-active')).toHaveTextContent('Active');
  });

  it('forgets a selection that stops being offered, so offering the user again does not reselect them (EN-208)', async () => {
    const ops = makeOps();
    const { rerender } = renderSection(ops);
    const select = await screen.findByTestId<HTMLSelectElement>('representatives-assign-input');

    fireEvent.change(select, { target: { value: 'user-new' } });
    expect(select.value).toBe('user-new');

    const withoutSelected = defaultCandidates.filter((candidate) => candidate.id !== 'user-new');
    const renderWith = (users: AssignmentCandidate[]) =>
      rerender(
        <AssignmentSection
          ops={ops}
          candidates={loaded(users)}
          knownUsers={knownFrom(loaded(users))}
          testIdPrefix="representatives"
          keys={keys}
        />,
      );

    renderWith(withoutSelected);
    expect(select.value).toBe('');

    renderWith(defaultCandidates);
    expect(select.value).toBe('');
  });

  it('supports a different testIdPrefix without any behavioral prop', async () => {
    const ops = makeOps({
      list: vi
        .fn()
        .mockResolvedValue([{ communityId: 'c1', userId: 'tech-a', deactivatedAt: null }]),
    });

    renderSection(ops, 'technicians');

    expect(await screen.findByTestId('technicians-row-tech-a')).toBeInTheDocument();
  });

  describe('design system styling', () => {
    const twoRows = [
      { communityId: 'c1', userId: 'user-active', deactivatedAt: null },
      { communityId: 'c1', userId: 'user-deactivated', deactivatedAt: '2026-08-01T00:00:00.000Z' },
    ];

    it('renders the section as a titled sf-section', async () => {
      const ops = makeOps();

      renderSection(ops);

      const empty = await screen.findByTestId('representatives-empty');
      const section = empty.closest('section');
      expect(section).toHaveClass('sf-section');
      expect(within(section as HTMLElement).getByRole('heading', { level: 2 })).toHaveTextContent(
        keys.title,
      );
    });

    it('renders the empty and error states in empty-state boxes', async () => {
      const { unmount } = renderSection(makeOps());
      expect(await screen.findByTestId('representatives-empty')).toHaveClass('sf-empty');
      unmount();

      renderSection(makeOps({ list: vi.fn().mockRejectedValue(new ApiError(0)) }));
      expect(await screen.findByTestId('representatives-error')).toHaveClass('sf-empty');
    });

    it('renders the rows as a wrapped table named by the section title', async () => {
      const ops = makeOps({ list: vi.fn().mockResolvedValue(twoRows) });

      renderSection(ops);

      const table = await screen.findByRole('table', { name: keys.title });
      expect(table.parentElement).toHaveClass('sf-table-wrap');
      expect(table.querySelector('caption')).toHaveClass('visually-hidden');
      const headers = within(table).getAllByRole('columnheader');
      expect(headers.map((header) => header.textContent)).toEqual(['User', 'Status', 'Actions']);
      for (const header of headers) {
        expect(header).toHaveAttribute('scope', 'col');
      }
      expect(headers[2]).not.toHaveClass('visually-hidden');
      expect(headers[2].firstElementChild).toHaveClass('visually-hidden');
      expect(within(table).getAllByRole('row').slice(1)).toHaveLength(2);
    });

    it('shows a known email as ordinary text, not as data', async () => {
      const ops = makeOps({
        list: vi.fn().mockResolvedValue([{ userId: 'user-new', deactivatedAt: null }]),
      });

      renderSection(ops);

      const row = await screen.findByTestId('representatives-row-user-new');
      const cell = within(row).getAllByRole('cell')[0];
      expect(cell).toHaveTextContent('user-new@example.com');
      expect(cell).not.toHaveClass('sf-data');
    });

    it('shows a deleted user as ordinary text, not as data', async () => {
      const ops = makeOps({ list: vi.fn().mockResolvedValue(twoRows) });

      renderSection(ops, 'representatives', loaded([]), { byId: new Map(), complete: true });

      const row = await screen.findByTestId('representatives-row-user-active');
      const cell = within(row).getAllByRole('cell')[0];
      expect(cell).toHaveTextContent('Deleted user');
      expect(cell).not.toHaveClass('sf-data');
    });

    it('keeps the id of an unknown user whose row appears after a refetch: they may be new, not deleted', async () => {
      const deactivated = { ...twoRows[0], deactivatedAt: '2026-08-02T00:00:00.000Z' };
      const ops = makeOps({
        list: vi
          .fn()
          .mockResolvedValueOnce([twoRows[0]])
          .mockResolvedValue([deactivated, { ...twoRows[0], userId: 'user-created-later' }]),
      });

      renderSection(ops, 'representatives', loaded([]), { byId: new Map(), complete: true });
      fireEvent.click(await screen.findByTestId('representatives-deactivate-user-active'));
      fireEvent.click(await screen.findByTestId('confirm-dialog-confirm'));

      const newRow = await screen.findByTestId('representatives-row-user-created-later');
      const newCell = within(newRow).getAllByRole('cell')[0];
      expect(newCell.textContent).toBe('user-created-later');
      expect(newCell).toHaveClass('sf-data');
      expect(screen.getByTestId('representatives-row-user-active')).toHaveTextContent(
        'Deleted user',
      );
    });

    it('shows a fallback user id as data and the status as a badge', async () => {
      const ops = makeOps({ list: vi.fn().mockResolvedValue(twoRows) });

      renderSection(ops);

      const activeRow = await screen.findByTestId('representatives-row-user-active');
      const activeCells = within(activeRow).getAllByRole('cell');
      expect(activeCells[0]).toHaveClass('sf-data');
      expect(activeCells[0]).toHaveTextContent('user-active');
      expect(within(activeCells[1]).getByText('Active')).toHaveClass(
        'sf-badge',
        'sf-badge-success',
      );

      const deactivatedRow = screen.getByTestId('representatives-row-user-deactivated');
      const badge = within(deactivatedRow).getByText('Deactivated');
      expect(badge).toHaveClass('sf-badge');
      expect(badge).not.toHaveClass('sf-badge-success');
      expect(badge).not.toHaveClass('sf-badge-danger');
      expect(badge).not.toHaveClass('sf-badge-warning');
    });

    it('renders Deactivate as a danger button and Reactivate as a secondary one', async () => {
      const ops = makeOps({ list: vi.fn().mockResolvedValue(twoRows) });

      renderSection(ops);

      const deactivate = await screen.findByTestId('representatives-deactivate-user-active');
      expect(deactivate).toHaveClass('sf-btn', 'sf-btn-danger');
      expect(deactivate.parentElement).toHaveClass('sf-actions');

      const reactivate = screen.getByTestId('representatives-reactivate-user-deactivated');
      expect(reactivate).toHaveClass('sf-btn');
      expect(reactivate).not.toHaveClass('sf-btn-danger');
      expect(reactivate).not.toHaveClass('sf-btn-primary');
    });

    it('renders the assign submit as a secondary button, since the page has its own primary one', async () => {
      renderSection(makeOps());

      await screen.findByTestId('representatives-empty');
      const submit = screen.getByTestId('representatives-assign-submit');
      expect(submit).toHaveClass('sf-btn');
      expect(submit).not.toHaveClass('sf-btn-primary');
    });

    it('shows an assign error as a danger alert', async () => {
      const ops = makeOps({ assign: vi.fn().mockRejectedValue(new ApiError(0)) });

      renderSection(ops);

      await screen.findByTestId('representatives-empty');
      fireEvent.change(screen.getByTestId('representatives-assign-input'), {
        target: { value: 'user-x' },
      });
      fireEvent.click(screen.getByTestId('representatives-assign-submit'));

      const error = await screen.findByTestId('representatives-assign-error');
      expect(error).toHaveClass('sf-alert', 'sf-alert-danger');
      expect(error).toHaveAttribute('role', 'alert');
    });
  });
});
