import type { PrivacyNoticeSettings } from '../../shared/infrastructure/env/privacy-notice';

export type PrivacyNotice =
  | { enabled: false }
  | ({
      enabled: true;
      // How long a sign-in lasts: without use, and at most.
      session: { idleMinutes: number; maxMinutes: number };
    } & PrivacyNoticeSettings);

// What GET /privacy-notice answers, built once at boot.
export const PRIVACY_NOTICE = Symbol('PRIVACY_NOTICE');
