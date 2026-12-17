import { NextRequest, NextResponse } from 'next/server';
import { requireOwner } from '@/lib/server/agreements/core';
import { loadCalendarState, mutateCalendarState } from '@/lib/server/calendar/store';
import { deleteGoogleMeetEvent, updateGoogleMeetEvent } from '@/lib/server/calendar/google';
import { sendBookingInviteEmails } from '@/lib/server/calendar/mail';
import type { CalendarBooking } from '@/lib/calendar/types';

/** Owner reschedule (PATCH) or cancel (DELETE) a booking or recurring invite. */
export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const owner = await requireOwner(req);
  if (owner instanceof NextResponse) return owner;

  const { id } = await ctx.params;
  const body = (await req.json().catch(() => null)) as { startIso?: string; durationMinutes?: number; notes?: string } | null;
  if (!body?.startIso) {
    return NextResponse.json({ success: false, error: 'New startIso is required.' }, { status: 400 });
  }
  const startMs = new Date(body.startIso).getTime();
  if (!Number.isFinite(startMs)) {
    return NextResponse.json({ success: false, error: 'Invalid startIso.' }, { status: 400 });
  }

  const { state } = await loadCalendarState();
  const existing = state.bookings.find((b) => b.id === id);
  if (!existing) return NextResponse.json({ success: false, error: 'Booking not found.' }, { status: 404 });

  const durationMinutes = Math.max(15, Math.min(240, Number(body.durationMinutes) || existing.durationMinutes));
  const startIso = new Date(startMs).toISOString();
  const endIso = new Date(startMs + durationMinutes * 60_000).toISOString();

  if (state.google && existing.googleEventId) {
    await updateGoogleMeetEvent(
      state.google,
      existing.googleEventId,
      {
        title: existing.title,
        description: [existing.description, body.notes ?? existing.notes].filter(Boolean).join('\n\n'),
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
    durationMinutes,
    notes: body.notes !== undefined ? body.notes.trim() || undefined : existing.notes,
    sequence: existing.sequence + 1,
    status: 'confirmed',
    remindersSent: {},
    updatedAt: new Date().toISOString(),
  };

  await mutateCalendarState((s) => ({
    state: { ...s, bookings: s.bookings.map((b) => (b.id === id ? updated : b)) },
    result: null,
  }));

  const email = await sendBookingInviteEmails({
    booking: updated,
    hostName: state.hostName,
    hostEmail: state.hostEmail,
    hostTimezone: state.hostTimezone,
    origin: req.nextUrl.origin,
    kind: 'rescheduled',
  });

  return NextResponse.json({ success: true, booking: updated, email });
}

export async function DELETE(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const owner = await requireOwner(req);
  if (owner instanceof NextResponse) return owner;

  const { id } = await ctx.params;
  const { state } = await loadCalendarState();
  const existing = state.bookings.find((b) => b.id === id);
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
    state: { ...s, bookings: s.bookings.map((b) => (b.id === id ? cancelled : b)) },
    result: null,
  }));

  const email = await sendBookingInviteEmails({
    booking: cancelled,
    hostName: state.hostName,
    hostEmail: state.hostEmail,
    hostTimezone: state.hostTimezone,
    origin: req.nextUrl.origin,
    kind: 'cancelled',
  });

  return NextResponse.json({ success: true, booking: cancelled, email });
}
