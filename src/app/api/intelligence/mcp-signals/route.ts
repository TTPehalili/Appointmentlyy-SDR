import { NextRequest, NextResponse } from 'next/server';
import { requireApiSession } from '@/lib/server/apiSession';
import { limitPerUser } from '@/lib/server/userRateLimit';
import { liveKey } from '@/lib/demoDeployment';
import { demoRouteBlocked } from '@/demo/server/http';
import { fetchGetLeadsUsage, searchJobSignals, type JobSignalsSearchParams } from '@/lib/server/leadData/getleadsJobs';
import {
  countIcpFundedCompanies,
  countLocalBusinesses,
  createFundingSignalMonitor,
  createKeywordEngagementSignal,
  createProfileEngagementSignal,
  getSocialEngagementUsage,
  listActiveSignals,
  listFundingSignals,
  listLocalPlaceCategories,
  listSocialSignalLeads,
  lookupDecisionMakersMcp,
  scrapeLinkedinPostEngagers,
  searchIcpFundedCompanies,
  searchLocalBusinesses,
  type IcpFundedCompaniesParams,
  type LocalBusinessSearchParams,
} from '@/lib/server/leadData/getleadsMcp';

function getApiKey(): string {
  return (liveKey(process.env.GETLEADS_API_KEY) || '').trim();
}

/**
 * GET /api/intelligence/mcp-signals
 * Free status & quota check for Lead Finder MCP Signal modes.
 */
