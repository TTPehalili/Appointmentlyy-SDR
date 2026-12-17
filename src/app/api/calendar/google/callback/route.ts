import { NextRequest, NextResponse } from 'next/server';
import { exchangeGoogleCode } from '@/lib/server/calendar/google';
import { mutateCalendarState } from '@/lib/server/calendar/store';

const STATE_COOKIE = 'apy_gcal_oauth_state';

/** Google OAuth 2.0 callback: verifies CSRF state, exchanges code for tokens, stores connection. */
export async function GET(req: NextRequest) {
  const origin = req.nextUrl.origin;
  const redirectBase = `${origin}/platform/calendar`;

  const errParam = req.nextUrl.searchParams.get('error');
  if (errParam) {
    return NextResponse.redirect(`${redirectBase}?google=error&reason=${encodeURIComponent(errParam)}`);
  }

  const code = req.nextUrl.searchParams.get('code') || '';
  const state = req.nextUrl.searchParams.get('state') || '';
  const cookieState = req.cookies.get(STATE_COOKIE)?.value || '';

  if (!code || !state || !cookieState || state !== cookieState) {
    return NextResponse.redirect(`${redirectBase}?google=error&reason=${encodeURIComponent('Invalid or expired OAuth state. Please try connecting again.')}`);
  }

  try {
    const conn = await exchangeGoogleCode(code, origin);
    await mutateCalendarState((s) => ({ state: { ...s, google: conn }, result: null }));
    const res = NextResponse.redirect(`${redirectBase}?google=connected`);
    res.cookies.delete(STATE_COOKIE);
    return res;
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Google OAuth failed.';
    console.error('[calendar/google/callback]', msg);
    const res = NextResponse.redirect(`${redirectBase}?google=error&reason=${encodeURIComponent(msg.slice(0, 200))}`);
    res.cookies.delete(STATE_COOKIE);
    return res;
  }
}
