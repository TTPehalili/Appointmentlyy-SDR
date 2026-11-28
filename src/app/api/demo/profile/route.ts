import type { NextRequest } from 'next/server';
import { demoLeadFinder, demoWorkspace } from '@/demo/content';
import { demoIdentities, ensureDemoSeed } from '@/demo/server/seed';
import { demoJson, demoSession, notInDemo } from '@/demo/server/http';

/** GET /api/demo/profile (demo only): the sample company, team, KPIs and which view (Rep / Manager) is on. */
export async function GET(req: NextRequest) {
  const off = notInDemo();
  if (off) return off;
  const session = await demoSession(req);
  if (!session) return demoJson({ ok: false, error: 'Please enter the demo password again.' }, 401);
  const info = await ensureDemoSeed();
  const ws = demoWorkspace();
  const { manager, rep } = demoIdentities(ws);
  return demoJson({
    ok: true,
    seedId: info.seedId,
    company: ws.company,
    team: ws.team.map(({ name, role, initials }) => ({ name, role, initials })),
    kpis: ws.kpis,
    view: session.email === info.repEmail ? 'Rep' : 'Manager',
    people: { manager: manager.name, rep: rep.name },
    campaigns: demoLeadFinder().searches.map((x) => x.prompt.split(' ').slice(0, 5).join(' ')),
  });
}
