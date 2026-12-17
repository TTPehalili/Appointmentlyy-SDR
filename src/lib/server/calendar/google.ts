/**
 * Server-only Google OAuth 2.0 + Google Calendar REST API v3 client (zero external npm packages).
 * Always uses sendUpdates=none so Google creates the Google Meet room on the host's personal
 * Google Pro account WITHOUT emailing guests from @gmail.com — Appointmentlyy sends the branded
 * .ics invite from emil@appointmentlyy.com via Resend instead.
 */
import crypto from 'node:crypto';
import type { CalendarAttendee, GoogleConnection, RecurrenceRule } from '@/lib/calendar/types';
import { buildRRule } from '@/lib/server/calendar/ics';

const GOOGLE_AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const GOOGLE_CAL_API = 'https://www.googleapis.com/calendar/v3';
const GOOGLE_USERINFO_URL = 'https://www.googleapis.com/oauth2/v2/userinfo';

const SCOPES = [
  'https://www.googleapis.com/auth/calendar.events',
  'https://www.googleapis.com/auth/calendar.readonly',
  'https://www.googleapis.com/auth/userinfo.email',
].join(' ');

export interface GoogleOAuthConfig {
  configured: boolean;
  clientId: string;
  clientSecret: string;
  redirectUri: string;
}

export function getGoogleOAuthConfig(origin?: string): GoogleOAuthConfig {
  const clientId = (process.env.GOOGLE_OAUTH_CLIENT_ID || '').trim();
  const clientSecret = (process.env.GOOGLE_OAUTH_CLIENT_SECRET || '').trim();
  const redirectUri = (
    process.env.GOOGLE_OAUTH_REDIRECT_URI ||
    (origin ? `${origin.replace(/\/$/, '')}/api/calendar/google/callback` : '')
  ).trim();
  return {
    configured: Boolean(clientId && clientSecret && redirectUri),
    clientId,
    clientSecret,
    redirectUri,
  };
}

export function buildGoogleAuthUrl(state: string, origin?: string): string {
  const cfg = getGoogleOAuthConfig(origin);
  if (!cfg.configured) throw new Error('Google OAuth env vars are not configured.');
  const params = new URLSearchParams({
    client_id: cfg.clientId,
    redirect_uri: cfg.redirectUri,
    response_type: 'code',
    scope: SCOPES,
    access_type: 'offline',
    prompt: 'consent',
    include_granted_scopes: 'true',
    state,
  });
  return `${GOOGLE_AUTH_URL}?${params.toString()}`;
}

export async function exchangeGoogleCode(code: string, origin?: string): Promise<GoogleConnection> {
  const cfg = getGoogleOAuthConfig(origin);
  if (!cfg.configured) throw new Error('Google OAuth env vars are not configured.');

  const body = new URLSearchParams({
    code,
    client_id: cfg.clientId,
    client_secret: cfg.clientSecret,
    redirect_uri: cfg.redirectUri,
    grant_type: 'authorization_code',
  });

  const res = await fetch(GOOGLE_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });
  const data = (await res.json().catch(() => ({}))) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    error?: string;
    error_description?: string;
  };
  if (!res.ok || !data.access_token) {
    throw new Error(data.error_description || data.error || `Google token exchange failed (${res.status}).`);
  }
  if (!data.refresh_token) {
    throw new Error('Google did not return a refresh token. Revoke app access in your Google Account security settings and reconnect.');
  }

  let email = 'connected@gmail.com';
  try {
    const infoRes = await fetch(GOOGLE_USERINFO_URL, {
      headers: { Authorization: `Bearer ${data.access_token}` },
    });
    const info = (await infoRes.json().catch(() => ({}))) as { email?: string };
    if (info.email) email = info.email;
  } catch {
    // non-fatal
  }

  return {
    email,
    calendarId: 'primary',
    accessToken: data.access_token,
    refreshToken: data.refresh_token,
    expiryMs: Date.now() + Math.max(60, (data.expires_in ?? 3600) - 60) * 1000,
    connectedAt: new Date().toISOString(),
  };
}

export async function refreshGoogleToken(conn: GoogleConnection): Promise<GoogleConnection> {
  const cfg = getGoogleOAuthConfig();
  if (!cfg.clientId || !cfg.clientSecret) {
    throw new Error('Google OAuth env vars are missing on the server.');
  }
  const body = new URLSearchParams({
    client_id: cfg.clientId,
    client_secret: cfg.clientSecret,
    refresh_token: conn.refreshToken,
    grant_type: 'refresh_token',
  });
  const res = await fetch(GOOGLE_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });
  const data = (await res.json().catch(() => ({}))) as {
    access_token?: string;
    expires_in?: number;
    error?: string;
    error_description?: string;
  };
  if (!res.ok || !data.access_token) {
    throw new Error(data.error_description || data.error || `Google token refresh failed (${res.status}).`);
  }
  return {
    ...conn,
    accessToken: data.access_token,
    expiryMs: Date.now() + Math.max(60, (data.expires_in ?? 3600) - 60) * 1000,
  };
}

export async function ensureValidGoogleConnection(
  conn: GoogleConnection,
  onRefreshed?: (updated: GoogleConnection) => Promise<void> | void,
): Promise<GoogleConnection> {
  if (conn.accessToken && Date.now() < conn.expiryMs - 30_000) return conn;
  const refreshed = await refreshGoogleToken(conn);
  if (onRefreshed) await onRefreshed(refreshed);
  return refreshed;
}

