/**
 * Branded email & .ics invite delivery from emil@appointmentlyy.com via Resend.
 * Handles initial invites, reschedules, cancellations, and 24h / 1h reminders.
 */
import { getResendApiKey } from '@/lib/resendConfig';
import { loadSettings } from '@/lib/server/agreements/core';
import { isDemoMode } from '@/lib/demoDeployment';
import type { CalendarBooking } from '@/lib/calendar/types';
import { buildIcsInvite, recurrenceLabel } from '@/lib/server/calendar/ics';

export interface CalendarMailResult {
  ok: boolean;
  error?: string;
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function formatMeetingWhen(startIso: string, endIso: string, timeZone: string): string {
  try {
    const s = new Date(startIso);
    const e = new Date(endIso);
    const datePart = new Intl.DateTimeFormat('en-US', {
      timeZone,
      weekday: 'long',
      month: 'long',
      day: 'numeric',
      year: 'numeric',
    }).format(s);
    const startTime = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    }).format(s);
    const endTime = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
      timeZoneName: 'short',
    }).format(e);
    return `${datePart} · ${startTime} – ${endTime}`;
  } catch {
    return `${startIso} – ${endIso}`;
  }
}

async function resolveSender(fallbackName: string, fallbackEmail: string): Promise<{ from: string; replyTo: string }> {
  try {
    const { settings } = await loadSettings();
    const name = (settings.senderName || fallbackName).replace(/[<>"\,;:\r\n]/g, '').trim();
    const email = (settings.senderEmail || fallbackEmail).replace(/[\s<>,;]/g, '').trim();
    const replyTo = (settings.replyTo || email).trim();
    return { from: name ? `${name} <${email}>` : email, replyTo };
  } catch {
    return { from: `${fallbackName} <${fallbackEmail}>`, replyTo: fallbackEmail };
  }
}

async function sendViaResend(params: {
  to: string[];
  subject: string;
  html: string;
  text: string;
  ics?: { filename: string; content: string; method: 'REQUEST' | 'CANCEL' };
  hostName: string;
  hostEmail: string;
}): Promise<CalendarMailResult> {
  if (isDemoMode()) return { ok: false, error: 'Email is disabled in demo mode.' };
  const apiKey = getResendApiKey();
  if (!apiKey) return { ok: false, error: 'RESEND_API_KEY is not configured on this server.' };
  const recipients = params.to.map((e) => e.trim()).filter(Boolean);
  if (!recipients.length) return { ok: false, error: 'No recipient email addresses.' };

  const sender = await resolveSender(params.hostName, params.hostEmail);
  const body: Record<string, unknown> = {
    from: sender.from,
    to: recipients,
    reply_to: sender.replyTo,
    subject: params.subject.replace(/[\r\n]+/g, ' ').slice(0, 240),
    html: params.html,
    text: params.text,
  };
  if (params.ics) {
    body.attachments = [
      {
        filename: params.ics.filename,
        content: Buffer.from(params.ics.content, 'utf8').toString('base64'),
        content_type: `text/calendar; method=${params.ics.method}; charset=UTF-8`,
      },
    ];
  }

  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      console.error('[calendar/mail] Resend error:', res.status, txt);
      return { ok: false, error: `Email delivery failed (${res.status}).` };
    }
    return { ok: true };
  } catch (err) {
    console.error('[calendar/mail] network error:', err);
    return { ok: false, error: 'Could not reach Resend.' };
  }
}

function wrapCard(title: string, badge: string, bodyHtml: string): string {
  return `<!doctype html>
<html>
<body style="margin:0;padding:24px;background:#f7f7f8;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#111827;">
  <div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #e5e7eb;border-radius:12px;overflow:hidden;">
    <div style="background:#111114;padding:18px 24px;display:flex;align-items:center;justify-content:space-between;">
      <span style="color:#ffffff;font-weight:700;font-size:16px;letter-spacing:-0.01em;">Appointmentlyy</span>
      <span style="color:#fb7185;font-size:11px;font-weight:600;text-transform:uppercase;letter-spacing:0.08em;">${escapeHtml(badge)}</span>
    </div>
    <div style="padding:24px;">
      <h1 style="margin:0 0 12px;font-size:20px;line-height:1.3;color:#111827;">${escapeHtml(title)}</h1>
      ${bodyHtml}
    </div>
    <div style="padding:14px 24px;background:#f9fafb;border-top:1px solid #e5e7eb;font-size:12px;color:#6b7280;">
      Sent by Appointmentlyy · Reply directly to this email if you need anything.
    </div>
  </div>
</body>
</html>`;
}

