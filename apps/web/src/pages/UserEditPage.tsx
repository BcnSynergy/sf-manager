import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useParams } from 'react-router';
import {
  updateUserSchema,
  isMaintenanceRole,
  roleSchema,
  type ManagerCapability,
  type Role,
} from '@sf-manager/validation';
import { ApiError } from '../api/client';
import { listMaintenanceCompanies, type MaintenanceCompany } from '../api/maintenance-company';
import { listUsers, updateUser } from '../api/users';
import { useAuth } from '../auth/AuthProvider';
import { PageHeader } from '../components/PageHeader';
import { Alert } from '../components/Alert';
import { useActionFocus } from '../components/use-action-focus';
import { useAlertMessage } from '../components/use-alert-message';
import { mapApiErrorToMessageKey } from '../users/error-messages';
import {
  failingUserFields,
  USER_FIELD_ERROR_KEYS,
  type UserFieldName,
} from '../users/field-errors';
import { mapRoleToLabelKey } from '../users/role-labels';

const ROLE_OPTIONS = roleSchema.options;

type LoadState = 'loading' | 'loaded' | 'not-found' | 'error';

// spec.md "Edit User": no `GET /users/:id` exists (design.md Decision 5), so
// the page fetches listUsers() and selects the row by :id client-side. If
// the id is genuinely absent from a successfully-fetched list (deactivated
// or gone), the page renders a not-found state, per Decision 5's "no silent
// redirect". If listUsers() itself rejects (network/API failure), that's a
// distinct 'error' state — telling an admin a real user "could not be
// found" during a transient failure would be misleading — reusing
// mapApiErrorToMessageKey's network-error key (spec "No Server-Message
// String Coupling"). Only email, full name and role are editable, no password field
// (spec). The role field is disabled on the admin's own row, mirroring
// UsersListPage's deactivate-button self-guard (design.md "Data Flow —
// deactivate"). Server-side rejection is mapped exclusively through
// mapApiErrorToMessageKey; this page never reads ApiError.message.
//
// maintenance-company user-admin-ui spec "Role-Conditional Company
// Selector" / "Maintenance Company Rendered By Name" / design.md
// Decision 7: the company list is fetched once on mount, in parallel with
// (never sequential to) listUsers() — neither effect awaits the other. The
// selector appears/is required only while `isMaintenanceRole(role)` and is
// preselected to the found row's `maintenanceCompanyId`, displayed by name
// via the `<option>` labels sourced from the same fetched list. This page
// always submits email+role in full (existing pattern), and now also always
// submits `maintenanceCompanyId` whenever the CURRENT role is
// maintenance-side — never a stale value carried over from before a role
// change away from maintenance, which clears the selection immediately.
export function UserEditPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { id } = useParams<{ id: string }>();
  const { user: currentUser } = useAuth();
  const [loadState, setLoadState] = useState<LoadState>('loading');
  const [email, setEmail] = useState('');
  const [fullName, setFullName] = useState('');
  const [role, setRole] = useState<Role>('SYSTEM_ADMIN');
  const [companyId, setCompanyId] = useState('');
  const [companies, setCompanies] = useState<MaintenanceCompany[]>([]);
  const [canViewAllReviews, setCanViewAllReviews] = useState(false);
  const {
    messageKey: error,
    key: errorAlertKey,
    show: showError,
    clear: clearError,
  } = useAlertMessage();
  const [fieldErrors, setFieldErrors] = useState<Set<UserFieldName>>(new Set());
  const [submitting, setSubmitting] = useState(false);
  const { actionStarted, actionFinished } = useActionFocus();

  useEffect(() => {
    let cancelled = false;

    listUsers()
      .then((users) => {
        if (cancelled) {
          return;
        }
        const found = users.find((candidate) => candidate.id === id);
        if (!found) {
          setLoadState('not-found');
          return;
        }
        setEmail(found.email);
        setFullName(found.fullName);
        setRole(found.role);
        setCompanyId(found.maintenanceCompanyId ?? '');
        // review-history-manager-capability design.md Decision 7: the `?? []`
        // guard is deliberate, not defensive filler — apiFetch's response is
        // not runtime-validated, so a version-skewed API response could omit
        // the field, and an unguarded `.includes()` on `undefined` would
        // throw inside this effect.
        setCanViewAllReviews((found.managerCapabilities ?? []).includes('VIEW_ALL_REVIEWS'));
        setLoadState('loaded');
      })
      .catch(() => {
        if (!cancelled) {
          setLoadState('error');
        }
      });

    return () => {
      cancelled = true;
    };
  }, [id]);

  useEffect(() => {
    let cancelled = false;

    listMaintenanceCompanies()
      .then((result) => {
        if (!cancelled) {
          setCompanies(result);
        }
      })
      .catch(() => {
        // A failed company-list fetch just leaves the selector's options
        // empty; see UserCreatePage.tsx's identical rationale.
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const isSelf = id !== undefined && id === currentUser?.id;

  // user-admin-ui spec "Edit User" (EN-291), as on the create form (EN-205):
  // editing a marked field clears its own mark; the alert points to the
  // marked fields, so it goes with the last one.
  function clearFieldError(field: UserFieldName) {
    if (!fieldErrors.has(field)) {
      return;
    }
    const remaining = new Set(fieldErrors);
    remaining.delete(field);
    setFieldErrors(remaining);
    if (remaining.size === 0) {
      clearError();
    }
  }

  function handleRoleChange(event: ChangeEvent<HTMLSelectElement>) {
    const nextRole = event.target.value as Role;
    setRole(nextRole);
    if (!isMaintenanceRole(nextRole)) {
      setCompanyId('');
      clearFieldError('maintenanceCompanyId');
    }
    // design.md Decision 7: resets to unchecked (never remembers the
    // pre-change value), mirroring the maintenance-company selector's reset
    // above — a deliberate, accepted consequence, not an oversight.
    if (nextRole !== 'MANAGER') {
      setCanViewAllReviews(false);
    }
  }

  const showCompanySelector = isMaintenanceRole(role);
  const showCapabilityToggle = role === 'MANAGER';

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    clearError();

    // design.md Decision 6/7: ALWAYS submits the array while the CURRENT
    // role is MANAGER — including `[]` — so a revoke arrives explicitly
    // rather than being swallowed by the shipped "field absent means
    // unchanged" partial-PATCH contract; never a stale value carried across
    // a role change away from MANAGER.
    const managerCapabilities: ManagerCapability[] | undefined = showCapabilityToggle
      ? canViewAllReviews
        ? ['VIEW_ALL_REVIEWS']
        : []
      : undefined;

    const result = updateUserSchema.safeParse({
      email,
      fullName,
      role,
      maintenanceCompanyId: showCompanySelector ? companyId : undefined,
      managerCapabilities,
    });
    if (!result.success) {
      setFieldErrors(failingUserFields(result.error.issues));
      showError('users.edit.validationError');
      return;
    }
    setFieldErrors(new Set());

    if (!id) {
      return;
    }

    actionStarted();
    setSubmitting(true);
    try {
      await updateUser(id, result.data);
      navigate('/users');
    } catch (caughtError) {
      showError(
        mapApiErrorToMessageKey(caughtError instanceof ApiError ? caughtError : new ApiError(0)),
      );
      setSubmitting(false);
      actionFinished();
    }
  }

  if (loadState === 'loading') {
    return (
      <main>
        <PageHeader title={t('users.edit.title')} />
        <p className="sf-empty" data-testid="user-edit-loading">
          {t('users.list.loading')}
        </p>
      </main>
    );
  }

  if (loadState === 'not-found') {
    return (
      <main>
        <PageHeader title={t('users.edit.title')} />
        <p className="sf-empty" data-testid="user-edit-not-found">
          {t('users.edit.notFound')}
        </p>
      </main>
    );
  }

  if (loadState === 'error') {
    return (
      <main>
        <PageHeader title={t('users.edit.title')} />
        <p className="sf-empty" data-testid="user-edit-error-state">
          {t('common.error.network')}
        </p>
      </main>
    );
  }

  return (
    <main>
      <PageHeader title={t('users.edit.title')} />
      {/* noValidate: validation messages are ours (i18n-driven), not the
          browser's native, locale-inconsistent constraint-validation UI */}
      <form className="sf-form" onSubmit={handleSubmit} noValidate>
        <div className="sf-field">
          <label htmlFor="user-edit-email-input">{t('users.edit.emailLabel')}</label>
          <input
            id="user-edit-email-input"
            type="email"
            value={email}
            onChange={(event) => {
              setEmail(event.target.value);
              clearFieldError('email');
            }}
            aria-invalid={fieldErrors.has('email')}
            aria-describedby={fieldErrors.has('email') ? 'user-edit-email-error' : undefined}
            data-testid="user-edit-email"
          />
          {fieldErrors.has('email') && (
            <p
              id="user-edit-email-error"
              className="sf-field-error"
              data-testid="user-edit-email-error"
            >
              {t(USER_FIELD_ERROR_KEYS.email)}
            </p>
          )}
        </div>
        <div className="sf-field">
          <label htmlFor="user-edit-full-name-input">{t('users.edit.fullNameLabel')}</label>
          <input
            id="user-edit-full-name-input"
            type="text"
            autoComplete="name"
            value={fullName}
            onChange={(event) => {
              setFullName(event.target.value);
              clearFieldError('fullName');
            }}
            aria-invalid={fieldErrors.has('fullName')}
            aria-describedby={fieldErrors.has('fullName') ? 'user-edit-full-name-error' : undefined}
            data-testid="user-edit-full-name"
          />
          {fieldErrors.has('fullName') && (
            <p
              id="user-edit-full-name-error"
              className="sf-field-error"
              data-testid="user-edit-full-name-error"
            >
              {t(USER_FIELD_ERROR_KEYS.fullName)}
            </p>
          )}
        </div>
        <div className="sf-field">
          <label htmlFor="user-edit-role-input">{t('users.edit.roleLabel')}</label>
          <select
            id="user-edit-role-input"
            value={role}
            onChange={handleRoleChange}
            disabled={isSelf}
            data-testid="user-edit-role"
          >
            {ROLE_OPTIONS.map((option) => (
              <option key={option} value={option}>
                {t(mapRoleToLabelKey(option))}
              </option>
            ))}
          </select>
        </div>
        {showCompanySelector && (
          <div className="sf-field">
            <label htmlFor="user-edit-company-input">{t('users.edit.companyLabel')}</label>
            <select
              id="user-edit-company-input"
              value={companyId}
              onChange={(event) => {
                setCompanyId(event.target.value);
                clearFieldError('maintenanceCompanyId');
              }}
              required
              aria-invalid={fieldErrors.has('maintenanceCompanyId')}
              aria-describedby={
                fieldErrors.has('maintenanceCompanyId') ? 'user-edit-company-error' : undefined
              }
              data-testid="user-edit-company"
            >
              <option value="" disabled>
                {t('users.edit.companyPlaceholder')}
              </option>
              {companies.map((company) => (
                <option key={company.id} value={company.id}>
                  {company.name}
                </option>
              ))}
            </select>
            {fieldErrors.has('maintenanceCompanyId') && (
              <p
                id="user-edit-company-error"
                className="sf-field-error"
                data-testid="user-edit-company-error"
              >
                {t(USER_FIELD_ERROR_KEYS.maintenanceCompanyId)}
              </p>
            )}
          </div>
        )}
        {showCapabilityToggle && (
          <fieldset className="sf-field">
            <legend>{t('users.edit.capabilitiesLabel')}</legend>
            <label className="sf-choice" htmlFor="user-edit-view-all-reviews-input">
              <input
                id="user-edit-view-all-reviews-input"
                type="checkbox"
                checked={canViewAllReviews}
                onChange={(event) => setCanViewAllReviews(event.target.checked)}
                data-testid="user-edit-view-all-reviews"
              />
              {t('users.edit.viewAllReviewsLabel')}
            </label>
          </fieldset>
        )}
        {error && (
          <Alert key={errorAlertKey} tone="danger" testId="user-edit-error" message={t(error)} />
        )}
        <div className="sf-actions">
          <button
            type="submit"
            className="sf-btn sf-btn-primary"
            data-testid="user-edit-submit"
            disabled={submitting}
          >
            {t('users.edit.submitLabel')}
          </button>
        </div>
      </form>
    </main>
  );
}
