import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiError } from '../api/client';
import type { Assignment } from '../api/community';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { Alert } from '../components/Alert';
import { useActionFocus } from '../components/use-action-focus';
import { useAlertMessage } from '../components/use-alert-message';
import { mapAssignmentStatusToLabelKey } from './assignment-status-labels';
import { mapApiErrorToMessageKey } from './error-messages';
import type { MessageKey } from '../i18n/message-key';

type LoadState = 'loading' | 'loaded' | 'error';

// design.md Decision 3 — the shared container instantiated once for
// representatives and once for technicians. Deliberately carries no
// exclusivity/mode knowledge: it owns only its own list/loading/error
// state, an assign form that picks from its candidate users, and
// refetch-on-mutation. Whether a second row flips to deactivated after this
// section's `assign`/`reactivate` calls is decided entirely server-side and
// observed purely by re-rendering whatever `ops.list()` returns next (Data
// Flow diagram).

// EN-57: a user the section may assign, shown by email. The caller decides
// eligibility (the role filter lives in CommunityDetailPage, next to the
// endpoints); the section only drops users that already have a row.
export type AssignmentCandidate = {
  id: string;
  email: string;
};

// EN-207: the page loads the user list once and hands each section its
// eligible users, so the section never requests them itself. A failed user
// list only takes the picker away; the rows and their actions stay.
export type AssignmentCandidates =
  | { state: 'loading' }
  | { state: 'loaded'; users: AssignmentCandidate[] }
  | { state: 'error'; errorKey: string };

// EN-312: every user the page could load, whatever their role, so a row still
// names a user the section may no longer assign. `complete` is true once both
// the active and the deactivated users loaded: only then can a missing user
// mean that their personal data was erased (TD-63).
export type KnownUsers = {
  byId: ReadonlyMap<string, { email: string; accountDeactivated: boolean }>;
  complete: boolean;
};

export type AssignmentOps = {
  list: () => Promise<Assignment[]>;
  assign: (userId: string) => Promise<unknown>;
  deactivate: (userId: string) => Promise<unknown>;
  reactivate: (userId: string) => Promise<unknown>;
};

// Only `ineligible` is a MessageKey: it is the one key the section passes to
// useAlertMessage().show (EN-210). The others go straight to t().
export type AssignmentSectionKeys = {
  title: string;
  empty: string;
  assignLabel: string;
  confirmTitle: string;
  confirmMessage: string;
  ineligible: MessageKey;
  lostRole: string;
};

export type AssignmentSectionProps = {
  ops: AssignmentOps;
  candidates: AssignmentCandidates;
  knownUsers: KnownUsers;
  testIdPrefix: string;
  keys: AssignmentSectionKeys;
};

function AssignedUserCell({
  userId,
  knownUsers,
  deleted,
  lostRoleKey,
}: {
  userId: string;
  knownUsers: KnownUsers;
  deleted: boolean;
  // Set only when the row must say that the user lost the section's role.
  lostRoleKey: string | null;
}) {
  const { t } = useTranslation();
  const user = knownUsers.byId.get(userId);
  if (!user) {
    return deleted ? (
      <td>{t('community.assignment.deletedUser')}</td>
    ) : (
      <td className="sf-data">{userId}</td>
    );
  }
  const markKey = user.accountDeactivated ? 'community.assignment.accountDeactivated' : lostRoleKey;
  return (
    <td>
      {user.email}
      {markKey && (
        <>
          {' '}
          <span className="sf-badge">{t(markKey)}</span>
        </>
      )}
    </td>
  );
}

