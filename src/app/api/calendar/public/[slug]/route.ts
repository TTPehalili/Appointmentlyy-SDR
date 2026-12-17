import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { loadCalendarState, mutateCalendarState } from '@/lib/server/calendar/store';
import { createGoogleMeetEvent, fetchGoogleBusySlots } from '@/lib/server/calendar/google';
import { computeAvailableSlots, formatYmdInTz, zonedWallToUtcMs } from '@/lib/server/calendar/slots';
import { sendBookingInviteEmails } from '@/lib/server/calendar/mail';
import type { CalendarBooking } from '@/lib/calendar/types';

/**
 * Public self-serve booking API (no login required):
 * GET  /api/calendar/public/[slug]?from=YYYY-MM-DD&days=21 -> event type + open UTC slots
 * POST /api/calendar/public/[slug]                         -> book a slot + Google Meet + .ics invite
 */
export async function GET(req: NextRequest, ctx: { params: Promise<{ slug: string }> }) {
  const { slug } = await ctx.params;
  const { state } = await loadCalendarState();
  const eventType = state.eventTypes.find((e) => e.slug === slug && e.active);
  if (!eventType) {
    return NextResponse.json({ success: false, error: 'Booking page not found.' }, { status: 404 });
  }

  const tz = state.hostTimezone || 'Asia/Manila';
  const fromParam = req.nextUrl.searchParams.get('from') || '';
  const fromYmd = /^\d{4}-\d{2}-\d{2}$/.test(fromParam) ? fromParam : formatYmdInTz(Date.now(), tz);
  const days = Math.max(1, Math.min(45, Number(req.nextUrl.searchParams.get('days')) || 21));

  const rangeStartMs = zonedWallToUtcMs(fromYmd, '00:00', tz) - 86_400_000;
  const rangeEndMs = rangeStartMs + (days + 2) * 86_400_000;

  const googleBusy = state.google
    ? await fetchGoogleBusySlots(
        state.google,
        new Date(rangeStartMs).toISOString(),
        new Date(rangeEndMs).toISOString(),
        async (refreshed) => {
          await mutateCalendarState((s) => ({ state: { ...s, google: refreshed }, result: null }));
        },
      )
    : [];

  const { slots } = computeAvailableSlots({ state, eventType, fromYmd, days, googleBusy });

  return NextResponse.json({
    success: true,
    hostName: state.hostName,
    hostTimezone: tz,
    googleConnected: Boolean(state.google),
    eventType: {
      id: eventType.id,
      slug: eventType.slug,
      title: eventType.title,
      description: eventType.description,
      durationMinutes: eventType.durationMinutes,
      observerName: eventType.observerName || null,
      observerRole: eventType.observerRole || null,
    },
    slots,
  });
}

