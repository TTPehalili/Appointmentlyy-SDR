import { NextRequest, NextResponse } from 'next/server';
import { requireOwner } from '@/lib/server/agreements/core';
import { loadCalendarState, mutateCalendarState } from '@/lib/server/calendar/store';
import { expandOccurrences } from '@/lib/server/calendar/ics';
import { sendReminderEmail } from '@/lib/server/calendar/mail';

/**
 * Automated 24h & 1h reminder dispatcher.
 * Callable via:
 *   1) Cron job every 15 min: GET/POST /api/calendar/reminders/dispatch with header
 *      `Authorization: Bearer <CALENDAR_CRON_SECRET>` or `?secret=<CALENDAR_CRON_SECRET>`
 *   2) Authenticated owner clicking "Run reminders now" in /platform/calendar
 */
async function authorize(req: NextRequest): Promise<NextResponse | null> {
  const secret = (process.env.CALENDAR_CRON_SECRET || '').trim();
  const bearer = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '').trim();
  const querySecret = (req.nextUrl.searchParams.get('secret') || '').trim();
  if (secret && (bearer === secret || querySecret === secret)) {
    return null;
  }
  const owner = await requireOwner(req);
  if (owner instanceof NextResponse) return owner;
  return null;
}

async function runDispatch(req: NextRequest) {
  const denied = await authorize(req);
  if (denied) return denied;

  const nowMs = Date.now();
  const horizonMs = nowMs + 26 * 3_600_000;
  const { state } = await loadCalendarState();
  const origin = (process.env.NEXT_PUBLIC_APP_URL || req.nextUrl.origin).replace(/\/$/, '');

  let sent24h = 0;
  let sent1h = 0;
  let checked = 0;
  const receiptsToSave: { bookingId: string; occStartIso: string; field: 'h24' | 'h1'; at: string }[] = [];

  for (const booking of state.bookings) {
    if (booking.status !== 'confirmed' || !booking.remindersEnabled) continue;
    const occs = expandOccurrences(booking, nowMs, horizonMs);
    for (const occ of occs) {
      checked++;
      const msUntil = occ.startMs - nowMs;
      const sent = booking.remindersSent?.[occ.startIso] ?? {};

      // 24-hour reminder window: between 22h and 25h before start
      if (!sent.h24 && msUntil <= 25 * 3_600_000 && msUntil >= 22 * 3_600_000) {
        const r = await sendReminderEmail({
          booking,
          occurrenceStartIso: occ.startIso,
          occurrenceEndIso: occ.endIso,
          windowLabel: '24 hours',
          hostName: state.hostName,
          hostEmail: state.hostEmail,
          origin,
        });
        if (r.ok) {
          sent24h++;
          receiptsToSave.push({ bookingId: booking.id, occStartIso: occ.startIso, field: 'h24', at: new Date().toISOString() });
        }
      }

      // 1-hour reminder window: between 15m and 75m before start
      if (!sent.h1 && msUntil <= 75 * 60_000 && msUntil >= 15 * 60_000) {
        const r = await sendReminderEmail({
          booking,
          occurrenceStartIso: occ.startIso,
          occurrenceEndIso: occ.endIso,
          windowLabel: '1 hour',
          hostName: state.hostName,
          hostEmail: state.hostEmail,
          origin,
        });
        if (r.ok) {
          sent1h++;
          receiptsToSave.push({ bookingId: booking.id, occStartIso: occ.startIso, field: 'h1', at: new Date().toISOString() });
        }
      }
    }
  }

  if (receiptsToSave.length > 0) {
    await mutateCalendarState((s) => {
      const bookings = s.bookings.map((b) => {
        const mine = receiptsToSave.filter((r) => r.bookingId === b.id);
        if (!mine.length) return b;
        const remindersSent = { ...(b.remindersSent || {}) };
        for (const m of mine) {
          remindersSent[m.occStartIso] = { ...(remindersSent[m.occStartIso] || {}), [m.field]: m.at };
        }
        return { ...b, remindersSent, updatedAt: new Date().toISOString() };
      });
      return { state: { ...s, bookings }, result: null };
    });
  }

  return NextResponse.json({
    success: true,
    checkedOccurrences: checked,
    sent24h,
    sent1h,
  });
}

export async function POST(req: NextRequest) {
  return runDispatch(req);
}

export async function GET(req: NextRequest) {
  return runDispatch(req);
}