export async function GET(req: NextRequest) {
  const demoOff = demoRouteBlocked('intelligence.mcp-signals', 404);
  if (demoOff) return demoOff;

  const session = await requireApiSession(req);
  if (session instanceof NextResponse) return session;

  const apiKey = getApiKey();
  if (!apiKey) {
    return NextResponse.json(
      { ok: false, configured: false, error: 'GETLEADS_API_KEY is not configured on this server.' },
      { status: 200, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  const [usage, engagementRes] = await Promise.all([
    fetchGetLeadsUsage(apiKey).catch(() => null),
    getSocialEngagementUsage(apiKey).catch(() => null),
  ]);

  return NextResponse.json(
    {
      ok: true,
      configured: true,
      usage,
      engagementUsage: engagementRes && engagementRes.ok ? engagementRes.data : null,
    },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}

/**
 * POST /api/intelligence/mcp-signals
 * Unified Lead Finder dispatcher for GetLeads MCP tools:
 *  - Local Businesses (US Google Maps)
 *  - Job Signals
 *  - Funding Signals
 *  - Social Engagement Scraping
 *  - Shared Decision-Maker Lookup
 */
export async function POST(req: NextRequest) {
  const demoOff = demoRouteBlocked('intelligence.mcp-signals', 404);
  if (demoOff) return demoOff;

  const session = await requireApiSession(req);
  if (session instanceof NextResponse) return session;

  const limited = limitPerUser('lead-finder-mcp', session, { maxRequests: 120 });
  if (limited) return limited;

  const apiKey = getApiKey();
  if (!apiKey) {
    return NextResponse.json(
      { ok: false, error: 'GETLEADS_API_KEY is not configured on this server.' },
      { status: 503 },
    );
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const body = (await req.json().catch(() => ({}))) as Record<string, any>;
  const action = typeof body.action === 'string' ? body.action : '';

  switch (action) {
    /* -------------------- 1. LOCAL BUSINESSES -------------------- */
    case 'local_count': {
      const res = await countLocalBusinesses(apiKey, (body.params || {}) as LocalBusinessSearchParams);
      if (!res.ok) return NextResponse.json({ ok: false, error: res.error, code: res.code }, { status: res.status });
      return NextResponse.json({ ok: true, data: res.data }, { headers: { 'Cache-Control': 'no-store' } });
    }
    case 'local_search': {
      const res = await searchLocalBusinesses(apiKey, (body.params || {}) as LocalBusinessSearchParams);
      if (!res.ok) return NextResponse.json({ ok: false, error: res.error, code: res.code }, { status: res.status });
      return NextResponse.json({ ok: true, ...res.data }, { headers: { 'Cache-Control': 'no-store' } });
    }
    case 'local_categories': {
      const res = await listLocalPlaceCategories(apiKey, typeof body.query === 'string' ? body.query : undefined);
      if (!res.ok) return NextResponse.json({ ok: false, error: res.error, code: res.code }, { status: res.status });
      return NextResponse.json({ ok: true, data: res.data }, { headers: { 'Cache-Control': 'no-store' } });
    }

    /* -------------------- 2. JOB SIGNALS -------------------- */
    case 'jobs_search': {
      const p = (body.params || {}) as Partial<JobSignalsSearchParams>;
      const mode = p.mode === 'description' || p.mode === 'enrich' ? p.mode : 'role';
      const res = await searchJobSignals(apiKey, {
        mode,
        roleQuery: typeof p.roleQuery === 'string' ? p.roleQuery : undefined,
        descriptionQuery: typeof p.descriptionQuery === 'string' ? p.descriptionQuery : undefined,
        companies: Array.isArray(p.companies) ? p.companies.filter((c): c is string => typeof c === 'string') : undefined,
        countries: Array.isArray(p.countries) ? p.countries.filter((c): c is string => typeof c === 'string') : undefined,
        linkedinOnly: p.linkedinOnly !== false,
        workplaceType:
          p.workplaceType === 'remote' || p.workplaceType === 'hybrid' || p.workplaceType === 'onsite'
            ? p.workplaceType
            : 'any',
        postedWithinDays: typeof p.postedWithinDays === 'number' ? p.postedWithinDays : 30,
        limit: typeof p.limit === 'number' ? p.limit : 50,
        offset: typeof p.offset === 'number' ? p.offset : 0,
      });
      if (!res.ok) {
        return NextResponse.json({ ok: false, error: res.error, reason: res.kind }, { status: res.status || 500 });
      }
      return NextResponse.json({ ...res }, { headers: { 'Cache-Control': 'no-store' } });
    }

    /* -------------------- 3. FUNDING SIGNALS -------------------- */
    case 'funding_icp_count': {
      const res = await countIcpFundedCompanies(apiKey, (body.params || {}) as IcpFundedCompaniesParams);
      if (!res.ok) return NextResponse.json({ ok: false, error: res.error, code: res.code }, { status: res.status });
      return NextResponse.json({ ok: true, data: res.data }, { headers: { 'Cache-Control': 'no-store' } });
    }
    case 'funding_icp_search': {
      const res = await searchIcpFundedCompanies(apiKey, (body.params || {}) as IcpFundedCompaniesParams);
      if (!res.ok) return NextResponse.json({ ok: false, error: res.error, code: res.code }, { status: res.status });
      return NextResponse.json({ ok: true, ...res.data }, { headers: { 'Cache-Control': 'no-store' } });
    }
    case 'funding_list': {
      const res = await listFundingSignals(apiKey, {
        region: typeof body.region === 'string' ? body.region : 'US',
        since: typeof body.since === 'string' ? body.since : undefined,
        limit: typeof body.limit === 'number' ? body.limit : 25,
        cursor: typeof body.cursor === 'string' ? body.cursor : undefined,
      });
      if (!res.ok) return NextResponse.json({ ok: false, error: res.error, code: res.code }, { status: res.status });
      return NextResponse.json({ ok: true, ...res.data }, { headers: { 'Cache-Control': 'no-store' } });
    }
    case 'funding_create_monitor': {
      const res = await createFundingSignalMonitor(apiKey, {
        countries: Array.isArray(body.countries) ? body.countries : undefined,
        regions: Array.isArray(body.regions) ? body.regions : undefined,
        industries: Array.isArray(body.industries) ? body.industries : undefined,
        roundTypes: Array.isArray(body.roundTypes) ? body.roundTypes : undefined,
        minAmountUsd: typeof body.minAmountUsd === 'number' ? body.minAmountUsd : undefined,
        maxAmountUsd: typeof body.maxAmountUsd === 'number' ? body.maxAmountUsd : undefined,
        labels: Array.isArray(body.labels) ? body.labels : ['appointmentlyy'],
      });
      if (!res.ok) return NextResponse.json({ ok: false, error: res.error, code: res.code }, { status: res.status });
      return NextResponse.json({ ok: true, signal: res.data }, { headers: { 'Cache-Control': 'no-store' } });
    }

    /* -------------------- 4. SOCIAL ENGAGEMENT SCRAPING -------------------- */
    case 'social_scrape_post': {
      if (typeof body.postUrl !== 'string' || !body.postUrl.trim()) {
        return NextResponse.json({ ok: false, error: 'Enter a valid LinkedIn post URL.' }, { status: 400 });
      }
      const res = await scrapeLinkedinPostEngagers(apiKey, body.postUrl);
      if (!res.ok) return NextResponse.json({ ok: false, error: res.error, code: res.code }, { status: res.status });
      return NextResponse.json({ ok: true, ...res.data }, { headers: { 'Cache-Control': 'no-store' } });
    }
    case 'social_create_profile_signal': {
      if (typeof body.linkedinProfileUrl !== 'string' || !body.linkedinProfileUrl.trim()) {
        return NextResponse.json({ ok: false, error: 'Enter a LinkedIn profile URL.' }, { status: 400 });
      }
      const res = await createProfileEngagementSignal(apiKey, {
        linkedinProfileUrl: body.linkedinProfileUrl,
        backfill: Boolean(body.backfill),
        label: typeof body.label === 'string' ? body.label : undefined,
      });
      if (!res.ok) return NextResponse.json({ ok: false, error: res.error, code: res.code }, { status: res.status });
      return NextResponse.json({ ok: true, signal: res.data }, { headers: { 'Cache-Control': 'no-store' } });
    }
    case 'social_create_keyword_signal': {
      if (typeof body.keyword !== 'string' || !body.keyword.trim()) {
        return NextResponse.json({ ok: false, error: 'Enter a keyword to monitor on LinkedIn.' }, { status: 400 });
      }
      const res = await createKeywordEngagementSignal(apiKey, {
        keyword: body.keyword,
        relevanceCheck: typeof body.relevanceCheck === 'string' ? body.relevanceCheck : undefined,
        autoScrape: body.autoScrape !== false,
        label: typeof body.label === 'string' ? body.label : undefined,
      });
      if (!res.ok) return NextResponse.json({ ok: false, error: res.error, code: res.code }, { status: res.status });
      return NextResponse.json({ ok: true, signal: res.data }, { headers: { 'Cache-Control': 'no-store' } });
    }
    case 'social_list_leads': {
      const t = body.type;
      const validType =
        t === 'profile_engagement' || t === 'keyword_engagement' || t === 'funding' || t === 'job_post'
          ? t
          : undefined;
      const res = await listSocialSignalLeads(apiKey, {
        type: validType,
        limit: typeof body.limit === 'number' ? body.limit : 50,
      });
      if (!res.ok) return NextResponse.json({ ok: false, error: res.error, code: res.code }, { status: res.status });
      return NextResponse.json({ ok: true, ...res.data }, { headers: { 'Cache-Control': 'no-store' } });
    }
    case 'social_list_signals': {
      const res = await listActiveSignals(apiKey, typeof body.type === 'string' ? body.type : undefined);
      if (!res.ok) return NextResponse.json({ ok: false, error: res.error, code: res.code }, { status: res.status });
      return NextResponse.json({ ok: true, data: res.data }, { headers: { 'Cache-Control': 'no-store' } });
    }

    /* -------------------- 5. SHARED DECISION MAKERS -------------------- */
    case 'decision_makers': {
      const res = await lookupDecisionMakersMcp(apiKey, {
        domain: typeof body.domain === 'string' ? body.domain : undefined,
        companyName: typeof body.companyName === 'string' ? body.companyName : undefined,
        linkedinCompanyUrl: typeof body.linkedinCompanyUrl === 'string' ? body.linkedinCompanyUrl : undefined,
        limit: typeof body.limit === 'number' ? body.limit : 5,
      });
      if (!res.ok) return NextResponse.json({ ok: false, error: res.error, code: res.code }, { status: res.status });
      return NextResponse.json({ ok: true, ...res.data }, { headers: { 'Cache-Control': 'no-store' } });
    }

    default:
      return NextResponse.json({ ok: false, error: `Unknown MCP signal action: ${action}` }, { status: 400 });
  }
}
