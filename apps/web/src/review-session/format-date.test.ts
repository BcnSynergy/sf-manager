import { afterEach, describe, expect, it, vi } from 'vitest';
import { formatDocumentDate, formatDocumentDateTime, formatShortDateTime } from './format-date';

// spec: review-document-ui "Dates render in a fixed time zone regardless of
// the viewer's own" + "The signing date shows both date and time" —
// every date/date-time on the review document is pinned to Europe/Madrid,
// independent of the viewer's own device time zone, and the signing date
// shows date + HH:mm.

// Restores the TZ variable, deleting it when the host had none set. On
// Windows, deleting it does not reset the effective zone, so later tests in
// this file may still run in the last stubbed zone.
afterEach(() => {
  vi.unstubAllEnvs();
});

describe('formatDocumentDateTime', () => {
  it('renders the correct Europe/Madrid time across the spring DST boundary', () => {
    // 2026-03-29T01:00:00Z is the EU spring-forward instant: CET (+1) -> CEST (+2)
    expect(formatDocumentDateTime(new Date('2026-03-29T00:30:00Z'), 'en')).toContain('01:30');
    expect(formatDocumentDateTime(new Date('2026-03-29T01:30:00Z'), 'en')).toContain('03:30');
  });

  it('renders the correct Europe/Madrid time across the autumn DST boundary', () => {
    // 2026-10-25T01:00:00Z is the EU fall-back instant: CEST (+2) -> CET (+1)
    expect(formatDocumentDateTime(new Date('2026-10-25T00:30:00Z'), 'en')).toContain('02:30');
    expect(formatDocumentDateTime(new Date('2026-10-25T02:30:00Z'), 'en')).toContain('03:30');
  });

  it('shows both the date and the time as HH:mm', () => {
    const result = formatDocumentDateTime(new Date('2026-01-15T10:30:00Z'), 'en');
    expect(result).toContain('2026');
    expect(result).toMatch(/\d{2}:\d{2}/);
  });
});

describe('fixed time zone regardless of the runtime time zone', () => {
  it('produces identical output no matter the process TZ env var', () => {
    // 15 January in Los Angeles, already 16 January in Madrid.
    const date = new Date('2026-01-15T23:05:00Z');
    vi.stubEnv('TZ', 'America/Los_Angeles');
    const laDate = formatDocumentDate(date, 'en');
    const laDateTime = formatDocumentDateTime(date, 'en');

    vi.stubEnv('TZ', 'Asia/Tokyo');
    const tokyoDate = formatDocumentDate(date, 'en');
    const tokyoDateTime = formatDocumentDateTime(date, 'en');

    expect(laDate).toBe('January 16, 2026');
    expect(laDate).toBe(tokyoDate);
    expect(laDateTime).toBe(tokyoDateTime);
  });
});

describe('locale support', () => {
  // TD-18 W-4: pin the exact localized output, not just a non-empty string,
  // so a wrong locale, month name or time zone in es/ca is caught. The
  // strings come from Node's bundled ICU/CLDR data; a Node major that ships
  // new CLDR wording may need them updated.
  const date = new Date('2026-01-15T10:30:00Z');

  it.each([
    ['en', 'January 15, 2026', 'January 15, 2026 11:30'],
    ['es', '15 de enero de 2026', '15 de enero de 2026 11:30'],
    ['ca', '15 de gener del 2026', '15 de gener del 2026 11:30'],
  ])(
    'formats in %s as the localized long date in Europe/Madrid',
    (locale, expectedDate, expectedDateTime) => {
      expect(formatDocumentDate(date, locale)).toBe(expectedDate);
      expect(formatDocumentDateTime(date, locale)).toBe(expectedDateTime);
    },
  );
});

// spec: review-history-ui "Review Dates Are Short and Localized" and
// review-session-ui "The Draft List Shows a Short, Localized Start Date"
// (EN-68). The exact strings come from ICU/CLDR data, as above.
describe('formatShortDateTime', () => {
  it.each([
    ['en', 'Sep 28, 2026, 23:36'],
    ['es', '28 sept 2026, 23:36'],
    ['ca', '28 de set. 2026, 23:36'],
  ])('formats in %s with a short month and HH:mm in Europe/Madrid', (locale, expected) => {
    expect(formatShortDateTime(new Date('2026-09-28T21:36:36.272Z'), locale)).toBe(expected);
  });

  it.each([
    ['en', 'Jan 16, 2026, 00:05'],
    ['es', '16 ene 2026, 00:05'],
    ['ca', '16 de gen. 2026, 00:05'],
  ])('moves to the next Madrid day and shows midnight as 00 in %s', (locale, expected) => {
    const date = new Date('2026-01-15T23:05:00Z');
    // Two zones behind and ahead of Madrid: neither host zone may leak in.
    for (const hostTimeZone of ['America/Los_Angeles', 'Asia/Tokyo']) {
      vi.stubEnv('TZ', hostTimeZone);
      expect(new Intl.DateTimeFormat().resolvedOptions().timeZone).toBe(hostTimeZone);
      expect(formatShortDateTime(date, locale)).toBe(expected);
    }
  });
});
