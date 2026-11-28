/**
 * Shared bits for the /api/demo/* route handlers (server-only). Every demo route is a 404 outside the demo
 * deployment, so production behaviour is unchanged.
 */
import { NextResponse, type NextRequest } from 'next/server';
import { DEMO_TENANT_CODE, isDemoMode } from '@/lib/demoDeployment';
import { getServerSession, setSessionCookie, type ServerSession } from '@/lib/server/session';
import { recordLogin, resolveIdentity } from '@/lib/server/tenancy';

export const NO_STORE = { 'Cache-Control': 'no-store' };

export function notInDemo(): NextResponse | null {
  return isDemoMode() ? null : NextResponse.json({ error: 'Not found.' }, { status: 404, headers: NO_STORE });
}

export function demoJson(body: unknown, status = 200, headers: Record<string, string> = {}): NextResponse {
  return NextResponse.json(body, { status, headers: { ...NO_STORE, ...headers } });
}

/** The signed-in demo visitor (a member of the demo workspace), or null. */
export async function demoSession(req: NextRequest): Promise<ServerSession | null> {
  const s = await getServerSession(req);
  return s && s.tenantCode === DEMO_TENANT_CODE ? s : null;
}

/** Sign the response in as one of the seeded demo people (the app's normal session cookie). */
export async function signInAs(res: NextResponse, email: string, via: string): Promise<boolean> {
  const identity = await resolveIdentity(email, DEMO_TENANT_CODE);
  if (!identity) return false;
  await recordLogin(identity, via).catch(() => undefined);
  await setSessionCookie(res, identity);
  return true;
}

/**
 * Defence in depth for routes the demo never uses (or replaces in the browser): in demo mode they answer here, before
 * any work, and record their chokepoint. The proxy already 404s the hidden ones; this holds even if it did not.
 */
export function demoRouteBlocked(name: string, status = 404, error = 'Not available in the demo.'): NextResponse | null {
  if (!isDemoMode()) return null;
  const g = globalThis as typeof globalThis & { __appyDemoState?: { chokepoints: Record<string, number> } };
  if (g.__appyDemoState) g.__appyDemoState.chokepoints[name] = (g.__appyDemoState.chokepoints[name] ?? 0) + 1;
  return NextResponse.json({ error, code: 'demo', demo: true }, { status, headers: NO_STORE });
}
