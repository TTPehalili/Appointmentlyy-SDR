import { NextRequest, NextResponse } from 'next/server';
import { createAdminSupabase, getAuthedProfile } from '@/lib/supabase/server';
import { computeQueryHash } from '@/lib/queryHash';
import { isPlanActive, PLANS } from '@/lib/plans';

export async function GET() {
  const auth = await getAuthedProfile();
  if (!auth) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

  const admin = createAdminSupabase();
  const { data, error } = await admin
    .from('js_signal_watchers')
    .select('*')
    .eq('user_id', auth.user.id)
    .order('created_at', { ascending: false });

  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, watchers: data || [] });
}

export async function POST(req: NextRequest) {
  const auth = await getAuthedProfile();
  if (!auth) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

  const { profile } = auth;
  if (!isPlanActive(profile.plan, profile.plan_expires_at)) {
    return NextResponse.json(
      { ok: false, error: 'Activate Starter ($39) or Unlimited Pro ($50) to save automated Gmail alerts.' },
      { status: 402 },
    );
  }

  const planCfg = PLANS[profile.plan];
  const admin = createAdminSupabase();

  const { count: existingCount } = await admin
    .from('js_signal_watchers')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', auth.user.id)
    .eq('is_active', true);

  if ((existingCount ?? 0) >= planCfg.maxWatchers) {
    return NextResponse.json(
      {
        ok: false,
        error: `Your ${planCfg.name} plan allows up to ${planCfg.maxWatchers} active Gmail alert${
          planCfg.maxWatchers === 1 ? '' : 's'
        }. Upgrade to Unlimited Pro ($50) for 8 daily alerts.`,
      },
      { status: 403 },
    );
  }

  const body = (await req.json().catch(() => ({}))) as {
    name?: string;
    mode?: 'role' | 'description';
    roleQuery?: string;
    descriptionQuery?: string;
    industries?: string[];
    countries?: string[];
    workplaceType?: 'any' | 'remote' | 'hybrid' | 'onsite';
    linkedinOnly?: boolean;
    frequency?: 'daily' | 'every_48h' | 'weekly';
  };

  const mode = body.mode === 'description' ? 'description' : 'role';
  const roleQuery = (body.roleQuery || '').trim();
  const descriptionQuery = (body.descriptionQuery || '').trim();
  if (!roleQuery && !descriptionQuery) {
    return NextResponse.json({ ok: false, error: 'Enter a job role or keyword first.' }, { status: 400 });
  }

  const industries = Array.isArray(body.industries)
    ? body.industries.filter((s): s is string => typeof s === 'string' && s.trim().length > 0).slice(0, planCfg.maxIndustriesPerWatcher)
    : [];
  const countries = Array.isArray(body.countries)
    ? body.countries.map((c) => String(c).trim().toUpperCase()).filter(Boolean)
    : ['US'];
  const workplaceType =
    body.workplaceType === 'remote' || body.workplaceType === 'hybrid' || body.workplaceType === 'onsite'
      ? body.workplaceType
      : 'any';
  const linkedinOnly = body.linkedinOnly !== false;
  const requestedFreq = body.frequency || (planCfg.allowedFrequencies[0] ?? 'every_48h');
  const frequency = planCfg.allowedFrequencies.includes(requestedFreq)
    ? requestedFreq
    : planCfg.allowedFrequencies[0];

  const queryHash = computeQueryHash({
    mode,
    roleQuery,
    descriptionQuery,
    countries,
    workplaceType,
    linkedinOnly,
  });

  const name = (body.name || roleQuery || descriptionQuery).trim().slice(0, 80);

  const { data, error } = await admin
    .from('js_signal_watchers')
    .insert({
      user_id: auth.user.id,
      name,
      mode,
      role_query: roleQuery,
      description_query: descriptionQuery,
      industries,
      countries,
      workplace_type: workplaceType,
      linkedin_only: linkedinOnly,
      frequency,
      query_hash: queryHash,
      is_active: true,
    })
    .select('*')
    .single();

  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, watcher: data });
}
