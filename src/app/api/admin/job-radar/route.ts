import { NextRequest, NextResponse } from 'next/server';
import { liveKey } from '@/lib/demoDeployment';
import { demoRouteBlocked } from '@/demo/server/http';
import { getServerSession } from '@/lib/server/session';
import {
  fetchGetLeadsUsage,
  searchJobSignals,
  type JobSignalsSearchParams,
} from '@/lib/server/leadData/getleadsJobs';

async function requirePlatformAdmin(req: NextRequest): Promise<NextResponse | null> {
  const session = await getServerSession(req);
  if (!session) {
    return NextResponse.json({ ok: false, error: 'Please sign in again.' }, { status: 401 });
  }
  if (!session.isPlatformAdmin) {
    return NextResponse.json({ ok: false, error: 'Platform staff only.' }, { status: 403 });
  }
  return null;
}

/**
 * GET /api/admin/job-radar
 * Free status check: returns current GetLeads credit balance and whether job signals are ready.
 */
export async function GET(req: NextRequest) {
  const demoOff = demoRouteBlocked('admin.job-radar', 404);
  if (demoOff) return demoOff;
  const authErr = await requirePlatformAdmin(req);
  if (authErr) return authErr;

  const apiKey = (liveKey(process.env.GETLEADS_API_KEY) || '').trim();
  if (!apiKey) {
    return NextResponse.json(
      { ok: false, configured: false, error: 'GETLEADS_API_KEY is not configured on this server.' },
      { status: 200, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  const usage = await fetchGetLeadsUsage(apiKey);
  return NextResponse.json(
    { ok: true, configured: true, usage },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}

/**
 * POST /api/admin/job-radar
 * Step 01 & 02: Search live job postings (Role signal, Description signal, or Company list enrich)
 * grouped by company, with highlighted excerpts and full job descriptions.
 */
export async function POST(req: NextRequest) {
  const demoOff = demoRouteBlocked('admin.job-radar', 404);
  if (demoOff) return demoOff;
  const authErr = await requirePlatformAdmin(req);
  if (authErr) return authErr;

  const apiKey = (liveKey(process.env.GETLEADS_API_KEY) || '').trim();
  if (!apiKey) {
    return NextResponse.json(
      { ok: false, error: 'GETLEADS_API_KEY is not configured on this server.' },
      { status: 503 },
    );
  }

  const body = (await req.json().catch(() => ({}))) as Partial<JobSignalsSearchParams>;
  const mode = body.mode === 'description' || body.mode === 'enrich' ? body.mode : 'role';

  const result = await searchJobSignals(apiKey, {
    mode,
    roleQuery: typeof body.roleQuery === 'string' ? body.roleQuery : undefined,
    descriptionQuery: typeof body.descriptionQuery === 'string' ? body.descriptionQuery : undefined,
    companies: Array.isArray(body.companies) ? body.companies.filter((c): c is string => typeof c === 'string') : undefined,
    countries: Array.isArray(body.countries) ? body.countries.filter((c): c is string => typeof c === 'string') : undefined,
    linkedinOnly: body.linkedinOnly !== false,
    workplaceType:
      body.workplaceType === 'remote' || body.workplaceType === 'hybrid' || body.workplaceType === 'onsite'
        ? body.workplaceType
        : 'any',
    postedWithinDays: typeof body.postedWithinDays === 'number' ? body.postedWithinDays : 30,
    limit: typeof body.limit === 'number' ? body.limit : undefined,
    offset: typeof body.offset === 'number' ? body.offset : 0,
  });

  if (!result.ok) {
    return NextResponse.json(
      { ok: false, error: result.error, reason: result.kind },
      { status: result.status || 500 },
    );
  }

  return NextResponse.json(
    {
      ...result,
      timestamp: new Date().toISOString(),
    },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