export async function sendBookingInviteEmails(params: {
  booking: CalendarBooking;
  hostName: string;
  hostEmail: string;
  hostTimezone: string;
  origin: string;
  kind: 'created' | 'rescheduled' | 'cancelled';
}): Promise<CalendarMailResult> {
  const { booking, hostName, hostEmail, hostTimezone, origin, kind } = params;
  const manageUrl = `${origin.replace(/\/$/, '')}/book/manage/${booking.cancelToken}`;
  const method = kind === 'cancelled' ? 'CANCEL' : 'REQUEST';
  const ics = buildIcsInvite({ booking, hostName, hostEmail, method, manageUrl });

  const guestWhen = formatMeetingWhen(booking.startIso, booking.endIso, booking.guestTimezone || 'America/New_York');
  const rec = recurrenceLabel(booking.recurrence);
  const badge = kind === 'cancelled' ? 'Cancelled' : kind === 'rescheduled' ? 'Rescheduled' : 'Confirmed';
  const subjectPrefix = kind === 'cancelled' ? 'Cancelled: ' : kind === 'rescheduled' ? 'Updated: ' : 'Invitation: ';
  const subject = `${subjectPrefix}${booking.title} (${hostName})`;

  const meetBlock =
    booking.meetUrl && kind !== 'cancelled'
      ? `<p style="margin:20px 0;"><a href="${escapeHtml(booking.meetUrl)}" style="display:inline-block;background:#e11d48;color:#ffffff;text-decoration:none;font-weight:600;padding:11px 20px;border-radius:8px;font-size:14px;">Join Google Meet</a></p>
         <p style="margin:0 0 14px;font-size:12px;color:#6b7280;word-break:break-all;">Meet link: <a href="${escapeHtml(booking.meetUrl)}" style="color:#e11d48;">${escapeHtml(booking.meetUrl)}</a></p>`
      : '';

  const detailsHtml = `
    <p style="margin:0 0 14px;font-size:14px;line-height:1.55;color:#374151;">
      ${kind === 'cancelled' ? 'This meeting has been cancelled.' : kind === 'rescheduled' ? 'Your meeting time has been updated. The attached calendar invite will update your calendar automatically.' : 'You are confirmed! A calendar invite (.ics) is attached so you can add this directly to Google Calendar, Outlook, or Apple Calendar.'}
    </p>
    <div style="background:#f9fafb;border:1px solid #e5e7eb;border-radius:8px;padding:14px 16px;margin:14px 0;font-size:14px;line-height:1.6;">
      <div><strong>When:</strong> ${escapeHtml(guestWhen)}</div>
      ${booking.recurrence.frequency !== 'none' ? `<div><strong>Repeats:</strong> ${escapeHtml(rec)}</div>` : ''}
      <div><strong>Host:</strong> ${escapeHtml(hostName)} (${escapeHtml(hostEmail)})</div>
      ${booking.description ? `<div style="margin-top:8px;color:#4b5563;">${escapeHtml(booking.description)}</div>` : ''}
      ${booking.notes ? `<div style="margin-top:8px;color:#4b5563;"><strong>Notes:</strong> ${escapeHtml(booking.notes)}</div>` : ''}
    </div>
    ${meetBlock}
    ${kind !== 'cancelled' ? `<p style="margin:16px 0 0;font-size:13px;color:#6b7280;">Need to change plans? <a href="${escapeHtml(manageUrl)}" style="color:#111827;font-weight:500;">Reschedule or cancel here</a>.</p>` : ''}
  `;

  const text = [
    `${badge}: ${booking.title}`,
    `When: ${guestWhen}`,
    ...(booking.recurrence.frequency !== 'none' ? [`Repeats: ${rec}`] : []),
    `Host: ${hostName} (${hostEmail})`,
    ...(booking.meetUrl && kind !== 'cancelled' ? [`Google Meet: ${booking.meetUrl}`] : []),
    ...(booking.notes ? [`Notes: ${booking.notes}`] : []),
    ...(kind !== 'cancelled' ? [`Manage / Reschedule: ${manageUrl}`] : []),
  ].join('\n');

  // Send to guests
  const guestEmails = booking.attendees.map((a) => a.email);
  const guestResult = await sendViaResend({
    to: guestEmails,
    subject,
    html: wrapCard(booking.title, badge, detailsHtml),
    text,
    ics: { filename: 'invite.ics', content: ics, method },
    hostName,
    hostEmail,
  });

  // Also send a quick copy/alert to hostEmail so Emil has a record in his Appointmentlyy inbox
  const hostWhen = formatMeetingWhen(booking.startIso, booking.endIso, hostTimezone || 'Asia/Manila');
  await sendViaResend({
    to: [hostEmail],
    subject: `[Calendar ${badge}] ${booking.title}`,
    html: wrapCard(
      `${badge}: ${booking.title}`,
      'Host copy',
      `<div style="background:#f9fafb;border:1px solid #e5e7eb;border-radius:8px;padding:14px 16px;font-size:14px;line-height:1.6;">
        <div><strong>Your time (${escapeHtml(hostTimezone)}):</strong> ${escapeHtml(hostWhen)}</div>
        <div><strong>Guest time (${escapeHtml(booking.guestTimezone)}):</strong> ${escapeHtml(guestWhen)}</div>
        <div><strong>Attendees:</strong> ${escapeHtml(booking.attendees.map((a) => `${a.name} <${a.email}>`).join(', '))}</div>
        ${booking.recurrence.frequency !== 'none' ? `<div><strong>Repeats:</strong> ${escapeHtml(rec)}</div>` : ''}
        ${booking.meetUrl ? `<div><strong>Google Meet:</strong> <a href="${escapeHtml(booking.meetUrl)}">${escapeHtml(booking.meetUrl)}</a></div>` : ''}
        ${booking.notes ? `<div><strong>Notes:</strong> ${escapeHtml(booking.notes)}</div>` : ''}
      </div>`,
    ),
    text: `${badge}: ${booking.title}\nYour time: ${hostWhen}\nAttendees: ${booking.attendees.map((a) => a.email).join(', ')}\nMeet: ${booking.meetUrl || 'n/a'}`,
    hostName,
    hostEmail,
  }).catch(() => undefined);

  return guestResult;
}

