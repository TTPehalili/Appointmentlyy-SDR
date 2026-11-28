import type { NextRequest } from 'next/server';
import { clientIp, demoLimiters, secretsMatch } from '@/demo/server/gate';
import { demoDiagnostics } from '@/lib/server/demoGuard';
import { readSeedInfo } from '@/demo/server/seed';
import { checkDemoContent } from '@/demo/content';
import { demoJson, notInDemo } from '@/demo/server/http';

/**
 * GET /api/demo/diagnostics (demo only; header X-Demo-Admin: DEMO_ADMIN_PASSWORD): which chokepoints answered from
 * demo content, every outbound attempt the guard refused (a healthy demo has none), the key NAMES that were present
 * at start-up, the seed and any content problems. Used by the zero-outbound tests and by the owner after a deploy.
 */
export async function GET(req: NextRequest) {
  const off = notInDemo();
  if (off) return off;
  const ip = clientIp(req.headers);
  const { admin } = demoLimiters();
  const allowed = admin.allowed(ip);
  if (!allowed.ok) return demoJson({ ok: false, error: 'Too many attempts.' }, 429);
  if (!secretsMatch(req.headers.get('x-demo-admin') ?? '', process.env.DEMO_ADMIN_PASSWORD)) {
    admin.fail(ip);
    return demoJson({ ok: false, error: 'Admin password required.' }, 401);
  }
  return demoJson({ ok: true, ...demoDiagnostics(), seed: readSeedInfo(), contentProblems: checkDemoContent() });
}
