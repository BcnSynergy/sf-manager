import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router';
import { ApiError } from '../api/client';
import { listInspectableElements, type InspectableElement } from '../api/inspectable-element';
import { PageHeader } from '../components/PageHeader';
import { mapElementTypeToLabelKey } from '../inspectable-element/element-type-labels';
import { mapApiErrorToMessageKey } from '../inspectable-element/error-messages';

type LoadState = 'loading' | 'loaded' | 'error';

// spec.md "List Active Elements For a Community": distinct loading, empty,
// and error states (never a blank screen); the list request already
// excludes soft-deleted elements (ADR-010, `SoftDeletableRepository`), so
// this page performs no client-side filtering of its own (mirrors
// MaintenanceCompaniesListPage.tsx's precedent). Edit/soft-delete are out of
// scope for THIS page (tasks.md Phase 8: the edit form and its confirmed
// soft-delete live on InspectableElementEditPage.tsx, per design.md
// Decision 9 — the edit route does not exist yet, so no per-row link is
// added here until Phase 8 registers it). Error messages come exclusively
// from mapApiErrorToMessageKey (spec "No Server-Message String Coupling") —
// this page never reads `ApiError.message`. `elementType` is rendered
// exclusively through the label map (spec "Element Type Label Mapping") —
// the raw string `EXTINGUISHER` must never appear in the DOM.
export function CommunityElementsListPage() {
  const { t } = useTranslation();
  const { communityId } = useParams<{ communityId: string }>();
  const [elements, setElements] = useState<InspectableElement[]>([]);
  const [loadState, setLoadState] = useState<LoadState>('loading');
  const [loadErrorKey, setLoadErrorKey] = useState<string | null>(null);

  // Mirrors MaintenanceCompaniesListPage.tsx's mount-effect pattern: a
  // .then/.catch chain (not async/await) so every setState call lives
  // inside a promise continuation, satisfying the react-hooks "no setState
  // directly in an effect" rule.
  const loadElements = useCallback(() => {
    if (communityId === undefined) {
      // Every setState call must live inside a promise continuation (see
      // comment above), even on this synchronous guard clause — otherwise
      // the react-hooks "no setState directly in an effect" rule fires.
      return Promise.resolve().then(() => {
        setLoadErrorKey(mapApiErrorToMessageKey(new ApiError(0)));
        setLoadState('error');
      });
    }

    return listInspectableElements(communityId)
      .then((result) => {
        setElements(result);
        setLoadState('loaded');
        setLoadErrorKey(null);
      })
      .catch((error: unknown) => {
        setLoadErrorKey(
          mapApiErrorToMessageKey(error instanceof ApiError ? error : new ApiError(0)),
        );
        setLoadState('error');
      });
  }, [communityId]);

  useEffect(() => {
    void loadElements();
  }, [loadElements]);

  if (loadState === 'loading') {
    return (
      <main>
        <PageHeader title={t('inspectableElement.list.title')} />
        <p className="sf-empty" data-testid="community-elements-list-loading">
          {t('inspectableElement.list.loading')}
        </p>
      </main>
    );
  }

  if (loadState === 'error') {
    return (
      <main>
        <PageHeader title={t('inspectableElement.list.title')} />
        <p className="sf-empty" data-testid="community-elements-list-error">
          {t(loadErrorKey ?? 'common.error.network')}
        </p>
      </main>
    );
  }

  return (
    <main>
      <PageHeader title={t('inspectableElement.list.title')}>
        <Link
          to={`/communities/${communityId}/inspectable-elements/new`}
          className="sf-btn sf-btn-primary"
          data-testid="community-elements-list-create-link"
        >
          {t('inspectableElement.list.createLink')}
        </Link>
      </PageHeader>
      {elements.length === 0 ? (
        <p className="sf-empty" data-testid="community-elements-list-empty">
          {t('inspectableElement.list.empty')}
        </p>
      ) : (
        <div className="sf-table-wrap">
          <table>
            <caption className="visually-hidden">{t('inspectableElement.list.title')}</caption>
            <thead>
              <tr>
                <th scope="col">{t('inspectableElement.list.columnType')}</th>
                <th scope="col">{t('inspectableElement.list.columnName')}</th>
                <th scope="col">{t('inspectableElement.list.columnDescription')}</th>
                <th scope="col">{t('inspectableElement.list.columnLocation')}</th>
                <th scope="col">{t('inspectableElement.list.columnSerialNumber')}</th>
                <th scope="col">{t('inspectableElement.list.columnInstalledAt')}</th>
                <th scope="col">{t('inspectableElement.list.columnCode')}</th>
                <th scope="col">{t('inspectableElement.list.columnState')}</th>
                <th scope="col">{t('inspectableElement.list.columnActions')}</th>
              </tr>
            </thead>
            <tbody>
              {elements.map((row) => {
                const decommissioned = row.deactivatedAt !== null;
                return (
                  <tr key={row.id} data-testid={`community-elements-list-row-${row.id}`}>
                    <td>{t(mapElementTypeToLabelKey(row.elementType))}</td>
                    <td>{row.name}</td>
                    <td>{row.description ?? ''}</td>
                    <td>{row.location}</td>
                    <td className={row.serialNumber === null ? undefined : 'sf-data'}>
                      {row.serialNumber ?? ''}
                    </td>
                    <td className="sf-data">{row.installedAt}</td>
                    <td className="sf-data">{row.code}</td>
                    <td>
                      {/* inspectable-element-admin-ui spec.md "Element State
                        Shown in the List": rendered through a localized label,
                        never a raw field value; `data-element-state`
                        distinguishes the two states visually beyond the
                        label's own text. */}
                      <span
                        data-testid={`community-elements-list-state-${row.id}`}
                        className={decommissioned ? 'sf-badge' : 'sf-badge sf-badge-success'}
                        data-element-state={decommissioned ? 'decommissioned' : 'active'}
                      >
                        {t(
                          decommissioned
                            ? 'inspectableElement.list.stateDecommissioned'
                            : 'inspectableElement.list.stateActive',
                        )}
                      </span>
                    </td>
                    <td>
                      <div className="sf-actions">
                        <Link
                          to={`/communities/${communityId}/inspectable-elements/${row.id}/edit`}
                          className="sf-btn"
                          data-testid={`community-elements-list-edit-${row.id}`}
                        >
                          {t('inspectableElement.list.editLink')}
                        </Link>
                        {/* design.md Decision 6: print is per-element only — no
                          list-level "print all" control exists anywhere on
                          this page. */}
                        <Link
                          to={`/communities/${communityId}/inspectable-elements/${row.id}/label`}
                          className="sf-btn"
                          data-testid={`community-elements-list-print-${row.id}`}
                        >
                          {t('inspectableElement.list.printLink')}
                        </Link>
                        {/* review-history-per-element/design.md Decision 7: the
                          Print link's shape verbatim, one new per-row link to
                          the element's review-history page. */}
                        <Link
                          to={`/communities/${communityId}/inspectable-elements/${row.id}/history`}
                          className="sf-btn"
                          data-testid={`community-elements-list-history-${row.id}`}
                        >
                          {t('inspectableElement.list.historyLink')}
                        </Link>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </main>
  );
}
