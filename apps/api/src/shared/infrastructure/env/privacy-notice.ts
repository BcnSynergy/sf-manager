import { parsePositiveInteger } from './positive-integer';

// TD-62 (spec `privacy-notice`): what the privacy notice says about this
// installation. The organization that uses the app is the data controller, so
// its details and legal decisions are settings; the common text ships with
// the web app. Nothing set means no notice. Incomplete or invalid settings
// throw at boot, like SMTP_*, so a half-written notice is never published.
const ACCOUNT_BASES = ['contract', 'legitimate-interest'] as const;
const REVIEW_BASES = ['legal-obligation', 'legitimate-interest'] as const;
const TRANSFERS = ['none', 'adequacy', 'standard-clauses'] as const;

export interface PrivacyNoticeSettings {
  updatedOn: string; // YYYY-MM-DD
  controller: {
    name: string;
    taxId: string;
    address: string;
    email: string;
    dpoEmail: string | null;
  };
  accountBasis: (typeof ACCOUNT_BASES)[number];
  reviewBasis: (typeof REVIEW_BASES)[number];
  retention: {
    accountMonths: number; // after the account is deactivated
    reviewYears: number;
    backupDays: number;
    logDays: number;
  };
  providers: { hosting: string; email: string; backup: string | null };
  transfers: (typeof TRANSFERS)[number];
}

const REQUIRED = [
  'PRIVACY_NOTICE_DATE',
  'PRIVACY_CONTROLLER_NAME',
  'PRIVACY_CONTROLLER_TAX_ID',
  'PRIVACY_CONTROLLER_ADDRESS',
  'PRIVACY_CONTROLLER_EMAIL',
  'PRIVACY_ACCOUNT_BASIS',
  'PRIVACY_REVIEW_BASIS',
  'PRIVACY_ACCOUNT_RETENTION_MONTHS',
  'PRIVACY_REVIEW_RETENTION_YEARS',
  'PRIVACY_BACKUP_RETENTION_DAYS',
  'PRIVACY_LOG_RETENTION_DAYS',
  'PRIVACY_HOSTING_PROVIDER',
  'PRIVACY_EMAIL_PROVIDER',
  'PRIVACY_TRANSFERS',
] as const;
const OPTIONAL = ['PRIVACY_DPO_EMAIL', 'PRIVACY_BACKUP_PROVIDER'] as const;

type Name = (typeof REQUIRED)[number] | (typeof OPTIONAL)[number];

// RIPCI: the maintenance documentation is kept for at least five years
// (docs/compliance/ripci.txt, ADR-010).
const MIN_REVIEW_YEARS = 5;

export function getPrivacyNoticeSettings(
  env: NodeJS.ProcessEnv,
): PrivacyNoticeSettings | null {
  const read = (name: Name) => env[name]?.trim() ?? '';
  if ([...REQUIRED, ...OPTIONAL].every((name) => read(name) === '')) {
    return null;
  }
  const missing = REQUIRED.filter((name) => read(name) === '');
  if (missing.length > 0) {
    throw new Error(
      `The privacy notice is incomplete, set: ${missing.join(', ')}`,
    );
  }

  // Every value is present here, so the fallback is never used.
  const count = (name: Name) => parsePositiveInteger(name, read(name), 0);
  const oneOf = <T extends string>(name: Name, allowed: readonly T[]): T => {
    const value = allowed.find((option) => option === read(name));
    if (value === undefined) {
      throw new Error(
        `${name} must be one of ${allowed.join(', ')}, got "${read(name)}"`,
      );
    }
    return value;
  };
  const email = (name: Name) => {
    if (!/^[^\s<>@]+@[^\s<>@]+$/.test(read(name))) {
      throw new Error(`${name} must be an email address, got "${read(name)}"`);
    }
    return read(name);
  };

  const updatedOn = read('PRIVACY_NOTICE_DATE');
  if (!isCalendarDate(updatedOn)) {
    throw new Error(
      `PRIVACY_NOTICE_DATE must be a date (YYYY-MM-DD), got "${updatedOn}"`,
    );
  }
  const reviewYears = count('PRIVACY_REVIEW_RETENTION_YEARS');
  if (reviewYears < MIN_REVIEW_YEARS) {
    throw new Error(
      `PRIVACY_REVIEW_RETENTION_YEARS must be at least ${MIN_REVIEW_YEARS}, got "${reviewYears}"`,
    );
  }

  return {
    updatedOn,
    controller: {
      name: read('PRIVACY_CONTROLLER_NAME'),
      taxId: read('PRIVACY_CONTROLLER_TAX_ID'),
      address: read('PRIVACY_CONTROLLER_ADDRESS'),
      email: email('PRIVACY_CONTROLLER_EMAIL'),
      dpoEmail: read('PRIVACY_DPO_EMAIL') ? email('PRIVACY_DPO_EMAIL') : null,
    },
    accountBasis: oneOf('PRIVACY_ACCOUNT_BASIS', ACCOUNT_BASES),
    reviewBasis: oneOf('PRIVACY_REVIEW_BASIS', REVIEW_BASES),
    retention: {
      accountMonths: count('PRIVACY_ACCOUNT_RETENTION_MONTHS'),
      reviewYears,
      backupDays: count('PRIVACY_BACKUP_RETENTION_DAYS'),
      logDays: count('PRIVACY_LOG_RETENTION_DAYS'),
    },
    providers: {
      hosting: read('PRIVACY_HOSTING_PROVIDER'),
      email: read('PRIVACY_EMAIL_PROVIDER'),
      backup: read('PRIVACY_BACKUP_PROVIDER') || null,
    },
    transfers: oneOf('PRIVACY_TRANSFERS', TRANSFERS),
  };
}

// Date rolls 2026-02-30 over to March, so the round trip must match.
function isCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}
