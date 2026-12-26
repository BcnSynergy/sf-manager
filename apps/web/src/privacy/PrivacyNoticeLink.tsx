import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { usePrivacyNotice } from './privacy-notice-context';

// TD-62: shows only when this installation publishes a notice.
export function PrivacyNoticeLink({ testId }: { testId: string }) {
  const { t } = useTranslation();
  const notice = usePrivacyNotice();
  if (typeof notice === 'string' || !notice.enabled) return null;
  return (
    <Link to="/privacy" data-testid={testId}>
      {t('privacy.title')}
    </Link>
  );
}
