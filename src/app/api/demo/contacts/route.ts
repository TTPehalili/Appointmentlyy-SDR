import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from '@/lib/server/session';
import { isDemoSession } from '@/lib/demoMode';
import { DEMO_TENANT_CODE, isDemoMode } from '@/lib/demoDeployment';
import { ensureDemoSeed, readDemoContacts } from '@/demo/server/seed';

/**
 * GET /api/demo/contacts: the 1,000 sample contacts for the platform owner's demo workspace
 * (Super Admin in APPOINTMENTLYY). Served from here so the records never ship in the client
 * bundle; every other session gets 403.
 */
export async function GET(req: NextRequest) {
  const session = await getServerSession(req);
  // Demo deployment: the seeded, fictional contacts and lists (never the live-pulled sample file).
  if (isDemoMode()) {
    if (session?.tenantCode !== DEMO_TENANT_CODE) return NextResponse.json({ success: false, error: 'Please enter the demo password again.' }, { status: 401 });
    const info = await ensureDemoSeed();
    const data = readDemoContacts();
    return NextResponse.json(
      { success: true, seedId: data?.seedId ?? info.seedId, contacts: data?.contacts ?? [], folders: data?.folders ?? [], inbox: data?.inbox ?? [] },
      { headers: { 'Cache-Control': 'private, no-store' } },
    );
  }
  if (!isDemoSession(session)) {
    return NextResponse.json({ success: false, error: 'Not available in this workspace.' }, { status: 403 });
  }
  const { default: contacts } = await import('@/lib/liveBpo1000Data.json');
  return NextResponse.json(
    { success: true, contacts },
    { headers: { 'Cache-Control': 'private, no-store' } },
  );
}
