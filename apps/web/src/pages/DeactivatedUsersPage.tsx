import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { ApiError } from '../api/client';
import { eraseUserData, listDeactivatedUsers, type DeactivatedUser } from '../api/users';
import { Alert } from '../components/Alert';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { PageHeader } from '../components/PageHeader';
import { useActionFocus } from '../components/use-action-focus';
import { useAlertMessage } from '../components/use-alert-message';
import { formatShortDateTime } from '../review-session/format-date';
import { mapApiErrorToMessageKey } from '../users/error-messages';
import { mapRoleToLabelKey } from '../users/role-labels';

type LoadState = 'loading' | 'loaded' | 'error';

function toApiError(error: unknown): ApiError {
  return error instanceof ApiError ? error : new ApiError(0);
}

// TD-63 (user-admin-ui "Erase a Deactivated User's Personal Data"). The list
// is read once: an erasure only removes its own row, so there is no refetch
// and no late response to guard against.
export function DeactivatedUsersPage() {
  const { t, i18n } = useTranslation();
  const { headingRef, actionStarted, actionFinished } = useActionFocus();
  const [users, setUsers] = useState<DeactivatedUser[]>([]);
  const [loadState, setLoadState] = useState<LoadState>('loading');
  const [pendingUser, setPendingUser] = useState<DeactivatedUser | null>(null);
  // A list, because requests for several rows can overlap.
  const [erasingIds, setErasingIds] = useState<string[]>([]);
  const {
    messageKey: actionErrorKey,
    key: actionErrorAlertKey,
    show: showActionError,
    clear: clearActionError,
  } = useAlertMessage();

  useEffect(() => {
    let cancelled = false;
    listDeactivatedUsers()
      .then((result) => {
        if (!cancelled) {
          setUsers(result);
          setLoadState('loaded');
        }
      })
      .catch(() => {
        if (!cancelled) {
          setLoadState('error');
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  function requestErase(user: DeactivatedUser) {
    actionStarted();
    clearActionError();
    setPendingUser(user);
  }

  async function confirmErase() {
    if (!pendingUser) {
      return;
    }
    const { id } = pendingUser;
    setPendingUser(null);
    const removeRow = () => setUsers((current) => current.filter((user) => user.id !== id));

    setErasingIds((current) => [...current, id]);
    try {
      await eraseUserData(id);
      removeRow();
    } catch (error) {
      const apiError = toApiError(error);
      if (apiError.status === 404) {
        // Already erased elsewhere.
        removeRow();
        showActionError('users.deactivated.notFound');
      } else {
        showActionError(mapApiErrorToMessageKey(apiError));
      }
    } finally {
      setErasingIds((current) => current.filter((runningId) => runningId !== id));
      actionFinished();
    }
  }

  if (loadState !== 'loaded') {
    return (
      <main>
        <PageHeader title={t('users.deactivated.title')} />
        <p className="sf-empty" data-testid={`deactivated-users-${loadState}`}>
          {t(loadState === 'loading' ? 'users.deactivated.loading' : 'common.error.network')}
        </p>
      </main>
    );
  }

  return (
    <main>
      <PageHeader title={t('users.deactivated.title')} headingRef={headingRef}>
        <Link to="/users" className="sf-btn">
          {t('users.list.title')}
        </Link>
      </PageHeader>
      {actionErrorKey && (
        <Alert
          key={actionErrorAlertKey}
          tone="danger"
          testId="deactivated-users-action-error"
          message={t(actionErrorKey)}
        />
      )}
      {users.length === 0 ? (
        <p className="sf-empty" data-testid="deactivated-users-empty">
          {t('users.deactivated.empty')}
        </p>
      ) : (
        <div className="sf-table-wrap">
          <table>
            <caption className="visually-hidden">{t('users.deactivated.title')}</caption>
            <thead>
              <tr>
                <th scope="col">{t('users.deactivated.columnName')}</th>
                <th scope="col">{t('users.list.columnEmail')}</th>
                <th scope="col">{t('users.list.columnRole')}</th>
                <th scope="col">{t('users.deactivated.columnDeactivatedAt')}</th>
                <th scope="col">
                  <span className="visually-hidden">{t('common.columnActions')}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {users.map((row) => (
                <tr key={row.id} data-testid={`deactivated-users-row-${row.id}`}>
                  <td>{row.fullName}</td>
                  <td>{row.email}</td>
                  <td>{t(mapRoleToLabelKey(row.role))}</td>
                  <td>{formatShortDateTime(new Date(row.deactivatedAt), i18n.language)}</td>
                  <td>
                    <div className="sf-actions">
                      <button
                        type="button"
                        className="sf-btn sf-btn-danger"
                        data-testid={`deactivated-users-erase-${row.id}`}
                        onClick={() => requestErase(row)}
                        disabled={erasingIds.includes(row.id)}
                      >
                        {t('users.deactivated.erase')}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <ConfirmDialog
        tone="danger"
        open={pendingUser !== null}
        title={t('users.deactivated.eraseConfirmTitle')}
        message={t('users.deactivated.eraseConfirmMessage', { email: pendingUser?.email ?? '' })}
        confirmLabel={t('users.deactivated.erase')}
        onConfirm={() => void confirmErase()}
        onCancel={() => setPendingUser(null)}
      />
    </main>
  );
}
