import { NextRequest, NextResponse } from 'next/server';
import { createAdminSupabase, getAuthedProfile } from '@/lib/supabase/server';
import { pullDecisionMakers } from '@/lib/getleads';
import { isPlanActive } from '@/lib/plans';

export async function POST(req: NextRequest) {
  const auth = await getAuthedProfile();
  if (!auth) return NextResponse.json({ ok: false, error: 'Please sign in first.' }, { status: 401 });

  const { profile } = auth;
  if (!isPlanActive(profile.plan, profile.plan_expires_at)) {
    return NextResponse.json(
      { ok: false, error: 'Activate Starter ($39) or Unlimited Pro ($50) to enrich decision-makers.' },
      { status: 402 },
    );
  }

  const body = (await req.json().catch(() => ({}))) as {
    watcherId?: string | null;
    limitPerCompany?: number;
    companies?: Array<{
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
  if (!companies.length) {
    return NextResponse.json({ ok: false, error: 'Select at least one company to enrich.' }, { status: 400 });
  }

  const admin = createAdminSupabase();
  let remainingAllowance = profile.enrichment_credits;

  if (profile.is_unlimited) {
    const startOfUtcDay = new Date();
    startOfUtcDay.setUTCHours(0, 0, 0, 0);
    const { count: todayCount } = await admin
      .from('js_enriched_leads')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', auth.user.id)
      .gte('created_at', startOfUtcDay.toISOString());

    remainingAllowance = Math.max(0, profile.daily_enrichment_cap - (todayCount ?? 0));
    if (remainingAllowance <= 0) {
      return NextResponse.json(
        { ok: false, error: `Daily fair-use cap (${profile.daily_enrichment_cap}/day) reached. Resets at 00:00 UTC.` },
        { status: 429 },
      );
    }
  } else if (remainingAllowance <= 0) {
    return NextResponse.json(
      { ok: false, error: 'You have 0 enrichment credits left. Upgrade to Unlimited Pro ($50) for 150/day.' },
      { status: 402 },
    );
  }

  const limitPerCompany = Math.max(1, Math.min(3, Number(body.limitPerCompany) || 2));
  const pulled = await pullDecisionMakers({
    companies,
    limitPerCompany,
    maxTotalContacts: Math.min(remainingAllowance, companies.length * limitPerCompany),
  });

  if (!pulled.ok) {
    return NextResponse.json({ ok: false, error: pulled.error }, { status: pulled.status });
  }

  if (!pulled.contacts.length) {
    return NextResponse.json({ ok: true, contacts: [], creditsCharged: 0, remainingCredits: profile.enrichment_credits });
  }

  // Upsert into enriched_leads and count newly added rows
  const rows = pulled.contacts.map((c) => ({
    user_id: auth.user.id,
    watcher_id: body.watcherId || null,
    company_name: c.companyName,
    company_domain: c.companyDomain,
    linkedin_industry: c.linkedinIndustry,
    job_title: c.jobTitle,
    job_url: c.jobUrl,
    matched_terms: c.matchedTerms,
    job_excerpt: c.jobExcerpt,
    contact_name: c.contactName,
    contact_title: c.contactTitle,
    email: c.email,
    phone: c.phone,
    linkedin_url: c.linkedinUrl,
    dedupe_key: c.dedupeKey,
  }));

  const { data: inserted } = await admin
    .from('js_enriched_leads')
    .upsert(rows, { onConflict: 'user_id,dedupe_key', ignoreDuplicates: true })
    .select('id');

  const newlySaved = inserted?.length ?? pulled.contacts.length;
  let newBalance = profile.enrichment_credits;

  if (newlySaved > 0) {
    const { data: rpcBalance, error: rpcErr } = await admin.rpc('js_deduct_enrichment_credits', {
      p_user_id: auth.user.id,
      p_amount: newlySaved,
      p_meta: { companies: companies.map((c) => c.companyDomain), count: newlySaved },
    });
    if (!rpcErr && typeof rpcBalance === 'number') {
      newBalance = rpcBalance;
    }
  }

  return NextResponse.json({
    ok: true,
    contacts: pulled.contacts,
    creditsCharged: profile.is_unlimited ? 0 : newlySaved,
    remainingCredits: newBalance,
  });
}
