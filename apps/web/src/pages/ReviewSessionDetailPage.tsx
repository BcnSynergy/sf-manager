import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate, useParams } from 'react-router';
import { ApiError } from '../api/client';
import {
  completeReviewSession,
  discardReviewSession,
  readReviewSession,
  type ReviewSessionDetail,
} from '../api/review-session';
import { mapReviewFrequencyToLabelKey } from '../checklist-question/review-frequency-labels';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { PageHeader } from '../components/PageHeader';
import { Alert } from '../components/Alert';
import { useActionFocus } from '../components/use-action-focus';
import { useAlertMessage } from '../components/use-alert-message';
import { mapApiErrorToMessageKey } from '../review-session/error-messages';
import { canScan } from '../review-session/qr-reader';
import { ScanCodeDialog } from '../review-session/ScanCodeDialog';

type LoadState = 'loading' | 'loaded' | 'not-found' | 'error';

// review-session-ui spec "Code Entry, Typed or Scanned": a plain text
// input, plus a Scan control (EN-163) where the browser can open a camera.
// A scanned code goes through the same openCode() as a typed one. Submitting
// navigates to the code's answer route rather than resolving inline —
// design.md Decision 10's "four distinct, reload-survivable web routes":
// resolution (and the uniform-rejection-message rendering, spec "Rejected
// Codes Get One Uniform Message") happens on that route's own mount, not
// here, so this page's own LoadState stays about the SESSION, not about
// whatever code was last typed. ELEMENT_CODE_ALPHABET
// (packages/validation/src/inspectable-element) is uppercase-only, so
// uppercasing here is the whole of "case-insensitive" acceptance the spec
// asks for; trimming satisfies the same requirement's whitespace clause.
//
// review-session-ui spec "Complete a Session and Explain Its Gaps": the
// completion 409's `elementCodes` (design.md Decision 2) are rendered as
// links straight to each offending element's answer route — the same route
// the code-entry form above targets, `GET .../elements/:code` being scoped
// by (communityId, elementType) already read off this session (design.md
// Decision 6), so a code named back to the user here resolves identically
// through it. This reuses the existing mark-unreviewed-with-reason path
// (ReviewSessionElementPage.tsx) instead of building a second in-page gap
// form, which the design's own text ("the UI can navigate to them")
// anticipates directly.
export function ReviewSessionDetailPage() {
  const { t } = useTranslation();
  const { headingRef, actionStarted, actionFinished } = useActionFocus();
  const navigate = useNavigate();
  const { sessionId } = useParams<{ sessionId: string }>();

  const [loadState, setLoadState] = useState<LoadState>('loading');
  const [session, setSession] = useState<ReviewSessionDetail | null>(null);

  const [code, setCode] = useState('');
  const [scanning, setScanning] = useState(false);
  const {
    messageKey: codeError,
    key: codeErrorAlertKey,
    show: showCodeError,
    clear: clearCodeError,
  } = useAlertMessage();

  const [pendingComplete, setPendingComplete] = useState(false);
  const [completing, setCompleting] = useState(false);
  const {
    messageKey: completeError,
    key: completeErrorAlertKey,
    show: showCompleteError,
    clear: clearCompleteError,
  } = useAlertMessage();
  const [unreviewedCodes, setUnreviewedCodes] = useState<string[] | null>(null);
  // reviewer-signature T2: the completion was refused for want of a signature.
  const [signatureRequired, setSignatureRequired] = useState(false);

  const [pendingDiscard, setPendingDiscard] = useState(false);
  const [discarding, setDiscarding] = useState(false);
  const {
    messageKey: discardError,
    key: discardErrorAlertKey,
    show: showDiscardError,
    clear: clearDiscardError,
  } = useAlertMessage();

  const loadSession = useCallback(() => {
    if (sessionId === undefined) {
      // Every setState call must live inside a promise continuation, even
      // on this synchronous guard clause — otherwise the react-hooks "no
      // setState directly in an effect" rule fires (mirrors
      // ReviewTemplateDetailPage.tsx's identical guard).
      return Promise.resolve().then(() => {
        setLoadState('error');
      });
    }

    return readReviewSession(sessionId)
      .then((loaded) => {
        setSession(loaded);
        setLoadState('loaded');
      })
      .catch((error: unknown) => {
        if (error instanceof ApiError && error.status === 404) {
          setLoadState('not-found');
          return;
        }
        setLoadState('error');
      });
  }, [sessionId]);

  useEffect(() => {
    void loadSession();
  }, [loadSession]);

  function handleCodeSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    openCode(code);
  }

  // EN-163: a scanned code is opened exactly like a typed one.
  function handleScanned(scanned: string) {
    setScanning(false);
    setCode(scanned);
    openCode(scanned);
  }

  function openCode(raw: string) {
    clearCodeError();

    const trimmed = raw.trim().toUpperCase();
    if (trimmed === '') {
      showCodeError('reviewSession.detail.codeValidationError');
      return;
    }

    navigate(`/review-sessions/${sessionId}/elements/${encodeURIComponent(trimmed)}`);
  }

  function requestComplete() {
    actionStarted();
    clearCompleteError();
    setUnreviewedCodes(null);
    setSignatureRequired(false);
    setPendingComplete(true);
  }

  async function confirmComplete() {
    setPendingComplete(false);
    if (sessionId === undefined) {
      return;
    }
    setCompleting(true);
    try {
      await completeReviewSession(sessionId);
      await loadSession();
    } catch (caughtError) {
      const apiError = caughtError instanceof ApiError ? caughtError : new ApiError(0);
      if (apiError.code === 'UNREVIEWED_ELEMENTS_WITHOUT_REASON') {
        const codes = apiError.extra?.elementCodes;
        setUnreviewedCodes(Array.isArray(codes) ? (codes as string[]) : []);
      }
      setSignatureRequired(apiError.code === 'SIGNATURE_REQUIRED');
      showCompleteError(mapApiErrorToMessageKey(apiError));
    } finally {
      setCompleting(false);
      actionFinished();
    }
  }

  function requestDiscard() {
    actionStarted();
    clearDiscardError();
    setPendingDiscard(true);
  }

  async function confirmDiscard() {
    setPendingDiscard(false);
    if (sessionId === undefined) {
      return;
    }
    setDiscarding(true);
    try {
      await discardReviewSession(sessionId);
      navigate('/review-sessions');
    } catch (caughtError) {
      showDiscardError(
        mapApiErrorToMessageKey(caughtError instanceof ApiError ? caughtError : new ApiError(0)),
      );
      setDiscarding(false);
      actionFinished();
    }
  }

  if (loadState === 'loading') {
    return (
      <main>
        <PageHeader title={t('reviewSession.detail.title')} />
        <p className="sf-empty" data-testid="review-session-detail-loading">
          {t('reviewSession.detail.loading')}
        </p>
      </main>
    );
  }

  if (loadState === 'not-found') {
    return (
      <main>
        <PageHeader title={t('reviewSession.detail.title')} headingRef={headingRef} />
        <p className="sf-empty" data-testid="review-session-detail-not-found">
          {t('reviewSession.detail.notFound')}
        </p>
      </main>
    );
  }

  if (loadState === 'error' || session === null) {
    return (
      <main>
        <PageHeader title={t('reviewSession.detail.title')} headingRef={headingRef} />
        <p className="sf-empty" data-testid="review-session-detail-error">
          {t('reviewSession.detail.error')}
        </p>
      </main>
    );
  }

  const isDraft = session.status === 'draft';
  // Nothing else opens a dialog meanwhile: the draft, and the button that
  // would get focus back, may be gone when the action ends.
  const actionRunning = completing || discarding;

  return (
    <main>
      <PageHeader title={t('reviewSession.detail.title')} headingRef={headingRef}>
        {isDraft && (
          <div className="sf-actions">
            <button
              type="button"
              className="sf-btn sf-btn-primary"
              data-testid="review-session-detail-complete"
              onClick={requestComplete}
              disabled={actionRunning}
            >
              {t('reviewSession.detail.completeLabel')}
            </button>
            <button
              type="button"
              className="sf-btn sf-btn-danger"
              data-testid="review-session-detail-discard"
              onClick={requestDiscard}
              disabled={actionRunning}
            >
              {t('reviewSession.detail.discardLabel')}
            </button>
          </div>
        )}
        {/* review-session-ui spec "The completed session links to its
            document" (EN-245): only the performer reads this view, and a
            performer can always read the document of a session they
            performed, so this link never leads to a 404. A draft has no
            document yet. */}
        {!isDraft && (
          <div className="sf-actions">
            <Link
              to={`/review-history/${sessionId}/document`}
              className="sf-btn"
              data-testid="review-session-detail-document-link"
            >
              {t('reviewSession.detail.documentLink')}
            </Link>
          </div>
        )}
      </PageHeader>

      {isDraft && completeError && (
        <Alert
          key={completeErrorAlertKey}
          tone="danger"
          testId="review-session-detail-complete-error"
          message={t(completeError)}
        />
      )}
      {isDraft && signatureRequired && (
        <p>
          <Link
            to="/my-signature"
            className="sf-btn"
            data-testid="review-session-detail-signature-link"
          >
            {t('reviewSession.detail.mySignatureLink')}
          </Link>
        </p>
      )}
      {isDraft && unreviewedCodes && unreviewedCodes.length > 0 && (
        <div className="sf-panel" data-testid="review-session-detail-unreviewed-gaps">
          <p>{t('reviewSession.detail.unreviewedGapsTitle')}</p>
          <ul className="sf-tags">
            {unreviewedCodes.map((elementCode) => (
              <li key={elementCode}>
                <Link
                  to={`/review-sessions/${sessionId}/elements/${encodeURIComponent(elementCode)}`}
                  className="sf-btn"
                  data-testid={`review-session-detail-gap-link-${elementCode}`}
                >
                  {t('reviewSession.detail.unreviewedGapsElementLink', { code: elementCode })}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
      {isDraft && discardError && (
        <Alert
          key={discardErrorAlertKey}
          tone="danger"
          testId="review-session-detail-discard-error"
          message={t(discardError)}
        />
      )}

      {!isDraft && (
        <div className="sf-alert" data-testid="review-session-detail-completed-notice">
          <span className="sf-alert-icon" aria-hidden="true">
            i
          </span>
          <p>{t('reviewSession.detail.completedNotice')}</p>
        </div>
      )}

      <div className="sf-panel">
        <dl>
          <dt>{t('reviewSession.names.community')}</dt>
          <dd data-testid="review-session-detail-community">
            {session.communityName ?? t('reviewSession.names.communityUnknown')}
          </dd>
          <dt>{t('reviewSession.names.template')}</dt>
          <dd data-testid="review-session-detail-template">
            {session.templateName ?? t('reviewSession.names.templateUnknown')}
          </dd>
          <dt>{t('reviewSession.names.frequency')}</dt>
          <dd data-testid="review-session-detail-frequency">
            {t(
              session.frequency === null
                ? 'reviewSession.names.frequencyUnknown'
                : mapReviewFrequencyToLabelKey(session.frequency),
            )}
          </dd>
          <dt>{t('reviewSession.detail.statusLabel')}</dt>
          <dd data-testid="review-session-detail-status">
            <span className={isDraft ? 'sf-badge sf-badge-draft' : 'sf-badge sf-badge-success'}>
              {t(
                isDraft
                  ? 'reviewSession.detail.statusDraft'
                  : 'reviewSession.detail.statusCompleted',
              )}
            </span>
          </dd>
          <dt>{t('reviewSession.detail.fieldCoverage')}</dt>
          <dd data-testid="review-session-detail-coverage">
            {t('reviewSession.detail.coverageLabel', {
              reviewed: session.coverage.reviewed,
              unreviewed: session.coverage.unreviewed,
            })}
          </dd>
        </dl>
      </div>

      <section className="sf-section" data-testid="review-session-detail-entries">
        <h2>{t('reviewSession.detail.entriesTitle')}</h2>
        {session.entries.length === 0 ? (
          <p className="sf-empty" data-testid="review-session-detail-entries-empty">
            {t('reviewSession.detail.entriesEmpty')}
          </p>
        ) : (
          <div className="sf-table-wrap">
            <table>
              <caption className="visually-hidden">
                {t('reviewSession.detail.entriesTitle')}
              </caption>
              <thead>
                <tr>
                  <th scope="col">{t('reviewSession.names.element')}</th>
                  <th scope="col">{t('reviewSession.detail.columnResult')}</th>
                  <th scope="col">{t('reviewSession.detail.columnObservations')}</th>
                </tr>
              </thead>
              <tbody>
                {session.entries.map((entry) => (
                  <tr
                    key={entry.inspectableElementId}
                    data-testid={`review-session-detail-entry-${entry.inspectableElementId}`}
                  >
                    <td>
                      {entry.elementCode === null ? (
                        t('reviewSession.names.elementUnknown')
                      ) : (
                        <>
                          <span className="sf-data">{entry.elementCode}</span> {entry.elementName}
                        </>
                      )}
                    </td>
                    <td>
                      {entry.reviewed ? (
                        <span className="sf-badge sf-badge-success">
                          {t('reviewSession.detail.entryReviewed')}
                        </span>
                      ) : (
                        <span className="sf-badge sf-badge-warning">
                          {t('reviewSession.detail.entryUnreviewed')}
                        </span>
                      )}
                    </td>
                    <td>{entry.reviewed ? '' : (entry.observations ?? '')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {isDraft && (
        <section className="sf-section">
          <form onSubmit={handleCodeSubmit} noValidate>
            <label htmlFor="review-session-detail-code-input">
              {t('reviewSession.detail.codeLabel')}
            </label>
            <input
              id="review-session-detail-code-input"
              type="text"
              value={code}
              onChange={(event) => setCode(event.target.value)}
              aria-invalid={codeError ? true : undefined}
              aria-describedby={codeError ? 'review-session-detail-code-error' : undefined}
              data-testid="review-session-detail-code-input"
            />
            {codeError && (
              <Alert
                key={codeErrorAlertKey}
                id="review-session-detail-code-error"
                tone="danger"
                testId="review-session-detail-code-error"
                message={t(codeError)}
              />
            )}
            <button
              type="submit"
              className="sf-btn"
              data-testid="review-session-detail-code-submit"
            >
              {t('reviewSession.detail.codeSubmitLabel')}
            </button>
            {canScan() && (
              <button
                type="button"
                className="sf-btn sf-btn-ghost"
                onClick={() => {
                  clearCodeError();
                  setScanning(true);
                }}
                disabled={actionRunning}
                data-testid="review-session-detail-scan"
              >
                {t('reviewSession.detail.scanLabel')}
              </button>
            )}
          </form>
        </section>
      )}

      {scanning && (
        <ScanCodeDialog open onDetected={handleScanned} onClose={() => setScanning(false)} />
      )}

      {/* One dialog mounted at a time — same collision-avoidance rationale
          as ReviewTemplateDetailPage.tsx's Activate/Delete pair. */}
      {pendingComplete && (
        <ConfirmDialog
          tone="primary"
          open={pendingComplete}
          title={t('reviewSession.detail.completeConfirmTitle')}
          message={t('reviewSession.detail.completeConfirmMessage')}
          confirmLabel={t('reviewSession.detail.completeLabel')}
          onConfirm={() => void confirmComplete()}
          onCancel={() => setPendingComplete(false)}
        />
      )}
      {pendingDiscard && (
        <ConfirmDialog
          tone="danger"
          open={pendingDiscard}
          title={t('reviewSession.detail.discardConfirmTitle')}
          message={t('reviewSession.detail.discardConfirmMessage')}
          onConfirm={() => void confirmDiscard()}
          onCancel={() => setPendingDiscard(false)}
        />
      )}
    </main>
  );
}
