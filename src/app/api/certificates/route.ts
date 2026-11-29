import { NextRequest, NextResponse } from 'next/server';
import { apiError, requireApiSession } from '@/lib/server/apiSession';
import { getCertificateStore, toListRow } from '@/lib/server/certificateStore';

/**
 * GET /api/certificates   (Supervisor+)
 * The certificates issued in the signed-in workspace, newest first. The workspace comes from the
 * session only, so one client can never list another client's certificates. Read-only: there is no
 * route that changes a certificate.
 */
export async function GET(req: NextRequest) {
  const auth = await requireApiSession(req, 'Supervisor', 'Only supervisors and above can see certificates.');
  if (auth instanceof NextResponse) return auth;
  try {
    const rows = await getCertificateStore().listByTenant(auth.tenantCode);
    return NextResponse.json({ success: true, certificates: rows.map(toListRow) }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (err) {
    console.error('[certificates] list failed:', (err as Error).message);
    return apiError(503, 'Certificates cannot be loaded right now. Please try again later.');
  }
}
