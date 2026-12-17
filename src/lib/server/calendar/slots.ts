/**
 * Slot availability engine: computes open start times in UTC for an event type over a date range,
 * respecting hostTimezone weekly hours, blackout dates, min notice, buffers, existing bookings
 * (including recurring occurrences), and live Google Calendar FreeBusy slots.
 */
import type { CalendarState, EventType, WeekdayKey } from '@/lib/calendar/types';
import { expandOccurrences } from '@/lib/server/calendar/ics';

interface BusyInterval {
  startMs: number;
  endMs: number;
}

/** Convert a wall-clock YYYY-MM-DD + HH:MM in an IANA timezone to a UTC timestamp (ms). */
export function zonedWallToUtcMs(dateYmd: string, hhmm: string, timeZone: string): number {
  const [y, m, d] = dateYmd.split('-').map(Number);
  const [hh, mm] = hhmm.split(':').map(Number);
  // Start with UTC guess and adjust by the timezone's offset at that instant.
  const guess = Date.UTC(y, m - 1, d, hh, mm, 0, 0);
  const offset1 = tzOffsetMinutes(guess, timeZone);
  const adjusted = guess - offset1 * 60_000;
  const offset2 = tzOffsetMinutes(adjusted, timeZone);
  return guess - offset2 * 60_000;
}

/** Return timezone offset in minutes (UTC+8 => +480, UTC-5 => -300). */
function tzOffsetMinutes(utcMs: number, timeZone: string): number {
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
  const parts = fmt.formatToParts(new Date(utcMs));
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? '0');
  const h = get('hour') === 24 ? 0 : get('hour');
  const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), h, get('minute'), get('second'));
  return Math.round((asUtc - utcMs) / 60_000);
}

/** Format a UTC ms instant as YYYY-MM-DD in the given timezone. */
export function formatYmdInTz(utcMs: number, timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(utcMs));
}

function addDaysYmd(ymd: string, delta: number): string {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + delta));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
}

function weekdayOfYmd(ymd: string): WeekdayKey {
  const [y, m, d] = ymd.split('-').map(Number);
  return String(new Date(Date.UTC(y, m - 1, d)).getUTCDay()) as WeekdayKey;
}

function overlaps(aStart: number, aEnd: number, bStart: number, bEnd: number): boolean {
  return aStart < bEnd && bStart < aEnd;
}

export function computeAvailableSlots(params: {
  state: CalendarState;
  eventType: EventType;
  fromYmd: string;
  days: number;
  googleBusy: BusyInterval[];
  nowMs?: number;
}): { slots: string[]; rangeStartIso: string; rangeEndIso: string } {
  const { state, eventType, fromYmd, days, googleBusy } = params;
  const nowMs = params.nowMs ?? Date.now();
  const tz = state.hostTimezone || 'Asia/Manila';
  const clampedDays = Math.max(1, Math.min(days, Math.max(1, eventType.maxDaysAhead || 45)));

  const blackoutSet = new Set(state.blackoutDates);
  const minStartMs = nowMs + Math.max(0, eventType.minNoticeHours) * 3_600_000;
  const maxStartMs = nowMs + Math.max(1, eventType.maxDaysAhead || 45) * 86_400_000;

  const rangeStartMs = zonedWallToUtcMs(fromYmd, '00:00', tz);
  const rangeEndYmd = addDaysYmd(fromYmd, clampedDays);
  const rangeEndMs = zonedWallToUtcMs(rangeEndYmd, '23:59', tz);

  // Collect busy intervals from existing confirmed bookings (with buffers) + Google FreeBusy.
  const bufBeforeMs = Math.max(0, eventType.bufferBefore) * 60_000;
  const bufAfterMs = Math.max(0, eventType.bufferAfter) * 60_000;
  const busy: BusyInterval[] = googleBusy.map((b) => ({
    startMs: b.startMs - bufBeforeMs,
    endMs: b.endMs + bufAfterMs,
  }));

  for (const booking of state.bookings) {
    if (booking.status === 'cancelled') continue;
    const occs = expandOccurrences(booking, rangeStartMs - 86_400_000, rangeEndMs + 86_400_000);
    for (const o of occs) {
      busy.push({ startMs: o.startMs - bufBeforeMs, endMs: o.endMs + bufAfterMs });
    }
  }

  const durationMs = Math.max(15, eventType.durationMinutes) * 60_000;
  const stepMs = (eventType.durationMinutes % 30 === 0 ? 30 : 15) * 60_000;
  const slots: string[] = [];

  for (let i = 0; i < clampedDays; i++) {
    const ymd = addDaysYmd(fromYmd, i);
    if (blackoutSet.has(ymd)) continue;
    const dayRule = state.availability[weekdayOfYmd(ymd)];
    if (!dayRule?.enabled) continue;

    const winStart = zonedWallToUtcMs(ymd, dayRule.start || '09:00', tz);
    const winEnd = zonedWallToUtcMs(ymd, dayRule.end || '18:00', tz);
    if (winEnd <= winStart) continue;

    for (let t = winStart; t + durationMs <= winEnd; t += stepMs) {
      if (t < minStartMs || t > maxStartMs) continue;
      const slotEnd = t + durationMs;
      const blocked = busy.some((b) => overlaps(t, slotEnd, b.startMs, b.endMs));
      if (!blocked) slots.push(new Date(t).toISOString());
    }
  }

  return {
    slots,
    rangeStartIso: new Date(rangeStartMs).toISOString(),
    rangeEndIso: new Date(rangeEndMs).toISOString(),
  };
}
