import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useParams } from 'react-router';
import { listChecklistQuestions, type ChecklistQuestion } from '../api/checklist-question';
import { ApiError } from '../api/client';
import {
  activateReviewTemplate,
  listReviewTemplates,
  readReviewTemplate,
  setReviewTemplateQuestions,
  softDeleteDraftReviewTemplate,
  type ReviewTemplate,
} from '../api/review-template';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { PageHeader } from '../components/PageHeader';
import { Alert } from '../components/Alert';
import { useActionFocus } from '../components/use-action-focus';
import { useAlertMessage } from '../components/use-alert-message';
import { mapElementTypeToLabelKey } from '../inspectable-element/element-type-labels';
import { mapReviewFrequencyToLabelKey } from '../checklist-question/review-frequency-labels';
import { mapApiErrorToMessageKey } from '../review-template/error-messages';
import {
  mapTemplateStatusToBadgeClass,
  mapTemplateStatusToLabelKey,
} from '../review-template/template-status-labels';

type LoadState = 'loading' | 'loaded' | 'not-found' | 'error';

// design.md Decision 9 — "the builder is one page with an inline picker".
// This single route (/review-templates/:templateId) renders one of two
// shapes depending on `template.status` (design.md Decision 5's `status`
// discriminant, spec.md "Frozen Versions Are Read-Only"):
//
//  - `draft`: an editable builder — an ordered "selected" panel (add/
//    remove/reorder + Save) plus an inline "available" picker panel
//    pre-filtered by the template's own `frequency` with a "show all
//    frequencies" toggle (spec "Draft Builder Selects and Orders
//    Questions"), a Delete control (spec "Delete Control Applies to
//    Drafts Only"), and an Activate action behind a ConfirmDialog whose
//    copy names the lineage's currently `active` version being retired —
//    resolved via `listReviewTemplates()` (the "list-and-select"
//    precedent from InspectableElementEditPage.tsx, adding no new API
//    surface, per design.md Decision 9).
//  - `active` / `retired`: a read-only render of `template.questions` (the
//    frozen snapshot for frozen statuses, the live pool text for a draft)
//    with NO picker, reorder, rename or re-activate control anywhere
//    (spec "No editing controls on a frozen version") and NO delete
//    control (spec "No delete control on frozen versions").
//
// No standalone "retire" control exists anywhere on this page — retirement
// is only ever a side effect of activating a successor (spec "No
// Standalone Retire Control").
const ACTIVATE_UNSAVED_HINT_ID = 'review-template-detail-activate-unsaved';

