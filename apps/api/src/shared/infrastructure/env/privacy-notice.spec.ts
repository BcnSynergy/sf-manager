import { getPrivacyNoticeSettings } from './privacy-notice';

const complete = {
  PRIVACY_NOTICE_DATE: '2026-12-25',
  PRIVACY_CONTROLLER_NAME: 'Example Org SL',
  PRIVACY_CONTROLLER_TAX_ID: 'B00000000',
  PRIVACY_CONTROLLER_ADDRESS: 'Example street 1, Barcelona',
  PRIVACY_CONTROLLER_EMAIL: 'privacy@example.com',
  PRIVACY_ACCOUNT_BASIS: 'contract',
  PRIVACY_REVIEW_BASIS: 'legal-obligation',
  PRIVACY_ACCOUNT_RETENTION_MONTHS: '12',
  PRIVACY_REVIEW_RETENTION_YEARS: '5',
  PRIVACY_BACKUP_RETENTION_DAYS: '14',
  PRIVACY_LOG_RETENTION_DAYS: '30',
  PRIVACY_HOSTING_PROVIDER: 'Example Hosting',
  PRIVACY_EMAIL_PROVIDER: 'Example Mail',
  PRIVACY_TRANSFERS: 'none',
};

// TD-62 (spec `privacy-notice`, "Privacy Notice Settings").
describe('getPrivacyNoticeSettings', () => {
  it('is null when nothing is set', () => {
    expect(getPrivacyNoticeSettings({})).toBeNull();
  });

  it('counts empty and whitespace-only values as unset', () => {
    expect(
      getPrivacyNoticeSettings({
        PRIVACY_CONTROLLER_NAME: '',
        PRIVACY_DPO_EMAIL: '  ',
      }),
    ).toBeNull();
  });

  it('reads complete settings, with the optional ones null', () => {
    expect(getPrivacyNoticeSettings(complete)).toEqual({
      updatedOn: '2026-12-25',
      controller: {
        name: 'Example Org SL',
        taxId: 'B00000000',
        address: 'Example street 1, Barcelona',
        email: 'privacy@example.com',
        dpoEmail: null,
      },
      accountBasis: 'contract',
      reviewBasis: 'legal-obligation',
      retention: {
        accountMonths: 12,
        reviewYears: 5,
        backupDays: 14,
        logDays: 30,
      },
      providers: {
        hosting: 'Example Hosting',
        email: 'Example Mail',
        backup: null,
      },
      transfers: 'none',
    });
  });

  it('reads the optional settings, trimmed', () => {
    const settings = getPrivacyNoticeSettings({
      ...complete,
      PRIVACY_DPO_EMAIL: ' dpo@example.com ',
      PRIVACY_BACKUP_PROVIDER: 'Example Backup',
    });

    expect(settings?.controller.dpoEmail).toBe('dpo@example.com');
    expect(settings?.providers.backup).toBe('Example Backup');
  });

  it.each(Object.keys(complete))('throws when only %s is missing', (name) => {
    expect(() => getPrivacyNoticeSettings({ ...complete, [name]: '' })).toThrow(
      `The privacy notice is incomplete, set: ${name}`,
    );
  });

  it('names every missing variable, also when only an optional one is set', () => {
    expect(() =>
      getPrivacyNoticeSettings({ PRIVACY_DPO_EMAIL: 'dpo@example.com' }),
    ).toThrow(
      `The privacy notice is incomplete, set: ${Object.keys(complete).join(', ')}`,
    );
  });

  it.each([
    ['PRIVACY_NOTICE_DATE', '25/12/2026'],
    ['PRIVACY_NOTICE_DATE', '2026-02-30'],
    ['PRIVACY_CONTROLLER_EMAIL', 'nobody'],
    ['PRIVACY_DPO_EMAIL', 'nobody'],
    ['PRIVACY_ACCOUNT_BASIS', 'consent'],
    ['PRIVACY_REVIEW_BASIS', 'contract'],
    ['PRIVACY_ACCOUNT_RETENTION_MONTHS', '0'],
    ['PRIVACY_REVIEW_RETENTION_YEARS', '4'],
    ['PRIVACY_BACKUP_RETENTION_DAYS', 'two weeks'],
    ['PRIVACY_LOG_RETENTION_DAYS', '-1'],
    ['PRIVACY_TRANSFERS', 'yes'],
  ])('throws on %s="%s", naming both', (name, value) => {
    const read = () => getPrivacyNoticeSettings({ ...complete, [name]: value });

    expect(read).toThrow(name);
    expect(read).toThrow(`"${value}"`);
  });
});
