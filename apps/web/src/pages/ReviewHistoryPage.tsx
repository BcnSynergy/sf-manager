import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { listReviewHistory, type ReviewHistoryRow } from '../api/review-history';
import { PageHeader } from '../components/PageHeader';
import { formatShortDateTime } from '../review-session/format-date';

type LoadState = 'loading' | 'loaded' | 'error';

// tasks.md 5.2 / design.md Decision 1 (list scope already computed
// server-side by ReviewHistoryAccessService.listForActor): this page
// performs zero client-side filtering, mirroring ReviewSessionsPage.tsx's
// precedent of trusting an already-scoped list endpoint. GET
// /review-history never rejects with a coded error for any role (it can
// only ever return an empty array or throw a network/unexpected failure),
// so this page does not need review-session/error-messages.ts's per-code
// mapping — a single generic error message covers every failure here.
//
// review-history-company-scope spec "A manager's company-wide list is
// rendered unfiltered": a MAINTENANCE_COMPANY_MANAGER's result may span
// several technicians and communities — this page has no role branch and
// applies no client-side narrowing by community, performer or date for
// that case either, same as every other role. The Performer column
// (design.md Decision 8) renders for every role unconditionally.
export function ReviewHistoryPage() {
  const { t, i18n } = useTranslation();
  const [rows, setRows] = useState<ReviewHistoryRow[]>([]);
  const [loadState, setLoadState] = useState<LoadState>('loading');

  const loadHistory = useCallback(() => {
    return listReviewHistory()
      .then((result) => {
        setRows(result);
        setLoadState('loaded');
      })
      .catch(() => {
        setLoadState('error');
      });
  }, []);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  if (loadState === 'loading') {
    return (
      <main>
        <PageHeader title={t('reviewHistory.list.title')} />
        <p className="sf-empty" data-testid="review-history-loading">
          {t('reviewHistory.list.loading')}
        </p>
      </main>
    );
  }

  if (loadState === 'error') {
    return (
      <main>
        <PageHeader title={t('reviewHistory.list.title')} />
        <p className="sf-empty" data-testid="review-history-error">
          {t('reviewHistory.list.error')}
        </p>
      </main>
    );
  }

  return (
    <main>
      <PageHeader title={t('reviewHistory.list.title')} />
      {rows.length === 0 ? (
        <p className="sf-empty" data-testid="review-history-empty">
          {t('reviewHistory.list.empty')}
        </p>
      ) : (
        <div className="sf-table-wrap">
          <table>
            <caption className="visually-hidden">{t('reviewHistory.list.title')}</caption>
            <thead>
              <tr>
                <th scope="col">{t('reviewHistory.list.columnCommunity')}</th>
                <th scope="col">{t('reviewHistory.list.columnPerformer')}</th>
                <th scope="col">{t('reviewHistory.list.columnCompletedAt')}</th>
                <th scope="col">
                  <span className="visually-hidden">{t('common.columnActions')}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id} data-testid={`review-history-row-${row.id}`}>
                  <td data-testid={`review-history-community-${row.id}`}>
                    {row.communityName || t('reviewHistory.list.communityUnknown')}
                  </td>
                  <td data-testid={`review-history-performer-${row.id}`}>
                    {row.performedByName ||
                      row.performedByEmail ||
                      t('reviewHistory.list.performerUnknown')}
                  </td>
                  <td className="sf-data sf-date">
                    {formatShortDateTime(new Date(row.completedAt), i18n.language)}
                  </td>
                  <td>
                    <div className="sf-actions">
                      <Link
                        to={`/review-history/${row.id}`}
                        className="sf-btn"
                        data-testid={`review-history-open-${row.id}`}
                      >
                        {t('reviewHistory.list.openLink')}
                      </Link>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </main>
  );
}
