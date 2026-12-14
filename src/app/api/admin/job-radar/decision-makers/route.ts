import { NextRequest, NextResponse } from 'next/server';
import { liveKey } from '@/lib/demoDeployment';
import { demoRouteBlocked } from '@/demo/server/http';
import { getServerSession } from '@/lib/server/session';
import {
  fetchGetLeadsUsage,
  pullDecisionMakersForCompanies,
  type PullDecisionMakersParams,
} from '@/lib/server/leadData/getleadsJobs';

/**
 * POST /api/admin/job-radar/decision-makers
 * Step 03: Pull decision-makers for qualified hiring companies (1 credit per contact returned).
 * Returns contacts for review before pushing to Leads/Dialer or exporting to CSV.
 */
export async function POST(req: NextRequest) {
  const demoOff = demoRouteBlocked('admin.job-radar', 404);
  if (demoOff) return demoOff;

  const session = await getServerSession(req);
  if (!session) {
    return NextResponse.json({ ok: false, error: 'Please sign in again.' }, { status: 401 });
  }
  if (!session.isPlatformAdmin) {
    return NextResponse.json({ ok: false, error: 'Platform staff only.' }, { status: 403 });
  }

  const apiKey = (liveKey(process.env.GETLEADS_API_KEY) || '').trim();
  if (!apiKey) {
    return NextResponse.json(
      { ok: false, error: 'GETLEADS_API_KEY is not configured on this server.' },
      { status: 503 },
    );
  }

  const body = (await req.json().catch(() => ({}))) as Partial<PullDecisionMakersParams>;
  const companies = Array.isArray(body.companies) ? body.companies : [];
  if (!companies.length) {
    return NextResponse.json(
      { ok: false, error: 'Select at least one company before pulling decision-makers.' },
      { status: 400 },
    );
  }

  const result = await pullDecisionMakersForCompanies(apiKey, {
    companies,
    targetTitles: typeof body.targetTitles === 'string' ? body.targetTitles : undefined,
    limitPerCompany: typeof body.limitPerCompany === 'number' ? body.limitPerCompany : 2,
    maxTotalContacts:
      typeof body.maxTotalContacts === 'number' && body.maxTotalContacts > 0
        ? body.maxTotalContacts
        : undefined,
    requirePhone: body.requirePhone === true,
  });

  if (!result.ok) {
    return NextResponse.json(
      { ok: false, error: result.error, reason: result.kind },
      { status: result.status || 500 },
    );
  }

  const usage = await fetchGetLeadsUsage(apiKey);
  return NextResponse.json(
    {
      ...result,
      usage,
      timestamp: new Date().toISOString(),
    },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