export async function POST(req: NextRequest, ctx: { params: Promise<{ slug: string }> }) {
  const { slug } = await ctx.params;
  const body = (await req.json().catch(() => null)) as {
    startIso?: string;
    name?: string;
    email?: string;
    guestEmails?: string[];
    timezone?: string;
    notes?: string;
  } | null;

  if (!body?.startIso || !body?.name?.trim() || !body?.email?.trim()) {
    return NextResponse.json({ success: false, error: 'Please provide your name, email, and a time slot.' }, { status: 400 });
  }
  const emailClean = body.email.trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(emailClean)) {
    return NextResponse.json({ success: false, error: 'Please enter a valid email address.' }, { status: 400 });
  }

  const startMs = new Date(body.startIso).getTime();
  if (!Number.isFinite(startMs) || startMs < Date.now() - 60_000) {
    return NextResponse.json({ success: false, error: 'Selected time slot is invalid or in the past.' }, { status: 400 });
  }

  const { state } = await loadCalendarState();
  const eventType = state.eventTypes.find((e) => e.slug === slug && e.active);
  if (!eventType) {
    return NextResponse.json({ success: false, error: 'Booking page not found.' }, { status: 404 });
  }

  const tz = state.hostTimezone || 'Asia/Manila';
  const startIso = new Date(startMs).toISOString();
  const endIso = new Date(startMs + eventType.durationMinutes * 60_000).toISOString();
  const slotDayYmd = formatYmdInTz(startMs, tz);

  // Re-verify live slot availability before booking so double-bookings cannot happen.
  const googleBusy = state.google
    ? await fetchGoogleBusySlots(
        state.google,
        new Date(startMs - 86_400_000).toISOString(),
        new Date(startMs + 86_400_000).toISOString(),
        async (refreshed) => {
          await mutateCalendarState((s) => ({ state: { ...s, google: refreshed }, result: null }));
        },
      )
    : [];

  const { slots } = computeAvailableSlots({ state, eventType, fromYmd: slotDayYmd, days: 2, googleBusy });
  if (!slots.includes(startIso)) {
    return NextResponse.json(
      { success: false, error: 'That time slot was just taken. Please pick another available time.' },
      { status: 409 },
    );
  }

  const extraGuests = (body.guestEmails ?? [])
    .map((e) => String(e).trim().toLowerCase())
    .filter((e) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e) && e !== emailClean)
    .slice(0, 5)
    .map((email) => ({ name: email.split('@')[0], email }));

  const observerAttendee =
    eventType.observerEmail &&
    eventType.observerEmail !== emailClean &&
    !extraGuests.some((g) => g.email === eventType.observerEmail)
      ? [{ name: eventType.observerName || 'SDR Observer', email: eventType.observerEmail }]
      : [];

  const attendees = [{ name: body.name.trim().slice(0, 120), email: emailClean }, ...observerAttendee, ...extraGuests];

  let googleEventId: string | undefined;
  let meetUrl: string | undefined;
  if (state.google) {
    try {
      const created = await createGoogleMeetEvent(
        state.google,
        {
          title: `${eventType.title} — ${body.name.trim()}`,
          description: [eventType.description, body.notes?.trim() ? `Guest notes: ${body.notes.trim()}` : ''].filter(Boolean).join('\n\n'),
          startIso,
          endIso,
          timeZone: tz,
          attendees,
        },
        async (refreshed) => {
          await mutateCalendarState((s) => ({ state: { ...s, google: refreshed }, result: null }));
        },
      );
      googleEventId = created.googleEventId;
      meetUrl = created.meetUrl || undefined;
    } catch (err) {
      console.error('[calendar/public book] Google Meet creation error:', err);
    }
  }

  const now = new Date().toISOString();
  const id = `cal_${crypto.randomBytes(8).toString('hex')}`;
  const booking: CalendarBooking = {
    id,
    kind: 'booking',
    eventTypeId: eventType.id,
    slug: eventType.slug,
    title: `${eventType.title} — ${body.name.trim().slice(0, 80)}`,
    description: eventType.description,
    startIso,
    endIso,
    durationMinutes: eventType.durationMinutes,
    guestTimezone: (body.timezone || 'America/New_York').trim().slice(0, 80),
    attendees,
    recurrence: { frequency: 'none' },
    googleEventId,
    meetUrl,
    status: 'confirmed',
    cancelToken: crypto.randomBytes(18).toString('hex'),
    icsUid: `${id}@appointmentlyy.com`,
    sequence: 0,
    remindersEnabled: eventType.remindersEnabled,
    remindersSent: {},
    notes: body.notes?.trim().slice(0, 1000) || undefined,
    createdAt: now,
    updatedAt: now,
  };

  await mutateCalendarState((s) => ({
    state: { ...s, bookings: [booking, ...s.bookings] },
    result: null,
  }));

  const email = await sendBookingInviteEmails({
    booking,
    hostName: state.hostName,
    hostEmail: state.hostEmail,
    hostTimezone: tz,
    origin: req.nextUrl.origin,
    kind: 'created',
  });

  return NextResponse.json({
    success: true,
    booking: {
      id: booking.id,
      title: booking.title,
      startIso: booking.startIso,
      endIso: booking.endIso,
      durationMinutes: booking.durationMinutes,
      guestTimezone: booking.guestTimezone,
      meetUrl: booking.meetUrl || null,
      manageUrl: `${req.nextUrl.origin}/book/manage/${booking.cancelToken}`,
    },
    email,
  });
}
