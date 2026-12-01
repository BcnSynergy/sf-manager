const TIME_ZONE = 'Europe/Madrid';

// spec: review-document-ui "Dates render in a fixed time zone regardless of
// the viewer's own" — the review document has no persisted per-user locale
// preference (ADR-007 deviation, design.md), so it renders in the viewer's
// UI locale but always pins the time zone to Europe/Madrid, independent of
// the browser/OS time zone the viewer's device happens to be set to.

export function formatDocumentDate(date: Date, locale: string): string {
  return new Intl.DateTimeFormat(locale, {
    timeZone: TIME_ZONE,
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  }).format(date);
}

// HH:mm, fixed to Europe/Madrid. `hourCycle: 'h23'` (rather than
// `hour12: false`) avoids the midnight "24:mm" rendering some ICU builds
// produce with `hour12: false`.
function formatTime(date: Date, locale: string): string {
  return new Intl.DateTimeFormat(locale, {
    timeZone: TIME_ZONE,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(date);
}

// spec: "The signing date shows both date and time".
export function formatDocumentDateTime(date: Date, locale: string): string {
  return `${formatDocumentDate(date, locale)} ${formatTime(date, locale)}`;
}

// spec: review-history-ui "Review Dates Are Short and Localized" and
// review-session-ui "The Draft List Shows a Short, Localized Start Date"
// (EN-68) — the on-screen lists and the history detail use a short month so
// the date fits its table cell. The signed document keeps the long format
// above. Date and time are formatted apart: `timeStyle: 'short'` drops the
// hour's leading zero in es and ca, and separate date fields make the ca date
// longer ("28 de set. del 2026").
export function formatShortDateTime(date: Date, locale: string): string {
  const datePart = new Intl.DateTimeFormat(locale, {
    timeZone: TIME_ZONE,
    dateStyle: 'medium',
  }).format(date);
  return `${datePart}, ${formatTime(date, locale)}`;
}
