import { NextRequest, NextResponse } from 'next/server';
import { liveKey } from '@/lib/demoDeployment';
import { searchJobSignals } from '@/lib/server/leadData/getleadsJobs';
import { getSignalsAuth, resolveCompanyIndustriesCached, SessionReplacedError } from '@/lib/server/standaloneSignals';
import { isStandalonePlanActive, STANDALONE_PLANS } from '@/lib/standalonePlans';

export async function POST(req: NextRequest) {
  let auth;
  try {
    auth = await getSignalsAuth(req);
  } catch (err) {
    if (err instanceof SessionReplacedError) {
      return NextResponse.json({ ok: false, code: 'SESSION_REPLACED', error: err.message }, { status: 409 });
    }
    throw err;
  }
  if (!auth) return NextResponse.json({ ok: false, error: 'Please sign in first.' }, { status: 401 });

  const apiKey = (liveKey(process.env.GETLEADS_API_KEY) || '').trim();
  if (!apiKey) return NextResponse.json({ ok: false, error: 'GETLEADS_API_KEY is not configured.' }, { status: 503 });

  const active = isStandalonePlanActive(auth.profile.plan, auth.profile.plan_expires_at);
  const planCfg = STANDALONE_PLANS[active ? auth.profile.plan : 'free'];

  const body = (await req.json().catch(() => ({}))) as {
    mode?: 'role' | 'description';
    roleQuery?: string;
    descriptionQuery?: string;
    industries?: string[];
    countries?: string[];
    workplaceType?: 'any' | 'remote' | 'hybrid' | 'onsite';
    postedWithinDays?: number;
  };

  const result = await searchJobSignals(apiKey, {
    mode: body.mode === 'description' ? 'description' : 'role',
    roleQuery: typeof body.roleQuery === 'string' ? body.roleQuery : undefined,
    descriptionQuery: typeof body.descriptionQuery === 'string' ? body.descriptionQuery : undefined,
    countries: Array.isArray(body.countries) ? body.countries.filter((c): c is string => typeof c === 'string') : ['US'],
    linkedinOnly: true,
    workplaceType:
      body.workplaceType === 'remote' || body.workplaceType === 'hybrid' || body.workplaceType === 'onsite'
        ? body.workplaceType
        : 'any',
    postedWithinDays: typeof body.postedWithinDays === 'number' ? body.postedWithinDays : 14,
    limit: 60,
  });

  if (!result.ok) {
    return NextResponse.json({ ok: false, error: result.error }, { status: result.status || 500 });
  }

  const industryMap = await resolveCompanyIndustriesCached(result.companies.map((c) => c.companyDomain).filter(Boolean));
  let companies = result.companies.map((c) => ({
    ...c,
    linkedinIndustry: industryMap.get(c.companyDomain.toLowerCase()) || '',
  }));

  const wanted = Array.isArray(body.industries)
    ? body.industries
        .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
        .slice(0, planCfg.maxIndustriesPerWatcher)
        .map((s) => s.trim().toLowerCase())
    : [];

  const beforeIndustryCount = companies.length;
  if (wanted.length) {
    companies = companies.filter((c) => wanted.includes(c.linkedinIndustry.toLowerCase()));
  }

  return NextResponse.json({ ok: true, companies, totalMatching: result.totalMatchingPostings, beforeIndustryCount });
}
