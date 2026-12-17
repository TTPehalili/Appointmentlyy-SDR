import { NextRequest, NextResponse } from 'next/server';
import { requireOwner } from '@/lib/server/agreements/core';
import { loadCalendarState, mutateCalendarState } from '@/lib/server/calendar/store';
import { getGoogleOAuthConfig } from '@/lib/server/calendar/google';
import { publicGoogleOf, slugifyEvent, type EventType, type WeeklyAvailability } from '@/lib/calendar/types';

/**
 * Owner Calendar console API:
 * GET   /api/calendar  -> host settings, Google connection status, event types, bookings
 * PATCH /api/calendar  -> update host settings, availability, blackout dates, or event types
 */
export async function GET(req: NextRequest) {
  const owner = await requireOwner(req);
  if (owner instanceof NextResponse) return owner;

  const { state, backend, needsMigration } = await loadCalendarState();
  const oauth = getGoogleOAuthConfig(req.nextUrl.origin);

  return NextResponse.json({
    success: true,
    hostName: state.hostName,
    hostEmail: state.hostEmail,
    hostTimezone: state.hostTimezone,
    blackoutDates: state.blackoutDates,
    availability: state.availability,
    google: publicGoogleOf(state.google),
    googleConfigured: oauth.configured,
    eventTypes: state.eventTypes,
    bookings: [...state.bookings].sort((a, b) => b.startIso.localeCompare(a.startIso)),
    backend,
    needsMigration,
  });
}

export async function PATCH(req: NextRequest) {
  const owner = await requireOwner(req);
  if (owner instanceof NextResponse) return owner;

  const body = (await req.json().catch(() => null)) as {
    hostName?: string;
    hostEmail?: string;
    hostTimezone?: string;
    blackoutDates?: string[];
    availability?: WeeklyAvailability;
    eventTypes?: EventType[];
  } | null;
  if (!body || typeof body !== 'object') {
    return NextResponse.json({ success: false, error: 'Invalid JSON payload.' }, { status: 400 });
  }

  const updated = await mutateCalendarState((state) => {
    const next = { ...state };
    if (typeof body.hostName === 'string' && body.hostName.trim()) {
      next.hostName = body.hostName.trim().slice(0, 120);
    }
    if (typeof body.hostEmail === 'string' && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(body.hostEmail.trim())) {
      next.hostEmail = body.hostEmail.trim().toLowerCase();
    }
    if (typeof body.hostTimezone === 'string' && body.hostTimezone.trim()) {
      next.hostTimezone = body.hostTimezone.trim().slice(0, 80);
    }
    if (Array.isArray(body.blackoutDates)) {
      next.blackoutDates = Array.from(
        new Set(body.blackoutDates.map((d) => String(d).trim()).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))),
      ).sort();
    }
    if (body.availability && typeof body.availability === 'object') {
      next.availability = { ...next.availability, ...body.availability };
    }
    if (Array.isArray(body.eventTypes)) {
      const seenSlugs = new Set<string>();
      const cleaned: EventType[] = [];
      for (const raw of body.eventTypes) {
        const slug = slugifyEvent(raw.slug || raw.title || 'meeting');
        if (!slug || seenSlugs.has(slug)) continue;
        seenSlugs.add(slug);
        cleaned.push({
          id: (raw.id || `evt-${slug}`).trim().slice(0, 60),
          slug,
          title: (raw.title || 'Meeting').trim().slice(0, 120),
          description: (raw.description || '').trim().slice(0, 600),
          durationMinutes: Math.max(15, Math.min(180, Number(raw.durationMinutes) || 30)),
          bufferBefore: Math.max(0, Math.min(60, Number(raw.bufferBefore) || 0)),
          bufferAfter: Math.max(0, Math.min(60, Number(raw.bufferAfter) || 0)),
          minNoticeHours: Math.max(0, Math.min(168, Number(raw.minNoticeHours) || 0)),
          maxDaysAhead: Math.max(1, Math.min(180, Number(raw.maxDaysAhead) || 45)),
          active: raw.active !== false,
          remindersEnabled: raw.remindersEnabled !== false,
          observerName: typeof raw.observerName === 'string' && raw.observerName.trim() ? raw.observerName.trim().slice(0, 120) : undefined,
          observerRole: typeof raw.observerRole === 'string' && raw.observerRole.trim() ? raw.observerRole.trim().slice(0, 120) : undefined,
          observerEmail:
            typeof raw.observerEmail === 'string' && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(raw.observerEmail.trim())
              ? raw.observerEmail.trim().toLowerCase()
              : undefined,
        });
      }
      if (cleaned.length > 0) next.eventTypes = cleaned;
    }
    return { state: next, result: next };
  });

  return NextResponse.json({
    success: true,
    hostName: updated.hostName,
    hostEmail: updated.hostEmail,
    hostTimezone: updated.hostTimezone,
    blackoutDates: updated.blackoutDates,
    availability: updated.availability,
    eventTypes: updated.eventTypes,
  });
}
