import { useEffect, useState, type ReactNode } from 'react';
import { fetchPrivacyNotice } from '../api/privacy-notice';
import { PrivacyNoticeContext, type PrivacyNoticeState } from './privacy-notice-context';

// TD-62: asks GET /privacy-notice once for the whole app, so the login page,
// the footer and the notice page share one answer.
export function PrivacyNoticeProvider({ children }: { children: ReactNode }) {
  const [notice, setNotice] = useState<PrivacyNoticeState>('loading');

  useEffect(() => {
    let active = true;
    fetchPrivacyNotice()
      .then((answer) => {
        if (active) setNotice(answer);
      })
      .catch(() => {
        if (active) setNotice('failed');
      });
    return () => {
      active = false;
    };
  }, []);

  return <PrivacyNoticeContext.Provider value={notice}>{children}</PrivacyNoticeContext.Provider>;
}
