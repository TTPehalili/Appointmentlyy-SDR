import type { NextRequest } from 'next/server';
import { ensureDemoSeed } from '@/demo/server/seed';
import { demoJson, demoSession, notInDemo, signInAs } from '@/demo/server/http';

/** POST /api/demo/role { role: "Rep" | "Manager" } (demo only): switch between the demo Rep and Manager views. */
export async function POST(req: NextRequest) {
  const off = notInDemo();
  if (off) return off;
  const session = await demoSession(req);
  if (!session) return demoJson({ ok: false, error: 'Please enter the demo password again.' }, 401);
  const body = (await req.json().catch(() => ({}))) as { role?: unknown };
  if (body.role !== 'Rep' && body.role !== 'Manager') return demoJson({ ok: false, error: 'Choose Rep or Manager.' }, 400);
  const info = await ensureDemoSeed();
  const email = body.role === 'Rep' ? info.repEmail : info.managerEmail;
  const res = demoJson({ ok: true, role: body.role });
  if (!(await signInAs(res, email, 'demo-role-switch'))) return demoJson({ ok: false, error: 'That view is not available right now.' }, 503);
  return res;
}
