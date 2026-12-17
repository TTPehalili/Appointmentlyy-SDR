import { NextRequest, NextResponse } from 'next/server';
import { loadCalendarState, mutateCalendarState } from '@/lib/server/calendar/store';
import { deleteGoogleMeetEvent, fetchGoogleBusySlots, updateGoogleMeetEvent } from '@/lib/server/calendar/google';
import { computeAvailableSlots, formatYmdInTz, zonedWallToUtcMs } from '@/lib/server/calendar/slots';
import { sendBookingInviteEmails } from '@/lib/server/calendar/mail';
import type { CalendarBooking } from '@/lib/calendar/types';

/**
 * Guest self-service booking management via secret cancelToken:
 * GET    /api/calendar/manage/[token] -> booking summary + available slots for rescheduling
 * PATCH  /api/calendar/manage/[token] -> reschedule to a new startIso
 * DELETE /api/calendar/manage/[token] -> cancel the booking
 */
export async function GET(req: NextRequest, ctx: { params: Promise<{ token: string }> }) {
  const { token } = await ctx.params;
  const { state } = await loadCalendarState();
  const booking = state.bookings.find((b) => b.cancelToken === token);
  if (!booking) {
    return NextResponse.json({ success: false, error: 'Booking link not found.' }, { status: 404 });
  }

  const tz = state.hostTimezone || 'Asia/Manila';
  const eventType =
    state.eventTypes.find((e) => e.id === booking.eventTypeId || e.slug === booking.slug) || {
      id: 'ad-hoc',
      slug: 'meeting',
      title: booking.title,
      description: booking.description,
      durationMinutes: booking.durationMinutes,
      bufferBefore: 10,
      bufferAfter: 10,
      minNoticeHours: 2,
      maxDaysAhead: 30,
      active: true,
      remindersEnabled: true,
    };

  let slots: string[] = [];
  if (booking.status === 'confirmed') {
    const fromYmd = formatYmdInTz(Date.now(), tz);
    const rangeStartMs = zonedWallToUtcMs(fromYmd, '00:00', tz) - 86_400_000;
    const rangeEndMs = rangeStartMs + 23 * 86_400_000;
    const googleBusy = state.google
      ? await fetchGoogleBusySlots(
          state.google,
          new Date(rangeStartMs).toISOString(),
          new Date(rangeEndMs).toISOString(),
        )
      : [];
    const stateWithoutSelf = { ...state, bookings: state.bookings.filter((b) => b.id !== booking.id) };
    slots = computeAvailableSlots({ state: stateWithoutSelf, eventType, fromYmd, days: 21, googleBusy }).slots;
  }

  return NextResponse.json({
    success: true,
    hostName: state.hostName,
    hostEmail: state.hostEmail,
    booking: {
      id: booking.id,
      title: booking.title,
      description: booking.description,
      startIso: booking.startIso,
      endIso: booking.endIso,
      durationMinutes: booking.durationMinutes,
      guestTimezone: booking.guestTimezone,
      attendees: booking.attendees,
      recurrence: booking.recurrence,
      meetUrl: booking.meetUrl || null,
      status: booking.status,
    },
    slots,
  });
}

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ token: string }> }) {
  const { token } = await ctx.params;
  const body = (await req.json().catch(() => null)) as { startIso?: string } | null;
  if (!body?.startIso) {
    return NextResponse.json({ success: false, error: 'Select a new time slot.' }, { status: 400 });
  }
  const startMs = new Date(body.startIso).getTime();
  if (!Number.isFinite(startMs) || startMs < Date.now()) {
    return NextResponse.json({ success: false, error: 'Selected time slot is invalid.' }, { status: 400 });
  }

  const { state } = await loadCalendarState();
  const existing = state.bookings.find((b) => b.cancelToken === token);
  if (!existing) return NextResponse.json({ success: false, error: 'Booking not found.' }, { status: 404 });
  if (existing.status === 'cancelled') {
    return NextResponse.json({ success: false, error: 'This booking has already been cancelled.' }, { status: 400 });
  }

  const startIso = new Date(startMs).toISOString();
  const endIso = new Date(startMs + existing.durationMinutes * 60_000).toISOString();

  if (state.google && existing.googleEventId) {
    await updateGoogleMeetEvent(
      state.google,
      existing.googleEventId,
      {
        title: existing.title,
        description: existing.description,
        startIso,
        endIso,
        timeZone: state.hostTimezone || 'Asia/Manila',
        recurrence: existing.recurrence,
      },
      async (refreshed) => {
        await mutateCalendarState((s) => ({ state: { ...s, google: refreshed }, result: null }));
      },
    );
  }

  const updated: CalendarBooking = {
    ...existing,
    startIso,
    endIso,
    sequence: existing.sequence + 1,
    remindersSent: {},
    updatedAt: new Date().toISOString(),
  };

  await mutateCalendarState((s) => ({
    state: { ...s, bookings: s.bookings.map((b) => (b.id === existing.id ? updated : b)) },
    result: null,
  }));

  await sendBookingInviteEmails({
    booking: updated,
    hostName: state.hostName,
    hostEmail: state.hostEmail,
    hostTimezone: state.hostTimezone,
    origin: req.nextUrl.origin,
    kind: 'rescheduled',
  });

  return NextResponse.json({
    success: true,
    booking: {
      id: updated.id,
      title: updated.title,
      startIso: updated.startIso,
      endIso: updated.endIso,
      meetUrl: updated.meetUrl || null,
      status: updated.status,
    },
  });
}

export async function DELETE(req: NextRequest, ctx: { params: Promise<{ token: string }> }) {
  const { token } = await ctx.params;
  const { state } = await loadCalendarState();
  const existing = state.bookings.find((b) => b.cancelToken === token);
  if (!existing) return NextResponse.json({ success: false, error: 'Booking not found.' }, { status: 404 });

  if (state.google && existing.googleEventId) {
    await deleteGoogleMeetEvent(state.google, existing.googleEventId, async (refreshed) => {
      await mutateCalendarState((s) => ({ state: { ...s, google: refreshed }, result: null }));
    });
  }

  const cancelled: CalendarBooking = {
    ...existing,
    status: 'cancelled',
    sequence: existing.sequence + 1,
    updatedAt: new Date().toISOString(),
  };

  await mutateCalendarState((s) => ({
    state: { ...s, bookings: s.bookings.map((b) => (b.id === existing.id ? cancelled : b)) },
    result: null,
  }));

  await sendBookingInviteEmails({
    booking: cancelled,
    hostName: state.hostName,
    hostEmail: state.hostEmail,
    hostTimezone: state.hostTimezone,
    origin: req.nextUrl.origin,
    kind: 'cancelled',
  });

  return NextResponse.json({ success: true });
}
