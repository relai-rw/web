/**
 * Report days. A reconciliation report covers a Kigali calendar day (UTC+2 all
 * year), midnight to midnight: the API builds it at midnight for the day that
 * ended and at midday for the day so far.
 */
const KIGALI_MS = 2 * 3_600_000;
const DAY_MS = 86_400_000;

/** The Kigali day an instant falls on, as YYYY-MM-DD. */
export const kigaliDay = (ms: number) => new Date(ms + KIGALI_MS).toISOString().slice(0, 10);
export const todayKigali = (now = Date.now()) => kigaliDay(now);
export const yesterdayKigali = (now = Date.now()) => kigaliDay(now - DAY_MS);

const time = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Kigali' });
const dayAndTime = new Intl.DateTimeFormat('en-GB', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Africa/Kigali',
});

/** "Mon 7 Dec, 14:05", in Kigali time. */
export const whenFull = (iso: string) => dayAndTime.format(new Date(iso));

/** When a report was last built: "12:00" if that was today in Kigali, else the day and time. */
export const lastRun = (iso: string, now = Date.now()) =>
  kigaliDay(Date.parse(iso)) === todayKigali(now) ? time.format(new Date(iso)) : whenFull(iso);