// Hard rule (design.md Decision 3): AssignmentSectionProps takes no
// boolean/mode prop that changes behaviour (e.g. isExclusive, mode,
// allowsMultipleActive). If a real behavioural difference ever emerges,
// the fix is splitting into two components, not adding a prop here.
export function AssignmentSection({
  ops,
  candidates: candidateList,
  knownUsers,
  testIdPrefix,
  keys,
}: AssignmentSectionProps) {
  const { t } = useTranslation();
  const { headingRef, actionStarted, actionFinished } = useActionFocus();
  const [rows, setRows] = useState<Assignment[]>([]);
  // The user lists load once per visit but the rows load again after every
  // action, so an unknown user whose row was not there at first may be new
  // (created and assigned by another admin), not deleted.
  const [firstLoadUserIds, setFirstLoadUserIds] = useState<ReadonlySet<string> | null>(null);
  const [loadState, setLoadState] = useState<LoadState>('loading');
  const [loadErrorKey, setLoadErrorKey] = useState<string | null>(null);
  const [userIdInput, setUserIdInput] = useState('');
  const {
    messageKey: assignErrorKey,
    key: assignErrorAlertKey,
    show: showAssignError,
    clear: clearAssignError,
  } = useAlertMessage();
  const [pendingDeactivateUserId, setPendingDeactivateUserId] = useState<string | null>(null);
  const [mutationPending, setMutationPending] = useState(false);

  // Mirrors UsersListPage.tsx's mount-effect pattern: a .then/.catch chain
  // (not async/await) so every setState call lives inside a promise
  // continuation, satisfying the react-hooks "no setState directly in an
  // effect" rule, and reused unchanged for the post-mutation refetch.
  // The picker is filtered by these rows, so after a refetch it never offers
  // a user who just got a row.
  const loadRows = useCallback(() => {
    return ops
      .list()
      .then((result) => {
        setRows(result);
        setFirstLoadUserIds((ids) => ids ?? new Set(result.map((row) => row.userId)));
        setLoadState('loaded');
        setLoadErrorKey(null);
      })
      .catch((error: unknown) => {
        setLoadErrorKey(
          mapApiErrorToMessageKey(error instanceof ApiError ? error : new ApiError(0)),
        );
        setLoadState('error');
      });
  }, [ops]);

  useEffect(() => {
    void loadRows();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The one place this component overrides error-messages.ts's generic
  // mapping: INELIGIBLE_ROLE is section-specific copy (representative vs
  // technician), supplied by the caller via keys.ineligible
  // (design.md Interfaces/Contracts AssignmentSectionProps.keys.ineligible;
  // tasks.md 3.2, PR2 review flag). Every other code/status keeps the
  // generic mapper's result unchanged.
  function resolveAssignErrorKey(error: unknown): MessageKey {
    const apiError = error instanceof ApiError ? error : new ApiError(0);
    if (apiError.status === 409 && apiError.code === 'INELIGIBLE_ROLE') {
      return keys.ineligible;
    }
    return mapApiErrorToMessageKey(apiError);
  }

  // Without the rows the section cannot tell who already has one, so it
  // offers nobody until they load.
  const candidates =
    candidateList.state === 'loaded' && loadState === 'loaded' ? candidateList.users : [];
  const assignedUserIds = new Set(rows.map((row) => row.userId));

  function isDeleted(userId: string): boolean {
    return (
      knownUsers.complete &&
      !knownUsers.byId.has(userId) &&
      (firstLoadUserIds?.has(userId) ?? false)
    );
  }

  // An active user of a loaded list who is not a candidate: they lost the
  // section's role. A user deactivated while the lists loaded can still be a
  // candidate, so the account goes first.
  function hasLostRole(userId: string): boolean {
    const user = knownUsers.byId.get(userId);
    return (
      user !== undefined &&
      !user.accountDeactivated &&
      !candidates.some((candidate) => candidate.id === userId)
    );
  }

  // EN-313: the API refuses to reactivate the row of a user whose account is
  // deactivated or erased, or who lost the section's role. An unknown user may
  // still be eligible, so the API decides. Every refusal shows its reason in
  // the row (EN-314).
  function canReactivate(userId: string): boolean {
    const accountDeactivated = knownUsers.byId.get(userId)?.accountDeactivated ?? false;
    return !accountDeactivated && !isDeleted(userId) && !hasLostRole(userId);
  }

  // A user with a deactivated row is reactivated from that row, not assigned
  // again, so every user with a row is left out.
  const assignableCandidates = candidates.filter((candidate) => !assignedUserIds.has(candidate.id));
  // A refresh can drop the selected user (another admin assigned them
  // meanwhile). The selection is then forgotten, not just hidden, so the
  // user is not reselected if they are offered again (EN-208). Adjusting
  // state during render avoids an extra effect pass.
  const selectionOffered = assignableCandidates.some((candidate) => candidate.id === userIdInput);
  if (userIdInput !== '' && !selectionOffered) {
    setUserIdInput('');
  }
  const selectedUserId = selectionOffered ? userIdInput : '';

  async function handleAssignSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    clearAssignError();
    const userId = selectedUserId;
    if (!userId) {
      return;
    }

    actionStarted();
    setMutationPending(true);
    try {
      await ops.assign(userId);
      setUserIdInput('');
      await loadRows();
    } catch (error) {
      showAssignError(resolveAssignErrorKey(error));
    } finally {
      setMutationPending(false);
      actionFinished();
    }
  }

  function requestDeactivate(userId: string) {
    actionStarted();
    clearAssignError();
    setPendingDeactivateUserId(userId);
  }

  async function confirmDeactivate() {
    const userId = pendingDeactivateUserId;
    setPendingDeactivateUserId(null);
    if (!userId) {
      return;
    }

    setMutationPending(true);
    try {
      await ops.deactivate(userId);
      await loadRows();
    } catch (error) {
      showAssignError(resolveAssignErrorKey(error));
    } finally {
      setMutationPending(false);
      actionFinished();
    }
  }

  // Reactivate needs no confirmation step — only deactivate is a
  // destructive action requiring it (spec "Representative/Technician
  // Assignment Lifecycle" only names deactivate as confirmation-gated).
  async function handleReactivate(userId: string) {
    actionStarted();
    clearAssignError();
    setMutationPending(true);
    try {
      await ops.reactivate(userId);
      await loadRows();
    } catch (error) {
      showAssignError(resolveAssignErrorKey(error));
    } finally {
      setMutationPending(false);
      actionFinished();
    }
  }

  if (loadState === 'loading') {
    return (
      <section className="sf-section">
        <h2>{t(keys.title)}</h2>
        <p data-testid={`${testIdPrefix}-loading`} />
      </section>
    );
  }

  return (
    <section className="sf-section">
      <h2 ref={headingRef} tabIndex={-1}>
        {t(keys.title)}
      </h2>

      {loadState === 'error' && (
        <p className="sf-empty" data-testid={`${testIdPrefix}-error`}>
          {t(loadErrorKey ?? 'common.error.network')}
        </p>
      )}

      {loadState === 'loaded' && rows.length === 0 && (
        <p className="sf-empty" data-testid={`${testIdPrefix}-empty`}>
          {t(keys.empty)}
        </p>
      )}

      {loadState === 'loaded' && rows.length > 0 && (
        <div className="sf-table-wrap">
          <table>
            <caption className="visually-hidden">{t(keys.title)}</caption>
            <thead>
              <tr>
                <th scope="col">{t('community.assignment.columnUser')}</th>
                <th scope="col">{t('community.assignment.columnStatus')}</th>
                <th scope="col">
                  {/* Hidden on the text, not the cell: a visually-hidden <th>
                    leaves the table flow and cuts the header row short. */}
                  <span className="visually-hidden">{t('community.assignment.columnActions')}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.userId} data-testid={`${testIdPrefix}-row-${row.userId}`}>
                  <AssignedUserCell
                    userId={row.userId}
                    knownUsers={knownUsers}
                    deleted={isDeleted(row.userId)}
                    lostRoleKey={
                      row.deactivatedAt !== null && hasLostRole(row.userId) ? keys.lostRole : null
                    }
                  />
                  <td>
                    <span
                      className={
                        row.deactivatedAt === null ? 'sf-badge sf-badge-success' : 'sf-badge'
                      }
                    >
                      {t(mapAssignmentStatusToLabelKey(row.deactivatedAt))}
                    </span>
                  </td>
                  <td>
                    <div className="sf-actions">
                      {row.deactivatedAt === null ? (
                        <button
                          type="button"
                          className="sf-btn sf-btn-danger"
                          data-testid={`${testIdPrefix}-deactivate-${row.userId}`}
                          onClick={() => requestDeactivate(row.userId)}
                          disabled={mutationPending}
                        >
                          {t('common.deactivate')}
                        </button>
                      ) : canReactivate(row.userId) ? (
                        <button
                          type="button"
                          className="sf-btn"
                          data-testid={`${testIdPrefix}-reactivate-${row.userId}`}
                          onClick={() => void handleReactivate(row.userId)}
                          disabled={mutationPending}
                        >
                          {t('common.reactivate')}
                        </button>
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <form onSubmit={(event) => void handleAssignSubmit(event)} noValidate>
        {candidateList.state === 'error' ? (
          <p className="sf-empty" data-testid={`${testIdPrefix}-candidates-error`}>
            {t(candidateList.errorKey)}
          </p>
        ) : (
          <>
            <label htmlFor={`${testIdPrefix}-assign-input`}>{t(keys.assignLabel)}</label>
            <select
              id={`${testIdPrefix}-assign-input`}
              data-testid={`${testIdPrefix}-assign-input`}
              value={selectedUserId}
              onChange={(event) => setUserIdInput(event.target.value)}
              disabled={candidateList.state === 'loading'}
            >
              <option value="">{t('community.assignment.selectPlaceholder')}</option>
              {assignableCandidates.map((candidate) => (
                <option key={candidate.id} value={candidate.id}>
                  {candidate.email}
                </option>
              ))}
            </select>
            <button
              type="submit"
              className="sf-btn"
              data-testid={`${testIdPrefix}-assign-submit`}
              disabled={mutationPending}
            >
              {t(keys.assignLabel)}
            </button>
          </>
        )}
        {assignErrorKey && (
          <Alert
            key={assignErrorAlertKey}
            tone="danger"
            testId={`${testIdPrefix}-assign-error`}
            message={t(assignErrorKey)}
          />
        )}
      </form>

      <ConfirmDialog
        tone="danger"
        open={pendingDeactivateUserId !== null}
        title={t(keys.confirmTitle)}
        message={t(keys.confirmMessage)}
        onConfirm={() => void confirmDeactivate()}
        onCancel={() => setPendingDeactivateUserId(null)}
      />
    </section>
  );
}
