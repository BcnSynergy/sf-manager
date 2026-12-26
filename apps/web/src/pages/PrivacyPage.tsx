import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import type { PrivacyNoticeDetails } from '../api/privacy-notice';
import { Alert } from '../components/Alert';
import { PublicCard } from '../components/PublicCard';
import { usePrivacyNotice } from '../privacy/privacy-notice-context';

// TD-62 (spec `privacy-notice`): the public privacy notice. The common text is
// in the locale files; the organization's details come from the API. The way
// back goes to `/`, which sends a signed-out visitor to the login page.
export function PrivacyPage() {
  const { t } = useTranslation();
  const notice = usePrivacyNotice();

  return (
    <PublicCard title={t('privacy.title')} wide>
      {notice === 'loading' && <p data-testid="privacy-loading">{t('privacy.loading')}</p>}
      {notice === 'failed' && (
        <Alert tone="danger" testId="privacy-error" message={t('privacy.error')} />
      )}
      {typeof notice === 'object' &&
        (notice.enabled ? (
          <Notice notice={notice} />
        ) : (
          <p data-testid="privacy-none">{t('privacy.none')}</p>
        ))}
      <Link to="/" data-testid="privacy-back">
        {t('privacy.back')}
      </Link>
    </PublicCard>
  );
}

function Notice({ notice }: { notice: PrivacyNoticeDetails }) {
  const { t, i18n } = useTranslation();
  const { controller, retention, providers, session } = notice;
  const period = (value: number, unit: PeriodUnit) => formatPeriod(i18n.language, value, unit);

  return (
    <div className="sf-privacy" data-testid="privacy-notice">
      <Section title={t('privacy.controller.title')}>
        <p>{t('privacy.controller.text', controller)}</p>
        {controller.dpoEmail && (
          <p>{t('privacy.controller.dpo', { email: controller.dpoEmail })}</p>
        )}
      </Section>

      <Section title={t('privacy.data.title')}>
        <ul>
          <li>{t('privacy.data.account')}</li>
          <li>{t('privacy.data.reviews')}</li>
          <li>{t('privacy.data.technical')}</li>
        </ul>
        <p>{t('privacy.data.source')}</p>
        <p>{t('privacy.data.required')}</p>
      </Section>

      <Section title={t('privacy.purposes.title')}>
        <ul>
          <li>
            {t('privacy.purposes.account')} {t(`privacy.accountBasis.${notice.accountBasis}`)}
          </li>
          <li>
            {t('privacy.purposes.reviews')} {t(`privacy.reviewBasis.${notice.reviewBasis}`)}
          </li>
          <li>{t('privacy.purposes.security')}</li>
        </ul>
      </Section>

      <Section title={t('privacy.retention.title')}>
        <ul>
          <li>
            {t('privacy.retention.account', { period: period(retention.accountMonths, 'month') })}
          </li>
          <li>
            {t('privacy.retention.reviews', { period: period(retention.reviewYears, 'year') })}
          </li>
          <li>{t('privacy.retention.drafts')}</li>
          <li>
            {t('privacy.retention.session', {
              idle: formatMinutes(i18n.language, session.idleMinutes),
              max: formatMinutes(i18n.language, session.maxMinutes),
            })}
          </li>
          <li>{t('privacy.retention.passwordReset')}</li>
          <li>{t('privacy.retention.attempts')}</li>
          <li>{t('privacy.retention.backups', { period: period(retention.backupDays, 'day') })}</li>
          <li>{t('privacy.retention.logs', { period: period(retention.logDays, 'day') })}</li>
        </ul>
      </Section>

      <Section title={t('privacy.recipients.title')}>
        <p>{t('privacy.recipients.people')}</p>
        <p>{t('privacy.recipients.providers')}</p>
        <ul>
          <li>{t('privacy.recipients.hosting', { name: providers.hosting })}</li>
          <li>{t('privacy.recipients.email', { name: providers.email })}</li>
          {providers.backup && (
            <li>{t('privacy.recipients.backup', { name: providers.backup })}</li>
          )}
        </ul>
        <p>{t(`privacy.transfers.${notice.transfers}`)}</p>
      </Section>

      <Section title={t('privacy.rights.title')}>
        <p>{t('privacy.rights.text', { email: controller.email })}</p>
        <p>
          {t('privacy.rights.complaint')} <a href="https://www.aepd.es">www.aepd.es</a>
        </p>
      </Section>

      <Section title={t('privacy.cookies.title')}>
        <p>{t('privacy.cookies.text')}</p>
      </Section>

      <Section title={t('privacy.automated.title')}>
        <p>{t('privacy.automated.text')}</p>
      </Section>

      <p data-testid="privacy-updated">
        {t('privacy.updated', { date: formatDate(i18n.language, notice.updatedOn) })}
      </p>
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2>{title}</h2>
      {children}
    </section>
  );
}

type PeriodUnit = 'minute' | 'hour' | 'day' | 'month' | 'year';

function formatPeriod(language: string, value: number, unit: PeriodUnit): string {
  return new Intl.NumberFormat(language, { style: 'unit', unit, unitDisplay: 'long' }).format(
    value,
  );
}

// In the largest unit that says it exactly: 480 is 8 hours, 90 is 90 minutes.
function formatMinutes(language: string, minutes: number): string {
  if (minutes % 1440 === 0) return formatPeriod(language, minutes / 1440, 'day');
  if (minutes % 60 === 0) return formatPeriod(language, minutes / 60, 'hour');
  return formatPeriod(language, minutes, 'minute');
}

// A calendar date with no time zone, so it is read and shown as UTC.
function formatDate(language: string, date: string): string {
  return new Intl.DateTimeFormat(language, { dateStyle: 'long', timeZone: 'UTC' }).format(
    new Date(`${date}T00:00:00Z`),
  );
}
