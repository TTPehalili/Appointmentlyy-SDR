import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { requireOwner } from '@/lib/server/agreements/core';
import { buildGoogleAuthUrl, getGoogleOAuthConfig } from '@/lib/server/calendar/google';
import { mutateCalendarState } from '@/lib/server/calendar/store';

const STATE_COOKIE = 'apy_gcal_oauth_state';

/** POST: start Google Calendar OAuth flow. DELETE: disconnect personal Google Calendar. */
export async function POST(req: NextRequest) {
  const owner = await requireOwner(req);
  if (owner instanceof NextResponse) return owner;

  const cfg = getGoogleOAuthConfig(req.nextUrl.origin);
  if (!cfg.configured) {
    return NextResponse.json(
      { success: false, error: 'Google OAuth environment variables (GOOGLE_OAUTH_CLIENT_ID / GOOGLE_OAUTH_CLIENT_SECRET) are not configured on the server.' },
      { status: 400 },
    );
  }

  const state = crypto.randomBytes(24).toString('hex');
  const url = buildGoogleAuthUrl(state, req.nextUrl.origin);
  const res = NextResponse.json({ success: true, url });
  res.cookies.set(STATE_COOKIE, state, {
    httpOnly: true,
    sameSite: 'lax',
    secure: req.nextUrl.protocol === 'https:',
    maxAge: 600,
    path: '/',
  });
  return res;
}

export async function DELETE(req: NextRequest) {
  const owner = await requireOwner(req);
  if (owner instanceof NextResponse) return owner;

  await mutateCalendarState((s) => ({ state: { ...s, google: null }, result: null }));
  return NextResponse.json({ success: true });
}
