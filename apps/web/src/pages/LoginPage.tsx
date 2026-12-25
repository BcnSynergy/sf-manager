import { useEffect, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation, useNavigate } from 'react-router';
import { loginRequestSchema } from '@sf-manager/validation';
import { useAuth } from '../auth/AuthProvider';
import { Alert } from '../components/Alert';
import { LanguageSelector } from '../components/LanguageSelector';
import { useDemoInfo } from '../demo/demo-context';
import { PrivacyNoticeLink } from '../privacy/PrivacyNoticeLink';
import { mapRoleToLabelKey } from '../users/role-labels';
import { useAlertMessage } from '../components/use-alert-message';
import { loginErrorKey } from './login-error-key';

// spec.md "Login Form Validation": empty/invalid fields are blocked
// client-side, before any network call, using the SAME schema the API
// enforces (ADR-015 single source of truth) — no separate reimplementation
// of email-format validation here. Server rejection (401) always shows one
// generic message, never a field-specific hint (anti-enumeration). The one
// exception is a 429 (login rate limit), which shows its own message with
// no countdown; the form stays usable for a later retry. A login that never
// got an answer (network failure) or got a 5xx is not a rejection: it says
// the server cannot be reached instead (EN-175).
//
// The session-ended notice (auth-live-user-check spec "Session-Ended
// Notice") shows only while no login error does, and the flag is cleared on
// submit so the notice cannot reappear when a failed login's error clears.
//
// EN-82: the error is an `Alert` keyed per message, so a repeated error is
// announced again. It holds the i18n key, so it follows a language switch.
export function LoginPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  // password-reset S8: the reset page navigates here with this flag. It is
  // read once and then dropped from the route, so a reload or a Back/Forward
  // visit does not announce the change again.
  const location = useLocation();
  const [passwordChanged] = useState(
    (location.state as { passwordReset?: boolean } | null)?.passwordReset === true,
  );
  useEffect(() => {
    if ((location.state as { passwordReset?: boolean } | null)?.passwordReset === true) {
      navigate(location.pathname, { replace: true, state: null });
    }
  }, [location.state, location.pathname, navigate]);
  const { login, sessionEnded, clearSessionEnded } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const error = useAlertMessage();
  const demo = useDemoInfo();

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    error.clear();
    clearSessionEnded();

    if (!email || !password) {
      error.show('auth.validationRequired');
      return;
    }

    const result = loginRequestSchema.safeParse({ email, password });
    if (!result.success) {
      // Both fields are non-empty here, so a schema failure means the email
      // doesn't match the expected format — a distinct, accurate message
      // from "required". This is purely a client-side format check, not the
      // server's anti-enumeration boundary: confirming an email LOOKS
      // syntactically valid never reveals whether an account exists.
      error.show('auth.validationInvalidEmail');
      return;
    }

    try {
      await login(result.data.email, result.data.password);
      navigate('/');
    } catch (err) {
      error.show(loginErrorKey(err));
    }
  }

  return (
    <main className="sf-login">
      <div className="sf-login-card">
        {/* ui-redesign-foundation design Decision 8: one <img> (one alt text);
            the browser swaps in the dark-ground logo when the OS prefers dark. */}
        <picture className="sf-login-logo">
          <source srcSet="/logo-on-dark.svg" media="(prefers-color-scheme: dark)" />
          <img src="/logo.svg" alt={t('auth.logoAlt')} data-testid="login-logo" />
        </picture>
        <h1>{t('auth.loginTitle')}</h1>
        {/* noValidate: validation messages are ours (i18n-driven), not the
          browser's native, locale-inconsistent constraint-validation UI */}
        <form onSubmit={handleSubmit} noValidate>
          <label htmlFor="login-email-input">{t('auth.emailLabel')}</label>
          <input
            id="login-email-input"
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            data-testid="login-email"
          />
          <label htmlFor="login-password-input">{t('auth.passwordLabel')}</label>
          <input
            id="login-password-input"
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            data-testid="login-password"
          />
          {passwordChanged && (
            <p data-testid="login-password-reset-notice">{t('auth.passwordReset.changedNotice')}</p>
          )}
          {sessionEnded && !error.messageKey && (
            <p data-testid="login-session-ended">{t('auth.sessionEnded')}</p>
          )}
          {error.messageKey && (
            <Alert
              key={error.key}
              tone="danger"
              testId="login-error"
              message={t(error.messageKey)}
            />
          )}
          <button type="submit" className="sf-btn-primary" data-testid="login-submit">
            {t('auth.submitLabel')}
          </button>
        </form>
        <Link to="/forgot-password" data-testid="login-forgot-password">
          {t('auth.passwordReset.forgotLink')}
        </Link>
        <PrivacyNoticeLink testId="login-privacy" />
        {/* demo-instance S6: on the public demo only, the accounts a visitor
            can sign in with (spec `deployment`, "Demo identification"). */}
        {demo && (
          <section className="sf-login-demo" data-testid="login-demo-accounts">
            <h2>{t('demo.accountsTitle')}</h2>
            <ul>
              {demo.accounts.map((account) => (
                <li key={account.email} data-testid="login-demo-account">
                  {t(mapRoleToLabelKey(account.role))}: <code>{account.email}</code>
                </li>
              ))}
            </ul>
            <p data-testid="login-demo-password">
              {t('demo.passwordLabel')}: <code>{demo.password}</code>
            </p>
          </section>
        )}
        <div className="sf-login-foot">
          <span className="sf-credit" data-testid="login-credit">
            <picture>
              <source srcSet="/bcnsynergy-mark-on-dark.svg" media="(prefers-color-scheme: dark)" />
              <img src="/bcnsynergy-mark.svg" alt="" />
            </picture>
            {t('brand.credit')}
          </span>
          <LanguageSelector />
        </div>
      </div>
    </main>
  );
}
