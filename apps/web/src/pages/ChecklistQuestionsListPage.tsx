import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import type { ElementType } from '@sf-manager/validation';
import { ApiError } from '../api/client';
import {
  listChecklistQuestions,
  softDeleteChecklistQuestion,
  type ChecklistQuestion,
} from '../api/checklist-question';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { PageHeader } from '../components/PageHeader';
import { Alert } from '../components/Alert';
import { useActionFocus } from '../components/use-action-focus';
import { useAlertMessage } from '../components/use-alert-message';
import { mapElementTypeToLabelKey } from '../inspectable-element/element-type-labels';
import { mapApiErrorToMessageKey } from '../checklist-question/error-messages';
import { mapReviewFrequencyToLabelKey } from '../checklist-question/review-frequency-labels';

type LoadState = 'loading' | 'loaded' | 'error';

// spec.md "List the Question Pool": grouped by elementType, distinct
// loading/empty/error states (never a blank screen); the list request
// already excludes soft-deleted questions (ADR-010,
// SoftDeletableRepository), so this page performs no client-side filtering
// of its own beyond grouping (mirrors CommunityElementsListPage.tsx's
// precedent). `text` is rendered verbatim, never through t() (spec
// "Question Text Is Rendered Verbatim"). `elementType`/frequency render
// exclusively through their label maps (spec "Element Type and Frequency
// Label Mapping"). Soft-delete here is confirmed via ConfirmDialog and its
// copy MUST NOT imply a blocking dependency check (spec "Confirmed
// Soft-Delete" — deletion is never blocked).
export function ChecklistQuestionsListPage() {
  const { t } = useTranslation();
  const { headingRef, actionStarted, actionFinished } = useActionFocus();
  const [questions, setQuestions] = useState<ChecklistQuestion[]>([]);
  const [loadState, setLoadState] = useState<LoadState>('loading');
  const [loadErrorKey, setLoadErrorKey] = useState<string | null>(null);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const {
    messageKey: deleteErrorKey,
    key: deleteErrorAlertKey,
    show: showDeleteError,
    clear: clearDeleteError,
  } = useAlertMessage();
  // EN-307: a list, because requests for several rows can overlap.
  const [deletingIds, setDeletingIds] = useState<string[]>([]);

  // Mirrors CommunityElementsListPage.tsx's mount-effect pattern: a
  // .then/.catch chain (not async/await) so every setState call lives
  // inside a promise continuation, satisfying the react-hooks "no setState
  // directly in an effect" rule.
  const loadQuestions = useCallback(() => {
    return listChecklistQuestions()
      .then((result) => {
        setQuestions(result);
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
    void loadQuestions();
  }, [loadQuestions]);

  function requestDelete(id: string) {
    actionStarted();
    clearDeleteError();
    setPendingDeleteId(id);
  }

  async function confirmDelete() {
    const id = pendingDeleteId;
    setPendingDeleteId(null);
    if (id === null) {
      return;
    }

    setDeletingIds((current) => [...current, id]);
    try {
      await softDeleteChecklistQuestion(id);
      setQuestions((current) => current.filter((question) => question.id !== id));
    } catch (caughtError) {
      showDeleteError(
        mapApiErrorToMessageKey(caughtError instanceof ApiError ? caughtError : new ApiError(0)),
      );
    } finally {
      setDeletingIds((current) => current.filter((runningId) => runningId !== id));
      actionFinished();
    }
  }

  if (loadState === 'loading') {
    return (
      <main>
        <PageHeader title={t('checklistQuestion.list.title')} />
        <p className="sf-empty" data-testid="checklist-question-list-loading">
          {t('checklistQuestion.list.loading')}
        </p>
      </main>
    );
  }

  if (loadState === 'error') {
    return (
      <main>
        <PageHeader title={t('checklistQuestion.list.title')} headingRef={headingRef} />
        <p className="sf-empty" data-testid="checklist-question-list-error">
          {t(loadErrorKey ?? 'common.error.network')}
        </p>
      </main>
    );
  }

  const questionsByElementType = new Map<ElementType, ChecklistQuestion[]>();
  for (const question of questions) {
    const group = questionsByElementType.get(question.elementType);
    if (group) {
      group.push(question);
    } else {
      questionsByElementType.set(question.elementType, [question]);
    }
  }

  return (
    <main>
      <PageHeader title={t('checklistQuestion.list.title')} headingRef={headingRef}>
        <Link
          to="/checklist-questions/new"
          className="sf-btn sf-btn-primary"
          data-testid="checklist-question-list-create-link"
        >
          {t('checklistQuestion.list.createLink')}
        </Link>
      </PageHeader>
      {deleteErrorKey && (
        <Alert
          key={deleteErrorAlertKey}
          tone="danger"
          testId="checklist-question-list-delete-error"
          message={t(deleteErrorKey)}
        />
      )}
      {questions.length === 0 ? (
        <p className="sf-empty" data-testid="checklist-question-list-empty">
          {t('checklistQuestion.list.empty')}
        </p>
      ) : (
        [...questionsByElementType.entries()].map(([elementType, groupQuestions]) => (
          <section
            key={elementType}
            className="sf-section"
            data-testid={`checklist-question-group-${elementType}`}
          >
            <h2>{t(mapElementTypeToLabelKey(elementType))}</h2>
            <div className="sf-table-wrap">
              <table>
                <caption className="visually-hidden">
                  {t(mapElementTypeToLabelKey(elementType))}
                </caption>
                <thead>
                  <tr>
                    <th scope="col">{t('checklistQuestion.list.columnText')}</th>
                    <th scope="col">{t('checklistQuestion.list.columnFrequencies')}</th>
                    <th scope="col">{t('checklistQuestion.list.columnActions')}</th>
                  </tr>
                </thead>
                <tbody>
                  {groupQuestions.map((question) => (
                    <tr
                      key={question.id}
                      data-testid={`checklist-question-list-row-${question.id}`}
                    >
                      <td>{question.text}</td>
                      <td>
                        <ul className="sf-tags">
                          {question.frequencies.map((frequency) => (
                            <li
                              key={frequency}
                              className="sf-badge"
                              data-testid={`checklist-question-frequency-tag-${question.id}-${frequency}`}
                            >
                              {t(mapReviewFrequencyToLabelKey(frequency))}
                            </li>
                          ))}
                        </ul>
                      </td>
                      <td>
                        <div className="sf-actions">
                          <Link
                            to={`/checklist-questions/${question.id}/edit`}
                            className="sf-btn"
                            data-testid={`checklist-question-list-edit-${question.id}`}
                          >
                            {t('checklistQuestion.list.editLink')}
                          </Link>
                          <button
                            type="button"
                            className="sf-btn sf-btn-danger"
                            data-testid={`checklist-question-list-delete-${question.id}`}
                            disabled={deletingIds.includes(question.id)}
                            onClick={() => requestDelete(question.id)}
                          >
                            {t('checklistQuestion.list.delete')}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        ))
      )}
      <ConfirmDialog
        tone="danger"
        open={pendingDeleteId !== null}
        title={t('checklistQuestion.list.deleteConfirmTitle')}
        message={t('checklistQuestion.list.deleteConfirmMessage')}
        onConfirm={() => void confirmDelete()}
        onCancel={() => setPendingDeleteId(null)}
      />
    </main>
  );
}
