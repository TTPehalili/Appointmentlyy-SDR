/**
 * Business Days as the contracts define them: Monday to Friday, excluding Philippine regular holidays and special
 * non-working days. Pure and browser-safe (no imports). Used by the Client Projects board (due dates, delays, the
 * kickoff email). The Agreements PDF helper (templates/pdf/format.ts addBusinessDaysIso) is NOT switched to this list:
 * its output for existing templates stays as it was.
 *
 * The list must be kept up to date every year when the Palace publishes the next year's proclamation.
 */

/**
 * 2026: Proclamation No. 1006 (s. 2025), regular holidays and special (non-working) days. Weekend dates are listed
 * for completeness (they are not Business Days anyway). Eid'l Fitr and Eid'l Adha are proclaimed separately each year:
 * the 2026 dates below follow the expected Islamic calendar (both are already in the past).
 */
const PH_2026 = [
  '2026-01-01', // New Year's Day (regular)
  '2026-02-17', // Chinese New Year (special)
  '2026-03-20', // Eid'l Fitr (regular, separate proclamation)
  '2026-04-02', // Maundy Thursday (regular)
  '2026-04-03', // Good Friday (regular)
  '2026-04-04', // Black Saturday (special)
  '2026-04-09', // Araw ng Kagitingan (regular)
  '2026-05-01', // Labor Day (regular)
  '2026-05-27', // Eid'l Adha (regular, separate proclamation)
  '2026-06-12', // Independence Day (regular)
  '2026-08-21', // Ninoy Aquino Day (special)
  '2026-08-31', // National Heroes Day (regular, last Monday of August)
  '2026-11-01', // All Saints' Day (special)
  '2026-11-02', // All Souls' Day (special)
  '2026-11-30', // Bonifacio Day (regular)
  '2026-12-08', // Feast of the Immaculate Conception (special)
  '2026-12-24', // Christmas Eve (special)
  '2026-12-25', // Christmas Day (regular)
  '2026-12-30', // Rizal Day (regular)
  '2026-12-31', // Last day of the year (special)
];

/**
 * 2027: PROVISIONAL. The fixed-date holidays and the Holy Week dates (Easter is 28 March 2027) as in past
 * proclamations. The owner must confirm this list against the 2027 proclamation once it is out, and add the Eid
 * dates when they are proclaimed (not included yet).
 */
const PH_2027 = [
  '2027-01-01', // New Year's Day (regular)
  '2027-02-06', // Chinese New Year (special; a Saturday)
  '2027-03-25', // Maundy Thursday (regular)
  '2027-03-26', // Good Friday (regular)
  '2027-03-27', // Black Saturday (special)
  '2027-04-09', // Araw ng Kagitingan (regular)
  '2027-05-01', // Labor Day (regular; a Saturday)
  '2027-06-12', // Independence Day (regular; a Saturday)
  '2027-08-21', // Ninoy Aquino Day (special; a Saturday)
  '2027-08-30', // National Heroes Day (regular, last Monday of August)
  '2027-11-01', // All Saints' Day (special)
  '2027-11-02', // All Souls' Day (special)
  '2027-11-30', // Bonifacio Day (regular)
  '2027-12-08', // Feast of the Immaculate Conception (special)
  '2027-12-24', // Christmas Eve (special)
  '2027-12-25', // Christmas Day (regular; a Saturday)
  '2027-12-30', // Rizal Day (regular)
  '2027-12-31', // Last day of the year (special)
];

/** Philippine regular holidays and special non-working days (YYYY-MM-DD). */
export const PH_HOLIDAYS: ReadonlySet<string> = new Set([...PH_2026, ...PH_2027]);

const toUtc = (d: string) => new Date(`${d}T00:00:00Z`);
const fromUtc = (d: Date) => d.toISOString().slice(0, 10);
const isWeekend = (d: Date) => d.getUTCDay() === 0 || d.getUTCDay() === 6;
const isOff = (d: Date) => isWeekend(d) || PH_HOLIDAYS.has(fromUtc(d));

/** A Business Day: Monday to Friday and not a Philippine holiday. */
export const isBusinessDay = (date: string) => !isOff(toUtc(date));

/** `date` plus `n` Business Days (n may be negative). Offset 0 on a non-Business Day rolls to the next Business Day. */
export function addBusinessDays(date: string, n: number): string {
  const d = toUtc(date);
  while (isOff(d)) d.setUTCDate(d.getUTCDate() + 1);
  const step = n < 0 ? -1 : 1;
  let left = Math.abs(Math.trunc(n));
  while (left > 0) {
    d.setUTCDate(d.getUTCDate() + step);
    if (!isOff(d)) left--;
  }
  return fromUtc(d);
}

/**
 * The board's dates before holidays were counted (Monday to Friday only). Kept ONLY to recognise a card that is still
 * on its computed date from before (so moving the kickoff date still moves it), never to compute a new date.
 */
export function addWeekdaysLegacy(date: string, n: number): string {
  const d = toUtc(date);
  while (isWeekend(d)) d.setUTCDate(d.getUTCDate() + 1);
  const step = n < 0 ? -1 : 1;
  let left = Math.abs(Math.trunc(n));
  while (left > 0) {
    d.setUTCDate(d.getUTCDate() + step);
    if (!isWeekend(d)) left--;
  }
  return fromUtc(d);
}

/** Is `due` the computed date for `offset` Business Days from `kickoff` (today's rules, or the weekday-only ones from before)? */
export const onComputedDate = (due: string | null, kickoff: string, offset: number) => due === addBusinessDays(kickoff, offset) || due === addWeekdaysLegacy(kickoff, offset);

/** Business Days from `from` (exclusive) to `to` (inclusive); 0 when `to` is not after `from`. */
export function businessDaysBetween(from: string, to: string): number {
  if (to <= from) return 0;
  const d = toUtc(from);
  const end = toUtc(to);
  let n = 0;
  while (d < end && n < 5000) {
    d.setUTCDate(d.getUTCDate() + 1);
    if (!isOff(d)) n++;
  }
  return n;
}