export async function sendReminderEmail(params: {
  booking: CalendarBooking;
  occurrenceStartIso: string;
  occurrenceEndIso: string;
  windowLabel: '24 hours' | '1 hour';
  hostName: string;
  hostEmail: string;
  origin: string;
}): Promise<CalendarMailResult> {
  const { booking, occurrenceStartIso, occurrenceEndIso, windowLabel, hostName, hostEmail, origin } = params;
  const manageUrl = `${origin.replace(/\/$/, '')}/book/manage/${booking.cancelToken}`;
  const guestWhen = formatMeetingWhen(occurrenceStartIso, occurrenceEndIso, booking.guestTimezone || 'America/New_York');

  const bodyHtml = `
    <p style="margin:0 0 14px;font-size:14px;line-height:1.55;color:#374151;">
      Friendly reminder — your meeting with <strong>${escapeHtml(hostName)}</strong> starts in <strong>${escapeHtml(windowLabel)}</strong>.
    </p>
    <div style="background:#f9fafb;border:1px solid #e5e7eb;border-radius:8px;padding:14px 16px;margin:14px 0;font-size:14px;line-height:1.6;">
      <div><strong>Meeting:</strong> ${escapeHtml(booking.title)}</div>
      <div><strong>When:</strong> ${escapeHtml(guestWhen)}</div>
      <div><strong>Host:</strong> ${escapeHtml(hostName)} (${escapeHtml(hostEmail)})</div>
    </div>
    ${booking.meetUrl ? `<p style="margin:20px 0;"><a href="${escapeHtml(booking.meetUrl)}" style="display:inline-block;background:#e11d48;color:#ffffff;text-decoration:none;font-weight:600;padding:11px 20px;border-radius:8px;font-size:14px;">Join Google Meet</a></p>` : ''}
    <p style="margin:14px 0 0;font-size:13px;color:#6b7280;">Need to reschedule? <a href="${escapeHtml(manageUrl)}" style="color:#111827;font-weight:500;">Manage booking</a>.</p>
  `;

  return sendViaResend({
    to: booking.attendees.map((a) => a.email),
    subject: `Reminder (${windowLabel}): ${booking.title}`,
    html: wrapCard(booking.title, `Starts in ${windowLabel}`, bodyHtml),
    text: `Reminder: ${booking.title} starts in ${windowLabel}.\nWhen: ${guestWhen}\nGoogle Meet: ${booking.meetUrl || 'See calendar invite'}\nManage: ${manageUrl}`,
    hostName,
    hostEmail,
  });
}
