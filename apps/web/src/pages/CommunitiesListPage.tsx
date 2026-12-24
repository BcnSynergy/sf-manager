import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { ApiError } from '../api/client';
import { listCommunities, softDeleteCommunity, type Community } from '../api/community';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { PageHeader } from '../components/PageHeader';
import { Alert } from '../components/Alert';
import { useActionFocus } from '../components/use-action-focus';
import { useAlertMessage } from '../components/use-alert-message';
import { useResponseOrder } from '../components/use-response-order';
import {
  mapApiErrorToMessageKey,
  mapCommunityActionErrorToMessageKey,
} from '../community/error-messages';
import { mapLocaleToLabelKey } from '../community/locale-labels';

type LoadState = 'loading' | 'loaded' | 'error';

// spec.md "List Active Communities" / "Soft-Delete Community": distinct
// loading, empty, and error states (never a blank screen); the list request
// already excludes soft-deleted communities (mirrors UsersListPage.tsx's
// precedent — deactivated users are likewise never in listUsers()'s
// result), so this page never filters the loaded list, except to drop the
// row of a community whose delete answered 404 (EN-297). Delete only happens
// after explicit confirmation (design.md Decision 4's ConfirmDialog) and, on
// success, refetches the list instead of any manual reload. Error
// messages come exclusively from community/error-messages.ts (spec "No
// Server-Message String Coupling") — this page never reads `ApiError.message`.
export function CommunitiesListPage() {
  const { t } = useTranslation();
  const { headingRef, actionStarted, actionFinished } = useActionFocus();
  const [communities, setCommunities] = useState<Community[]>([]);
  const [loadState, setLoadState] = useState<LoadState>('loading');
  const [loadErrorKey, setLoadErrorKey] = useState<string | null>(null);
  const requestSent = useResponseOrder();
  // Communities whose delete answered 404: a refetch read before that must not
  // bring their rows back.
  const missingIds = useRef(new Set<string>());
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  // EN-306: a list, because requests for several rows can overlap.
  const [deletingIds, setDeletingIds] = useState<string[]>([]);
  const {
    messageKey: actionErrorKey,
    key: actionErrorAlertKey,
    show: showActionError,
    clear: clearActionError,
  } = useAlertMessage();

  // Mirrors UsersListPage.tsx's mount-effect / refetch pattern: a
  // .then/.catch chain (not async/await) so every setState call lives
  // inside a promise continuation, satisfying the react-hooks "no setState
  // directly in an effect" rule, and reused unchanged for the post-delete
  // refetch.
  const loadCommunities = useCallback(() => {
    const acceptResponse = requestSent();
    return listCommunities()
      .then((result) => {
        if (!acceptResponse()) {
          return;
        }
        setCommunities(result.filter((community) => !missingIds.current.has(community.id)));
        setLoadState('loaded');
        setLoadErrorKey(null);
      })
      .catch((error: unknown) => {
        if (!acceptResponse()) {
          return;
        }
        setLoadErrorKey(
          mapApiErrorToMessageKey(error instanceof ApiError ? error : new ApiError(0)),
        );
        setLoadState('error');
      });
  }, [requestSent]);

  useEffect(() => {
    void loadCommunities();
  }, [loadCommunities]);

  function requestDelete(id: string) {
    actionStarted();
    clearActionError();
    setPendingDeleteId(id);
  }

  async function confirmDelete() {
    const id = pendingDeleteId;
    setPendingDeleteId(null);
    if (!id) {
      return;
    }

    setDeletingIds((current) => [...current, id]);
    try {
      await softDeleteCommunity(id);
      await loadCommunities();
    } catch (error) {
      const apiError = error instanceof ApiError ? error : new ApiError(0);
      if (apiError.status === 404) {
        // EN-297: already deleted elsewhere, so drop its row. No refetch: if
        // it failed, the error page would replace the message below.
        missingIds.current.add(id);
        setCommunities((current) => current.filter((community) => community.id !== id));
      }
      showActionError(mapCommunityActionErrorToMessageKey(apiError));
    } finally {
      setDeletingIds((current) => current.filter((runningId) => runningId !== id));
      actionFinished();
    }
  }

  if (loadState === 'loading') {
    return (
      <main>
        <PageHeader title={t('community.list.title')} />
        <p className="sf-empty" data-testid="communities-list-loading">
          {t('community.list.loading')}
        </p>
      </main>
    );
  }

  if (loadState === 'error') {
    return (
      <main>
        <PageHeader title={t('community.list.title')} headingRef={headingRef} />
        <p className="sf-empty" data-testid="communities-list-error">
          {t(loadErrorKey ?? 'common.error.network')}
        </p>
      </main>
    );
  }

  return (
    <main>
      <PageHeader title={t('community.list.title')} headingRef={headingRef}>
        <Link
          to="/communities/new"
          className="sf-btn sf-btn-primary"
          data-testid="communities-list-create-link"
        >
          {t('community.list.createLink')}
        </Link>
      </PageHeader>
      {actionErrorKey && (
        <Alert
          key={actionErrorAlertKey}
          tone="danger"
          testId="communities-list-action-error"
          message={t(actionErrorKey)}
        />
      )}
      {communities.length === 0 ? (
        <p className="sf-empty" data-testid="communities-list-empty">
          {t('community.list.empty')}
        </p>
      ) : (
        <div className="sf-table-wrap">
          <table>
            <caption className="visually-hidden">{t('community.list.title')}</caption>
            <thead>
              <tr>
                <th scope="col">{t('community.list.columnName')}</th>
                <th scope="col">{t('community.list.columnAddress')}</th>
                <th scope="col">{t('community.list.columnLocale')}</th>
                <th scope="col">
                  <span className="visually-hidden">{t('common.columnActions')}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {communities.map((row) => (
                <tr key={row.id} data-testid={`communities-list-row-${row.id}`}>
                  <td>{row.name}</td>
                  <td>{row.address}</td>
                  <td>{t(mapLocaleToLabelKey(row.locale))}</td>
                  <td>
                    <div className="sf-actions">
                      <Link
                        to={`/communities/${row.id}`}
                        className="sf-btn"
                        data-testid={`communities-list-view-${row.id}`}
                      >
                        {t('community.list.viewLink')}
                      </Link>
                      <Link
                        to={`/communities/${row.id}/edit`}
                        className="sf-btn"
                        data-testid={`communities-list-edit-${row.id}`}
                      >
                        {t('community.list.editLink')}
                      </Link>
                      <button
                        type="button"
                        className="sf-btn sf-btn-danger"
                        data-testid={`communities-list-delete-${row.id}`}
                        onClick={() => requestDelete(row.id)}
                        disabled={deletingIds.includes(row.id)}
                      >
                        {t('community.list.delete')}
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
        open={pendingDeleteId !== null}
        title={t('community.list.deleteConfirmTitle')}
        message={t('community.list.deleteConfirmMessage')}
        onConfirm={() => void confirmDelete()}
        onCancel={() => setPendingDeleteId(null)}
      />
    </main>
  );
}