export async function fetchGoogleBusySlots(
  conn: GoogleConnection,
  timeMinIso: string,
  timeMaxIso: string,
  onRefreshed?: (updated: GoogleConnection) => Promise<void> | void,
): Promise<{ startMs: number; endMs: number }[]> {
  try {
    const valid = await ensureValidGoogleConnection(conn, onRefreshed);
    const calId = valid.calendarId || 'primary';
    const res = await fetch(`${GOOGLE_CAL_API}/freeBusy`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${valid.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        timeMin: timeMinIso,
        timeMax: timeMaxIso,
        items: [{ id: calId }],
      }),
    });
    if (!res.ok) {
      console.error('[calendar/google] freeBusy failed:', res.status, await res.text().catch(() => ''));
      return [];
    }
    const data = (await res.json()) as {
      calendars?: Record<string, { busy?: { start: string; end: string }[] }>;
    };
    const busy = data.calendars?.[calId]?.busy ?? [];
    return busy
      .map((b) => ({ startMs: new Date(b.start).getTime(), endMs: new Date(b.end).getTime() }))
      .filter((b) => Number.isFinite(b.startMs) && Number.isFinite(b.endMs) && b.endMs > b.startMs);
  } catch (err) {
    console.error('[calendar/google] freeBusy error:', err);
    return [];
  }
}

export async function createGoogleMeetEvent(
  conn: GoogleConnection,
  params: {
    title: string;
    description: string;
    startIso: string;
    endIso: string;
    timeZone: string;
    attendees: CalendarAttendee[];
    recurrence?: RecurrenceRule;
  },
  onRefreshed?: (updated: GoogleConnection) => Promise<void> | void,
): Promise<{ googleEventId: string; meetUrl: string | null }> {
  const valid = await ensureValidGoogleConnection(conn, onRefreshed);
  const calId = encodeURIComponent(valid.calendarId || 'primary');
  const rrule = buildRRule(params.recurrence);

  const payload: Record<string, unknown> = {
    summary: params.title,
    description: params.description,
    start: { dateTime: params.startIso, timeZone: params.timeZone },
    end: { dateTime: params.endIso, timeZone: params.timeZone },
    attendees: params.attendees.map((a) => ({ email: a.email, displayName: a.name || undefined })),
    conferenceData: {
      createRequest: {
        requestId: `apy-${crypto.randomBytes(10).toString('hex')}`,
        conferenceSolutionKey: { type: 'hangoutsMeet' },
      },
    },
    ...(rrule ? { recurrence: [`RRULE:${rrule}`] } : {}),
  };

  const url = `${GOOGLE_CAL_API}/calendars/${calId}/events?conferenceDataVersion=1&sendUpdates=none`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${valid.accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });
  const data = (await res.json().catch(() => ({}))) as {
    id?: string;
    hangoutLink?: string;
    conferenceData?: { entryPoints?: { entryPointType?: string; uri?: string }[] };
    error?: { message?: string };
  };
  if (!res.ok || !data.id) {
    throw new Error(data.error?.message || `Google Calendar event creation failed (${res.status}).`);
  }
  const meetUrl =
    data.hangoutLink ||
    data.conferenceData?.entryPoints?.find((e) => e.entryPointType === 'video')?.uri ||
    null;
  return { googleEventId: data.id, meetUrl };
}

export async function updateGoogleMeetEvent(
  conn: GoogleConnection,
  googleEventId: string,
  params: {
    title?: string;
    description?: string;
    startIso: string;
    endIso: string;
    timeZone: string;
    recurrence?: RecurrenceRule;
  },
  onRefreshed?: (updated: GoogleConnection) => Promise<void> | void,
): Promise<void> {
  const valid = await ensureValidGoogleConnection(conn, onRefreshed);
  const calId = encodeURIComponent(valid.calendarId || 'primary');
  const rrule = buildRRule(params.recurrence);

  const payload: Record<string, unknown> = {
    ...(params.title ? { summary: params.title } : {}),
    ...(params.description !== undefined ? { description: params.description } : {}),
    start: { dateTime: params.startIso, timeZone: params.timeZone },
    end: { dateTime: params.endIso, timeZone: params.timeZone },
    recurrence: rrule ? [`RRULE:${rrule}`] : [],
  };

  const url = `${GOOGLE_CAL_API}/calendars/${calId}/events/${encodeURIComponent(googleEventId)}?sendUpdates=none`;
  const res = await fetch(url, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${valid.accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    console.error('[calendar/google] event update failed:', res.status, await res.text().catch(() => ''));
  }
}

export async function deleteGoogleMeetEvent(
  conn: GoogleConnection,
  googleEventId: string,
  onRefreshed?: (updated: GoogleConnection) => Promise<void> | void,
): Promise<void> {
  try {
    const valid = await ensureValidGoogleConnection(conn, onRefreshed);
    const calId = encodeURIComponent(valid.calendarId || 'primary');
    const url = `${GOOGLE_CAL_API}/calendars/${calId}/events/${encodeURIComponent(googleEventId)}?sendUpdates=none`;
    const res = await fetch(url, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${valid.accessToken}` },
    });
    if (!res.ok && res.status !== 404 && res.status !== 410) {
      console.error('[calendar/google] event delete failed:', res.status, await res.text().catch(() => ''));
    }
  } catch (err) {
    console.error('[calendar/google] delete error:', err);
  }
}
