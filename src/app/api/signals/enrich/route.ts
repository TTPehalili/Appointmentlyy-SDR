import { NextRequest, NextResponse } from 'next/server';
import { liveKey } from '@/lib/demoDeployment';
import { getServiceSupabase } from '@/lib/supabase';
import { pullDecisionMakersForCompanies } from '@/lib/server/leadData/getleadsJobs';
import { getSignalsAuth, SessionReplacedError } from '@/lib/server/standaloneSignals';
import { isStandalonePlanActive } from '@/lib/standalonePlans';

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

  const { profile } = auth;
  const activePaid = isStandalonePlanActive(profile.plan, profile.plan_expires_at);
  const hasFreeTrialCredits = profile.plan === 'free' && profile.enrichment_credits > 0;
  if (!activePaid && !hasFreeTrialCredits) {
    return NextResponse.json(
      {
        ok: false,
        error:
          profile.plan === 'free'
            ? 'You’ve used your 2 free trial credits! Activate Starter ($39 · 100 credits) or Unlimited Pro ($50 · 150/day) via Wise QR.'
            : 'Activate Starter ($39) or Unlimited Pro ($50) to enrich decision-makers.',
      },
      { status: 402 },
    );
  }

  const apiKey = (liveKey(process.env.GETLEADS_API_KEY) || '').trim();
  if (!apiKey) return NextResponse.json({ ok: false, error: 'GETLEADS_API_KEY is not configured.' }, { status: 503 });

  const body = (await req.json().catch(() => ({}))) as {
    limitPerCompany?: number;
    companies?: Array<{
      companyId: string;
      companyName: string;
      companyDomain: string;
      linkedinIndustry?: string;
      jobTitle?: string;
      jobUrl?: string;
      matchedTerms?: string[];
      jobExcerpt?: string;
    }>;
  };

  const companies = Array.isArray(body.companies) ? body.companies.slice(0, 25) : [];
  if (!companies.length) return NextResponse.json({ ok: false, error: 'Select at least one company.' }, { status: 400 });

  const admin = getServiceSupabase();
  let remainingAllowance = profile.enrichment_credits;

  if (profile.is_unlimited) {
    const startOfDay = new Date();
    startOfDay.setUTCHours(0, 0, 0, 0);
    const { count: todayCount } = await admin
      .from('js_enriched_leads')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', auth.user.id)
      .gte('created_at', startOfDay.toISOString());

    remainingAllowance = Math.max(0, profile.daily_enrichment_cap - (todayCount ?? 0));
    if (remainingAllowance <= 0) {
      return NextResponse.json(
        { ok: false, error: `Daily fair-use cap (${profile.daily_enrichment_cap}/day) reached. Resets at 00:00 UTC.` },
        { status: 429 },
      );
    }
  } else if (remainingAllowance <= 0) {
    return NextResponse.json(
      { ok: false, error: '0 enrichment credits left. Upgrade to Unlimited Pro ($50) for 150/day.' },
      { status: 402 },
    );
  }

  const limitPerCompany = Math.max(1, Math.min(3, Number(body.limitPerCompany) || 2));
  const pulled = await pullDecisionMakersForCompanies(apiKey, {
    companies: companies.map((c) => ({
      companyId: c.companyId || c.companyDomain || c.companyName,
      companyName: c.companyName,
      companyDomain: c.companyDomain,
      jobTitle: c.jobTitle,
      linkedinJobUrl: c.jobUrl,
      matchedTerms: c.matchedTerms,
    })),
    limitPerCompany,
    maxTotalContacts: Math.min(remainingAllowance, companies.length * limitPerCompany),
  });

  if (!pulled.ok) {
    return NextResponse.json({ ok: false, error: pulled.error }, { status: pulled.status || 500 });
  }

  const metaByCo = new Map(companies.map((c) => [c.companyName.toLowerCase(), c]));
  const rows = pulled.contacts.map((c) => {
    const meta = metaByCo.get((c.signalCompanyName || c.company || '').toLowerCase());
    const domain = (meta?.companyDomain || c.website || '').replace(/^https?:\/\//i, '').replace(/^www\./i, '').replace(/\/.*$/, '').toLowerCase();
    const dedupeKey = `${domain || c.signalCompanyName.toLowerCase()}|${(c.email || c.linkedinUrl || c.name).toLowerCase()}`;
    return {
      user_id: auth.user.id,
      company_name: c.signalCompanyName || c.company || '',
      company_domain: domain,
      linkedin_industry: meta?.linkedinIndustry || c.industry || '',
      job_title: c.signalJobTitle || meta?.jobTitle || '',
      job_url: c.signalJobUrl || meta?.jobUrl || '',
      matched_terms: c.signalMatchedTerms || meta?.matchedTerms || [],
      job_excerpt: meta?.jobExcerpt || '',
      contact_name: c.name || '',
      contact_title: c.title || '',
      email: c.email || '',
      phone: c.phone || '',
      linkedin_url: c.linkedinUrl || '',
      dedupe_key: dedupeKey,
    };
  });

  let newlySaved = 0;
  if (rows.length) {
    const { data: inserted } = await admin
      .from('js_enriched_leads')
      .upsert(rows, { onConflict: 'user_id,dedupe_key', ignoreDuplicates: true })
      .select('id');
    newlySaved = inserted?.length ?? rows.length;
  }

  let newBalance = profile.enrichment_credits;
  if (newlySaved > 0) {
    const { data: rpcBal } = await admin.rpc('js_deduct_enrichment_credits', {
      p_user_id: auth.user.id,
      p_amount: newlySaved,
      p_meta: { count: newlySaved },
    });
    if (typeof rpcBal === 'number') newBalance = rpcBal;
  }

  return NextResponse.json({
    ok: true,
    count: rows.length,
    creditsCharged: profile.is_unlimited ? 0 : newlySaved,
    remainingCredits: newBalance,
  });
}
