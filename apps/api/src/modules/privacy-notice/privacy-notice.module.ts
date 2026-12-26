import { Module } from '@nestjs/common';
import { getPrivacyNoticeSettings } from '../../shared/infrastructure/env/privacy-notice';
import { getAuthConfig } from '../auth/infrastructure/config/auth.config';
import { PrivacyNoticeController } from './presentation/privacy-notice.controller';
import { PRIVACY_NOTICE, type PrivacyNotice } from './privacy-notice.token';

const MINUTE_MS = 60_000;

// PRIVACY_* is read when the app boots, so incomplete settings stop it there.
// The session lifetimes are the ones auth applies, not a second setting that
// could drift from them.
function buildPrivacyNotice(): PrivacyNotice {
  const settings = getPrivacyNoticeSettings(process.env);
  if (settings === null) return { enabled: false };
  const { idleTtlMs, absoluteTtlMs } = getAuthConfig().refreshToken;
  return {
    enabled: true,
    ...settings,
    session: {
      idleMinutes: Math.ceil(idleTtlMs / MINUTE_MS),
      maxMinutes: Math.ceil(absoluteTtlMs / MINUTE_MS),
    },
  };
}

@Module({
  controllers: [PrivacyNoticeController],
  providers: [{ provide: PRIVACY_NOTICE, useFactory: buildPrivacyNotice }],
})
export class PrivacyNoticeModule {}
