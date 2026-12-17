import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { requireOwner } from '@/lib/server/agreements/core';
import { loadCalendarState, mutateCalendarState } from '@/lib/server/calendar/store';
import { createGoogleMeetEvent } from '@/lib/server/calendar/google';
import { sendBookingInviteEmails } from '@/lib/server/calendar/mail';
import type { CalendarAttendee, CalendarBooking, RecurrenceRule } from '@/lib/calendar/types';

/**
 * POST /api/calendar/invites
 * Owner-only direct & recurring client invite creator.
 * Creates the event (+ persistent Google Meet link) on personal Google Calendar with sendUpdates=none,
 * then sends a branded .ics invite (single or recurring RRULE) from emil@appointmentlyy.com.
 */
export async function POST(req: NextRequest) {
  const owner = await requireOwner(req);
  if (owner instanceof NextResponse) return owner;

  const body = (await req.json().catch(() => null)) as {
    title?: string;
    description?: string;
    startIso?: string;
    durationMinutes?: number;
    guestTimezone?: string;
    attendees?: { name?: string; email?: string }[];
    recurrence?: RecurrenceRule;
    remindersEnabled?: boolean;
    notes?: string;
  } | null;

  if (!body || !body.title?.trim() || !body.startIso) {
    return NextResponse.json({ success: false, error: 'Title and start time are required.' }, { status: 400 });
  }

  const startMs = new Date(body.startIso).getTime();
  if (!Number.isFinite(startMs)) {
    return NextResponse.json({ success: false, error: 'Invalid start time.' }, { status: 400 });
  }
  const durationMinutes = Math.max(15, Math.min(240, Number(body.durationMinutes) || 30));
  const endIso = new Date(startMs + durationMinutes * 60_000).toISOString();
  const startIso = new Date(startMs).toISOString();

  const attendees: CalendarAttendee[] = (body.attendees ?? [])
    .map((a) => ({
      name: (a.name || '').trim() || (a.email || '').split('@')[0] || 'Guest',
      email: (a.email || '').trim().toLowerCase(),
    }))
    .filter((a) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(a.email));

  if (attendees.length === 0) {
    return NextResponse.json({ success: false, error: 'Add at least one valid attendee email.' }, { status: 400 });
  }

  const recurrence: RecurrenceRule = {
    frequency:
      body.recurrence?.frequency === 'weekly' ||
      body.recurrence?.frequency === 'biweekly' ||
      body.recurrence?.frequency === 'monthly'
        ? body.recurrence.frequency
        : 'none',
    ...(body.recurrence?.count && Number(body.recurrence.count) > 0 ? { count: Math.min(104, Math.floor(Number(body.recurrence.count))) } : {}),
    ...(body.recurrence?.until && /^\d{4}-\d{2}-\d{2}$/.test(body.recurrence.until) ? { until: body.recurrence.until } : {}),
  };

  const { state } = await loadCalendarState();

  let googleEventId: string | undefined;
  let meetUrl: string | undefined;
  let googleWarning: string | undefined;

  if (state.google) {
    try {
      const created = await createGoogleMeetEvent(
        state.google,
        {
          title: body.title.trim(),
          description: [body.description?.trim(), body.notes?.trim()].filter(Boolean).join('\n\n'),
          startIso,
          endIso,
          timeZone: state.hostTimezone || 'Asia/Manila',
          attendees,
          recurrence,
        },
        async (refreshed) => {
          await mutateCalendarState((s) => ({ state: { ...s, google: refreshed }, result: null }));
        },
      );
      googleEventId = created.googleEventId;
      meetUrl = created.meetUrl || undefined;
    } catch (err) {
      googleWarning = err instanceof Error ? err.message : 'Google Meet creation failed.';
      console.error('[calendar/invites] Google Meet error:', googleWarning);
    }
  } else {
    googleWarning = 'Google Calendar is not connected yet — invite sent without a Google Meet link.';
  }

  const now = new Date().toISOString();
  const id = `cal_${crypto.randomBytes(8).toString('hex')}`;
  const booking: CalendarBooking = {
    id,
    kind: 'direct',
    title: body.title.trim().slice(0, 140),
    description: (body.description || '').trim().slice(0, 1000),
    startIso,
    endIso,
    durationMinutes,
    guestTimezone: (body.guestTimezone || 'America/New_York').trim(),
    attendees,
    recurrence,
    googleEventId,
    meetUrl,
    status: 'confirmed',
    cancelToken: crypto.randomBytes(18).toString('hex'),
    icsUid: `${id}@appointmentlyy.com`,
    sequence: 0,
    remindersEnabled: body.remindersEnabled !== false,
    remindersSent: {},
    notes: (body.notes || '').trim().slice(0, 1000) || undefined,
    createdAt: now,
    updatedAt: now,
  };

  await mutateCalendarState((s) => ({
    state: { ...s, bookings: [booking, ...s.bookings] },
    result: null,
  }));

  const emailResult = await sendBookingInviteEmails({
    booking,
    hostName: state.hostName,
    hostEmail: state.hostEmail,
    hostTimezone: state.hostTimezone,
    origin: req.nextUrl.origin,
    kind: 'created',
  });

  return NextResponse.json({
    success: true,
    booking,
    email: emailResult,
    googleWarning: googleWarning || null,
  });
}