export function ReviewTemplateDetailPage() {
  const { t } = useTranslation();
  // One per heading: the page's actions, the chosen questions, the picker.
  const {
    headingRef: pageHeadingRef,
    actionStarted: pageActionStarted,
    actionFinished: pageActionFinished,
  } = useActionFocus();
  const {
    headingRef: questionsHeadingRef,
    actionStarted: questionsActionStarted,
    actionFinished: questionsActionFinished,
  } = useActionFocus();
  const {
    headingRef: pickerHeadingRef,
    actionStarted: pickerActionStarted,
    actionFinished: pickerActionFinished,
  } = useActionFocus();
  const navigate = useNavigate();
  const { templateId } = useParams<{ templateId: string }>();

  const [loadState, setLoadState] = useState<LoadState>('loading');
  const [template, setTemplate] = useState<ReviewTemplate | null>(null);
  const [selectedQuestionIds, setSelectedQuestionIds] = useState<string[]>([]);
  const [selectedQuestionText, setSelectedQuestionText] = useState<Map<string, string>>(new Map());

  const [pool, setPool] = useState<ChecklistQuestion[]>([]);
  const [poolLoaded, setPoolLoaded] = useState(false);
  const [showAllFrequencies, setShowAllFrequencies] = useState(false);

  const [currentActiveVersion, setCurrentActiveVersion] = useState<number | null>(null);

  const [saving, setSaving] = useState(false);
  const {
    messageKey: saveError,
    key: saveErrorAlertKey,
    show: showSaveError,
    clear: clearSaveError,
  } = useAlertMessage();

  const [pendingActivate, setPendingActivate] = useState(false);
  const [activating, setActivating] = useState(false);
  const {
    messageKey: activateError,
    key: activateErrorAlertKey,
    show: showActivateError,
    clear: clearActivateError,
  } = useAlertMessage();

  const [pendingDelete, setPendingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const {
    messageKey: deleteError,
    key: deleteErrorAlertKey,
    show: showDeleteError,
    clear: clearDeleteError,
  } = useAlertMessage();

  const applyTemplate = useCallback((loaded: ReviewTemplate) => {
    setTemplate(loaded);
    const orderedQuestions = [...loaded.questions].sort((a, b) => a.order - b.order);
    setSelectedQuestionIds(orderedQuestions.map((question) => question.questionId));
    setSelectedQuestionText(
      new Map(orderedQuestions.map((question) => [question.questionId, question.text])),
    );
  }, []);

  const loadAll = useCallback(() => {
    if (templateId === undefined) {
      // Every setState call must live inside a promise continuation, even
      // on this synchronous guard clause — otherwise the react-hooks "no
      // setState directly in an effect" rule fires (mirrors
      // ChecklistQuestionEditPage.tsx's identical guard).
      return Promise.resolve().then(() => {
        setLoadState('error');
      });
    }

    return readReviewTemplate(templateId)
      .then((loaded) => {
        applyTemplate(loaded);
        setLoadState('loaded');

        if (loaded.status !== 'draft') {
          return undefined;
        }

        // Only a draft needs the live pool (for the picker) and the
        // lineage's current active version (for the activate confirm
        // copy) — a frozen version renders purely from its own snapshot.
        return Promise.all([
          listChecklistQuestions().then((questions) => {
            setPool(questions);
            setPoolLoaded(true);
          }),
          listReviewTemplates().then((templates) => {
            const active = templates.find(
              (candidate) =>
                candidate.elementType === loaded.elementType &&
                candidate.frequency === loaded.frequency &&
                candidate.status === 'active',
            );
            setCurrentActiveVersion(active?.version ?? null);
          }),
        ]).then(() => undefined);
      })
      .catch((error: unknown) => {
        if (error instanceof ApiError && error.status === 404) {
          setLoadState('not-found');
          return;
        }
        setLoadState('error');
      });
  }, [templateId, applyTemplate]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  function addQuestion(question: ChecklistQuestion) {
    pickerActionStarted();
    setSelectedQuestionIds((current) => [...current, question.id]);
    setSelectedQuestionText((current) => new Map(current).set(question.id, question.text));
    pickerActionFinished();
  }

  function removeQuestion(questionId: string) {
    questionsActionStarted();
    setSelectedQuestionIds((current) => current.filter((id) => id !== questionId));
    questionsActionFinished();
  }

  function moveQuestion(questionId: string, direction: -1 | 1) {
    questionsActionStarted();
    setSelectedQuestionIds((current) => {
      const index = current.indexOf(questionId);
      const targetIndex = index + direction;
      if (index === -1 || targetIndex < 0 || targetIndex >= current.length) {
        return current;
      }
      const next = [...current];
      const [moved] = next.splice(index, 1);
      next.splice(targetIndex, 0, moved as string);
      return next;
    });
    questionsActionFinished();
  }

  async function handleSave() {
    if (templateId === undefined) {
      return;
    }
    pickerActionStarted();
    clearSaveError();
    setSaving(true);
    try {
      const updated = await setReviewTemplateQuestions(templateId, selectedQuestionIds);
      applyTemplate(updated);
    } catch (caughtError) {
      showSaveError(
        mapApiErrorToMessageKey(caughtError instanceof ApiError ? caughtError : new ApiError(0)),
      );
    } finally {
      setSaving(false);
      pickerActionFinished();
    }
  }

  function requestActivate() {
    pageActionStarted();
    clearActivateError();
    setPendingActivate(true);
  }

  async function confirmActivate() {
    setPendingActivate(false);
    if (templateId === undefined) {
      return;
    }
    setActivating(true);
    try {
      await activateReviewTemplate(templateId);
      const refreshed = await readReviewTemplate(templateId);
      applyTemplate(refreshed);
    } catch (caughtError) {
      showActivateError(
        mapApiErrorToMessageKey(caughtError instanceof ApiError ? caughtError : new ApiError(0)),
      );
    } finally {
      setActivating(false);
      pageActionFinished();
    }
  }

  function requestDelete() {
    pageActionStarted();
    clearDeleteError();
    setPendingDelete(true);
  }

  async function confirmDelete() {
    setPendingDelete(false);
    if (templateId === undefined) {
      return;
    }
    setDeleting(true);
    try {
      await softDeleteDraftReviewTemplate(templateId);
      navigate('/review-templates');
    } catch (caughtError) {
      showDeleteError(
        mapApiErrorToMessageKey(caughtError instanceof ApiError ? caughtError : new ApiError(0)),
      );
      setDeleting(false);
      pageActionFinished();
    }
  }

  if (loadState === 'loading') {
    return (
      <main>
        <PageHeader title={t('reviewTemplate.detail.title')} />
        <p className="sf-empty" data-testid="review-template-detail-loading">
          {t('reviewTemplate.list.loading')}
        </p>
      </main>
    );
  }

  if (loadState === 'not-found') {
    return (
      <main>
        <PageHeader title={t('reviewTemplate.detail.title')} />
        <p className="sf-empty" data-testid="review-template-detail-not-found">
          {t('reviewTemplate.detail.notFound')}
        </p>
      </main>
    );
  }

  if (loadState === 'error' || template === null) {
    return (
      <main>
        <PageHeader title={t('reviewTemplate.detail.title')} />
        <p className="sf-empty" data-testid="review-template-detail-error-state">
          {t('common.error.network')}
        </p>
      </main>
    );
  }

  const isDraft = template.status === 'draft';
  // One action at a time: the other one would act on a draft that is going away.
  const actionRunning = activating || deleting;

  // Pre-filter the available panel by the template's own frequency
  // (spec "Frequency pre-filter is a default, not a lock") — the toggle
  // reveals questions tagged only for other frequencies without ever
  // making the pre-filter a hard restriction on selection.
  const availableQuestions = pool.filter(
    (question) =>
      !selectedQuestionIds.includes(question.id) &&
      (showAllFrequencies || question.frequencies.includes(template.frequency)),
  );

  // EN-73: Activate freezes the last *saved* selection, so while the picker
  // holds changes that are not saved yet it is disabled and says why;
  // otherwise activation would silently drop them.
  const savedQuestionIds = [...template.questions]
    .sort((a, b) => a.order - b.order)
    .map((question) => question.questionId);
  const hasUnsavedSelection =
    savedQuestionIds.length !== selectedQuestionIds.length ||
    savedQuestionIds.some((id, index) => id !== selectedQuestionIds[index]);

  const activateMessage =
    currentActiveVersion === null
      ? t('reviewTemplate.detail.activateConfirmMessageFirst')
      : t('reviewTemplate.detail.activateConfirmMessageWithRetirement', {
          version: currentActiveVersion,
        });

  return (
    <main>
      <PageHeader title={t('reviewTemplate.detail.title')} headingRef={pageHeadingRef}>
        {isDraft && (
          <div className="sf-actions">
            <button
              type="button"
              className="sf-btn sf-btn-primary"
              data-testid="review-template-detail-activate"
              onClick={requestActivate}
              disabled={actionRunning || hasUnsavedSelection}
              aria-describedby={hasUnsavedSelection ? ACTIVATE_UNSAVED_HINT_ID : undefined}
            >
              {t('reviewTemplate.detail.activateLabel')}
            </button>
            <button
              type="button"
              className="sf-btn sf-btn-danger"
              data-testid="review-template-detail-delete"
              onClick={requestDelete}
              disabled={actionRunning}
            >
              {t('reviewTemplate.detail.deleteLabel')}
            </button>
          </div>
        )}
      </PageHeader>

      {isDraft && hasUnsavedSelection && (
        <p
          id={ACTIVATE_UNSAVED_HINT_ID}
          // A disabled button cannot take focus, so its aria-describedby is
          // only heard while reading the page; role="status" also announces
          // the hint politely as soon as it appears.
          role="status"
          className="sf-badge sf-badge-notice"
          data-testid="review-template-detail-activate-unsaved"
        >
          {t('reviewTemplate.detail.activateUnsavedHint')}
        </p>
      )}
      {isDraft && activateError && (
        <Alert
          key={activateErrorAlertKey}
          tone="danger"
          testId="review-template-detail-activate-error"
          message={t(activateError)}
        />
      )}
      {isDraft && deleteError && (
        <Alert
          key={deleteErrorAlertKey}
          tone="danger"
          testId="review-template-detail-delete-error"
          message={t(deleteError)}
        />
      )}

      <div className="sf-panel">
        <dl>
          <dt>{t('reviewTemplate.detail.nameLabel')}</dt>
          <dd data-testid="review-template-detail-name">{template.name}</dd>
          <dt>{t('reviewTemplate.detail.typeLabel')}</dt>
          <dd data-testid="review-template-detail-type">
            {t(mapElementTypeToLabelKey(template.elementType))}
          </dd>
          <dt>{t('reviewTemplate.detail.frequencyLabel')}</dt>
          <dd data-testid="review-template-detail-frequency">
            {t(mapReviewFrequencyToLabelKey(template.frequency))}
          </dd>
          <dt>{t('reviewTemplate.detail.versionLabel')}</dt>
          <dd
            className={template.version === null ? undefined : 'sf-data'}
            data-testid="review-template-detail-version"
          >
            {template.version ?? t('reviewTemplate.list.noVersion')}
          </dd>
          <dt>{t('reviewTemplate.detail.statusLabel')}</dt>
          <dd data-testid="review-template-detail-status">
            <span className={mapTemplateStatusToBadgeClass(template.status)}>
              {t(mapTemplateStatusToLabelKey(template.status))}
            </span>
          </dd>
        </dl>
      </div>

      <section className="sf-section" data-testid="review-template-detail-questions">
        <h2 ref={questionsHeadingRef} tabIndex={-1}>
          {t('reviewTemplate.detail.questionsTitle')}
        </h2>
        {selectedQuestionIds.length === 0 ? (
          <p className="sf-empty" data-testid="review-template-detail-questions-empty">
            {t('reviewTemplate.detail.questionsEmpty')}
          </p>
        ) : (
          // An <ol>: the order is the template's question order.
          <ol className="sf-stack">
            {selectedQuestionIds.map((questionId, index) => (
              <li
                key={questionId}
                className="sf-panel"
                data-testid={`review-template-detail-question-${questionId}`}
              >
                <div className="sf-panel-header">
                  <span>{selectedQuestionText.get(questionId) ?? ''}</span>
                  {isDraft && (
                    <div className="sf-actions">
                      <button
                        type="button"
                        className="sf-btn sf-btn-ghost"
                        data-testid={`review-template-detail-question-up-${questionId}`}
                        onClick={() => moveQuestion(questionId, -1)}
                        disabled={index === 0 || saving}
                      >
                        {t('reviewTemplate.detail.moveUp')}
                      </button>
                      <button
                        type="button"
                        className="sf-btn sf-btn-ghost"
                        data-testid={`review-template-detail-question-down-${questionId}`}
                        onClick={() => moveQuestion(questionId, 1)}
                        disabled={index === selectedQuestionIds.length - 1 || saving}
                      >
                        {t('reviewTemplate.detail.moveDown')}
                      </button>
                      <button
                        type="button"
                        className="sf-btn sf-btn-ghost"
                        data-testid={`review-template-detail-question-remove-${questionId}`}
                        onClick={() => removeQuestion(questionId)}
                        disabled={saving}
                      >
                        {t('reviewTemplate.detail.removeQuestion')}
                      </button>
                    </div>
                  )}
                </div>
              </li>
            ))}
          </ol>
        )}
      </section>

      {isDraft && (
        <section className="sf-section" data-testid="review-template-detail-picker">
          <h2 ref={pickerHeadingRef} tabIndex={-1}>
            {t('reviewTemplate.detail.pickerTitle')}
          </h2>
          <label htmlFor="review-template-detail-show-all-frequencies">
            <input
              id="review-template-detail-show-all-frequencies"
              type="checkbox"
              checked={showAllFrequencies}
              onChange={(event) => setShowAllFrequencies(event.target.checked)}
              data-testid="review-template-detail-show-all-frequencies"
            />
            {t('reviewTemplate.detail.showAllFrequencies')}
          </label>
          {poolLoaded && pool.length === 0 ? (
            <p className="sf-empty" data-testid="review-template-detail-pool-empty">
              {t('reviewTemplate.detail.poolEmpty')}
            </p>
          ) : (
            <ul className="sf-stack">
              {availableQuestions.map((question) => (
                <li
                  key={question.id}
                  className="sf-panel"
                  data-testid={`review-template-detail-picker-item-${question.id}`}
                >
                  <div className="sf-panel-header">
                    <span>{question.text}</span>
                    <button
                      type="button"
                      className="sf-btn"
                      data-testid={`review-template-detail-picker-add-${question.id}`}
                      onClick={() => addQuestion(question)}
                      disabled={saving}
                    >
                      {t('reviewTemplate.detail.addQuestion')}
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
          {saveError && (
            <Alert
              key={saveErrorAlertKey}
              tone="danger"
              testId="review-template-detail-save-error"
              message={t(saveError)}
            />
          )}
          {/* Secondary on purpose: Activate in the page header is the one
              primary action of a draft. */}
          <div className="sf-actions">
            <button
              type="button"
              className="sf-btn"
              data-testid="review-template-detail-save"
              onClick={() => void handleSave()}
              disabled={saving}
            >
              {t('reviewTemplate.detail.saveLabel')}
            </button>
          </div>
        </section>
      )}

      {/* Mounted conditionally, one at a time, rather than always-mounted
          with `open={boolean}` — ConfirmDialog's data-testid is a fixed
          "confirm-dialog" string shared by every caller, so two permanently
          mounted instances would collide on it. This isn't the first page
          with two confirmation flows: CommunityDetailPage has the same
          shape (two AssignmentSections, each with its own ConfirmDialog)
          and resolves the collision by scoping queries with `within()`
          against each section's own container. That approach doesn't
          transfer here — Activate and Delete share the page header's
          actions with no equivalent container boundary — so this page
          scopes the collision by only ever having one dialog mounted
          instead. */}
      {pendingActivate && (
        <ConfirmDialog
          tone="primary"
          open={pendingActivate}
          title={t('reviewTemplate.detail.activateConfirmTitle')}
          message={activateMessage}
          onConfirm={() => void confirmActivate()}
          onCancel={() => setPendingActivate(false)}
        />
      )}
      {pendingDelete && (
        <ConfirmDialog
          tone="danger"
          open={pendingDelete}
          title={t('reviewTemplate.detail.deleteConfirmTitle')}
          message={t('reviewTemplate.detail.deleteConfirmMessage')}
          onConfirm={() => void confirmDelete()}
          onCancel={() => setPendingDelete(false)}
        />
      )}
    </main>
  );
}
