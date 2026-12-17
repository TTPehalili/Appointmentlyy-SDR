/**
 * RFC 5545 .ics calendar invite builder (supports single & recurring meetings, REQUEST & CANCEL)
 * plus occurrence expander for 24h / 1h reminder scheduling.
 */
import type { CalendarBooking, RecurrenceRule } from '@/lib/calendar/types';

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

/** Format an ISO timestamp as UTC iCalendar stamp: YYYYMMDDTHHMMSSZ */
export function toIcsUtc(iso: string): string {
  const d = new Date(iso);
  return (
    `${d.getUTCFullYear()}${pad2(d.getUTCMonth() + 1)}${pad2(d.getUTCDate())}` +
    `T${pad2(d.getUTCHours())}${pad2(d.getUTCMinutes())}${pad2(d.getUTCSeconds())}Z`
  );
}

function escapeIcsText(raw: string): string {
  return raw
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

/** Fold lines to <=75 octets per RFC 5545 §3.1. */
function foldLine(line: string): string {
  if (line.length <= 74) return line;
  const out: string[] = [];
  let i = 0;
  while (i < line.length) {
    const chunk = i === 0 ? 74 : 73;
    out.push((i === 0 ? '' : ' ') + line.slice(i, i + chunk));
    i += chunk;
  }
  return out.join('\r\n');
}

/** Build an RFC 5545 RRULE value (without the "RRULE:" prefix), or null if one-time. */
export function buildRRule(rule: RecurrenceRule | undefined): string | null {
  if (!rule || rule.frequency === 'none') return null;
  const parts: string[] = [];
  if (rule.frequency === 'weekly') {
    parts.push('FREQ=WEEKLY', 'INTERVAL=1');
  } else if (rule.frequency === 'biweekly') {
    parts.push('FREQ=WEEKLY', 'INTERVAL=2');
  } else if (rule.frequency === 'monthly') {
    parts.push('FREQ=MONTHLY', 'INTERVAL=1');
  } else {
    return null;
  }
  if (rule.count && Number.isFinite(rule.count) && rule.count > 0) {
    parts.push(`COUNT=${Math.min(Math.floor(rule.count), 104)}`);
  } else if (rule.until && /^\d{4}-\d{2}-\d{2}$/.test(rule.until)) {
    const untilClean = rule.until.replace(/-/g, '') + 'T235959Z';
    parts.push(`UNTIL=${untilClean}`);
  }
  return parts.join(';');
}

export function recurrenceLabel(rule: RecurrenceRule | undefined): string {
  if (!rule || rule.frequency === 'none') return 'One-time';
  const base =
    rule.frequency === 'weekly'
      ? 'Weekly'
      : rule.frequency === 'biweekly'
        ? 'Every 2 weeks'
        : 'Monthly';
  if (rule.count) return `${base} (${rule.count} sessions)`;
  if (rule.until) return `${base} (until ${rule.until})`;
  return `${base} (ongoing)`;
}

export function buildIcsInvite(params: {
  booking: CalendarBooking;
  hostName: string;
  hostEmail: string;
  method: 'REQUEST' | 'CANCEL';
  manageUrl?: string;
}): string {
  const { booking, hostName, hostEmail, method, manageUrl } = params;
  const descParts: string[] = [];
  if (booking.description?.trim()) descParts.push(booking.description.trim());
  if (booking.meetUrl) descParts.push(`Join Google Meet: ${booking.meetUrl}`);
  if (booking.notes?.trim()) descParts.push(`Notes: ${booking.notes.trim()}`);
  if (manageUrl && method === 'REQUEST') descParts.push(`Reschedule or cancel: ${manageUrl}`);

  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Appointmentlyy//Calendar//EN',
    'CALSCALE:GREGORIAN',
    `METHOD:${method}`,
    'BEGIN:VEVENT',
    `UID:${booking.icsUid}`,
    `DTSTAMP:${toIcsUtc(new Date().toISOString())}`,
    `DTSTART:${toIcsUtc(booking.startIso)}`,
    `DTEND:${toIcsUtc(booking.endIso)}`,
    `SEQUENCE:${booking.sequence}`,
    `STATUS:${method === 'CANCEL' ? 'CANCELLED' : 'CONFIRMED'}`,
    `SUMMARY:${escapeIcsText(booking.title)}`,
    `DESCRIPTION:${escapeIcsText(descParts.join('\n\n'))}`,
    ...(booking.meetUrl ? [`LOCATION:${escapeIcsText(booking.meetUrl)}`, `URL:${booking.meetUrl}`] : []),
    `ORGANIZER;CN="${hostName.replace(/"/g, '')}":mailto:${hostEmail}`,
  ];

  const rrule = buildRRule(booking.recurrence);
  if (rrule) lines.push(`RRULE:${rrule}`);

  for (const a of booking.attendees) {
    const cn = (a.name || a.email).replace(/"/g, '');
    lines.push(`ATTENDEE;CUTYPE=INDIVIDUAL;ROLE=REQ-PARTICIPANT;PARTSTAT=NEEDS-ACTION;RSVP=TRUE;CN="${cn}":mailto:${a.email}`);
  }

  if (method === 'REQUEST') {
    lines.push(
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      'DESCRIPTION:Meeting reminder',
      'TRIGGER:-PT15M',
      'END:VALARM',
    );
  }

  lines.push('END:VEVENT', 'END:VCALENDAR');
  return lines.map(foldLine).join('\r\n') + '\r\n';
}

/**
 * Expand occurrences of a booking that fall within [windowStartMs, windowEndMs].
 * Used by both slot conflict detection and 24h / 1h automated reminders.
 */
export function expandOccurrences(
  booking: CalendarBooking,
  windowStartMs: number,
  windowEndMs: number,
): { startIso: string; endIso: string; startMs: number; endMs: number }[] {
  if (booking.status === 'cancelled') return [];
  const start0 = new Date(booking.startIso).getTime();
  const durationMs = Math.max(booking.durationMinutes, 5) * 60_000;
  if (!Number.isFinite(start0)) return [];

  const freq = booking.recurrence?.frequency ?? 'none';
  if (freq === 'none') {
    const end0 = start0 + durationMs;
    if (end0 >= windowStartMs && start0 <= windowEndMs) {
      return [{ startIso: new Date(start0).toISOString(), endIso: new Date(end0).toISOString(), startMs: start0, endMs: end0 }];
    }
    return [];
  }

  const maxCount = booking.recurrence.count && booking.recurrence.count > 0 ? Math.min(booking.recurrence.count, 104) : 104;
  const untilMs =
    booking.recurrence.until && /^\d{4}-\d{2}-\d{2}$/.test(booking.recurrence.until)
      ? new Date(`${booking.recurrence.until}T23:59:59Z`).getTime()
      : Number.POSITIVE_INFINITY;

  const out: { startIso: string; endIso: string; startMs: number; endMs: number }[] = [];
  for (let i = 0; i < maxCount; i++) {
    let curMs: number;
    if (freq === 'weekly') {
      curMs = start0 + i * 7 * 86_400_000;
    } else if (freq === 'biweekly') {
      curMs = start0 + i * 14 * 86_400_000;
    } else {
      const d = new Date(start0);
      d.setUTCMonth(d.getUTCMonth() + i);
      curMs = d.getTime();
    }
    if (curMs > untilMs || curMs > windowEndMs) break;
    const endMs = curMs + durationMs;
    if (endMs >= windowStartMs) {
      out.push({ startIso: new Date(curMs).toISOString(), endIso: new Date(endMs).toISOString(), startMs: curMs, endMs });
    }
  }
  return out;
}
