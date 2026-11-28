import type { NextRequest } from 'next/server';
import { clientIp, demoLimiters, secretsMatch } from '@/demo/server/gate';
import { ensureDemoSeed } from '@/demo/server/seed';
import { demoJson, notInDemo, signInAs } from '@/demo/server/http';

/**
 * POST /api/demo/access { password, next? } (demo deployment only): the shared demo password signs the visitor in
 * to the seeded demo workspace as the demo Manager, with the app's own session cookie. Constant-time compare;
 * failed attempts are limited per IP (refused outright) and globally (wrong guesses refused; the right password
 * still opens the demo while the global limit is tripped).
 */
export async function POST(req: NextRequest) {
  const off = notInDemo();
  if (off) return off;
  const expected = process.env.DEMO_PASSWORD;
  if (!expected) return demoJson({ ok: false, error: 'The demo password is not set up on this server yet.' }, 503);

  const ip = clientIp(req.headers);
  const { gate } = demoLimiters();
  const allowed = gate.allowed(ip);
  // Too many wrong passwords from THIS address: refused before the password is even looked at.
  if (!allowed.ok && allowed.scope === 'ip') {
    return demoJson({ ok: false, error: 'Too many wrong passwords. Wait a few minutes and try again.' }, 429, { 'Retry-After': String(allowed.retryAfterSec) });
  }
  const body = (await req.json().catch(() => ({}))) as { password?: unknown; next?: unknown };
  // Always compared (in constant time), even while the global limit is tripped: a guessing flood elsewhere must
  // not lock out the reps who have the right password. Wrong guesses still count against both limits.
  if (!secretsMatch(body.password, expected)) {
    gate.fail(ip);
    if (!allowed.ok) {
      return demoJson({ ok: false, error: 'The demo is busy. Wait a few minutes and try again.' }, 429, { 'Retry-After': String(allowed.retryAfterSec) });
    }
    return demoJson({ ok: false, error: 'That password is not right.' }, 401);
  }
  const info = await ensureDemoSeed();
  const next = typeof body.next === 'string' && /^\/(?!\/)[\w\-/?=&%.]*$/.test(body.next) && !body.next.startsWith('/demo-access') ? body.next : '/dialer';
  const res = demoJson({ ok: true, next });
  if (!(await signInAs(res, info.managerEmail, 'demo-password'))) return demoJson({ ok: false, error: 'The demo workspace is not ready. Try again in a moment.' }, 503);
  return res;
}
