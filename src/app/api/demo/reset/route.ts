import type { NextRequest } from 'next/server';
import { clientIp, demoLimiters, secretsMatch } from '@/demo/server/gate';
import { readSeedInfo, resetDemoData } from '@/demo/server/seed';
import { demoJson, demoSession, notInDemo, signInAs } from '@/demo/server/http';

/**
 * POST /api/demo/reset { adminPassword } (demo only, owner): wipe the demo data and seed it again. Needs a demo
 * session AND DEMO_ADMIN_PASSWORD (constant-time, limited). Everyone else's session ends (the people are re-created);
 * the caller is signed straight back in with the same view.
 */
export async function POST(req: NextRequest) {
  const off = notInDemo();
  if (off) return off;
  const session = await demoSession(req);
  if (!session) return demoJson({ ok: false, error: 'Please enter the demo password again.' }, 401);
  const expected = process.env.DEMO_ADMIN_PASSWORD;
  if (!expected) return demoJson({ ok: false, error: 'Reset is not set up on this server (DEMO_ADMIN_PASSWORD).' }, 503);
  const ip = clientIp(req.headers);
  const { admin } = demoLimiters();
  const allowed = admin.allowed(ip);
  if (!allowed.ok) return demoJson({ ok: false, error: 'Too many wrong admin passwords. Wait a few minutes.' }, 429, { 'Retry-After': String(allowed.retryAfterSec) });
  const body = (await req.json().catch(() => ({}))) as { adminPassword?: unknown };
  if (!secretsMatch(body.adminPassword, expected)) {
    admin.fail(ip);
    return demoJson({ ok: false, error: 'That admin password is not right.' }, 401);
  }
  const before = readSeedInfo();
  const wasRep = before ? session.email === before.repEmail : false;
  const info = await resetDemoData();
  console.info(`[demo] demo data reset by ${session.email} (new seed ${info.seedId}).`);
  const res = demoJson({ ok: true, seedId: info.seedId });
  await signInAs(res, wasRep ? info.repEmail : info.managerEmail, 'demo-reset');
  return res;
}
