import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { ApiError } from '../api/client';
import { listOwnReviewSessions, type OwnReviewSession } from '../api/review-session';
import { mapReviewFrequencyToLabelKey } from '../checklist-question/review-frequency-labels';
import { PageHeader } from '../components/PageHeader';
import { mapApiErrorToMessageKey } from '../review-session/error-messages';
import { formatShortDateTime } from '../review-session/format-date';

type LoadState = 'loading' | 'loaded' | 'error';

// review-session-ui spec "Both Non-Admin Roles Have a Reachable Entry
// Point" + "Pause, Resume and Discard a Draft" ("A resume entry point for a
// session MUST be offered only to the user who opened it"): GET
// /review-sessions is already scoped to the caller's own drafts
// (list-own-review-sessions.use-case.ts, design.md Open Question "drafts
// only"), so this page performs no client-side filtering of its own —
// mirrors CommunityElementsListPage.tsx's precedent of trusting an
// already-scoped list endpoint. Error messages come exclusively from
// mapApiErrorToMessageKey — this page never reads `ApiError.message`.
export function ReviewSessionsPage() {
  const { t, i18n } = useTranslation();
  const [sessions, setSessions] = useState<OwnReviewSession[]>([]);
  const [loadState, setLoadState] = useState<LoadState>('loading');
  const [loadErrorKey, setLoadErrorKey] = useState<string | null>(null);

  const loadSessions = useCallback(() => {
    return listOwnReviewSessions()
      .then((result) => {
        setSessions(result);
        setLoadState('loaded');
        setLoadErrorKey(null);
      })
      .catch((error: unknown) => {
        setLoadErrorKey(
          mapApiErrorToMessageKey(error instanceof ApiError ? error : new ApiError(0)),
        );
        setLoadState('error');
      });
  }, []);

  useEffect(() => {
    void loadSessions();
  }, [loadSessions]);

  if (loadState === 'loading') {
    return (
      <main>
        <PageHeader title={t('reviewSession.entry.title')} />
        <p className="sf-empty" data-testid="review-sessions-loading">
          {t('reviewSession.entry.loading')}
        </p>
      </main>
    );
  }

  if (loadState === 'error') {
    return (
      <main>
        <PageHeader title={t('reviewSession.entry.title')} />
        <p className="sf-empty" data-testid="review-sessions-error">
          {t(loadErrorKey ?? 'common.error.network')}
        </p>
      </main>
    );
  }

  return (
    <main>
      <PageHeader title={t('reviewSession.entry.title')}>
        <div className="sf-actions">
          <Link
            to="/review-sessions/new"
            className="sf-btn sf-btn-primary"
            data-testid="review-sessions-start-link"
          >
            {t('reviewSession.entry.startLink')}
          </Link>
          <Link to="/review-history" className="sf-btn" data-testid="review-history-entry-link">
            {t('reviewSession.entry.historyLink')}
          </Link>
        </div>
      </PageHeader>
      {sessions.length === 0 ? (
        <p className="sf-empty" data-testid="review-sessions-empty">
          {t('reviewSession.entry.empty')}
        </p>
      ) : (
        <div className="sf-table-wrap">
          <table>
            <caption className="visually-hidden">{t('reviewSession.entry.title')}</caption>
            <thead>
              <tr>
                <th scope="col">
                  <span className="visually-hidden">{t('common.columnActions')}</span>
                </th>
                <th scope="col">{t('reviewSession.names.community')}</th>
                <th scope="col">{t('reviewSession.names.template')}</th>
                <th scope="col">{t('reviewSession.names.frequency')}</th>
                <th scope="col">{t('reviewSession.entry.columnStarted')}</th>
              </tr>
            </thead>
            <tbody>
              {sessions.map((session) => (
                <tr key={session.id} data-testid={`review-sessions-row-${session.id}`}>
                  {/* EN-272: first, so a phone shows it without scrolling the
                      table. EN-273 moves it back once a mobile app exists. */}
                  <td>
                    <div className="sf-actions">
                      <Link
                        to={`/review-sessions/${session.id}`}
                        className="sf-btn"
                        data-testid={`review-sessions-resume-${session.id}`}
                      >
                        {t('reviewSession.entry.resumeLink')}
                      </Link>
                    </div>
                  </td>
                  <td>{session.communityName ?? t('reviewSession.names.communityUnknown')}</td>
                  <td>{session.templateName ?? t('reviewSession.names.templateUnknown')}</td>
                  <td>
                    {t(
                      session.frequency === null
                        ? 'reviewSession.names.frequencyUnknown'
                        : mapReviewFrequencyToLabelKey(session.frequency),
                    )}
                  </td>
                  <td className="sf-data sf-date">
                    {formatShortDateTime(new Date(session.startedAt), i18n.language)}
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
