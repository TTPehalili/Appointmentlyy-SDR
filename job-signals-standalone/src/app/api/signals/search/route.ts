import { NextRequest, NextResponse } from 'next/server';
import { createAdminSupabase, getAuthedProfile } from '@/lib/supabase/server';
import { searchJobSignals, type JobSignalMode } from '@/lib/getleads';
import { isPlanActive, PLANS } from '@/lib/plans';

export async function POST(req: NextRequest) {
  const auth = await getAuthedProfile();
  if (!auth) return NextResponse.json({ ok: false, error: 'Please sign in first.' }, { status: 401 });

  const active = isPlanActive(auth.profile.plan, auth.profile.plan_expires_at);
  const planCfg = PLANS[active ? auth.profile.plan : 'free'];

  const body = (await req.json().catch(() => ({}))) as {
    mode?: JobSignalMode;
    roleQuery?: string;
    descriptionQuery?: string;
    industries?: string[];
    countries?: string[];
    workplaceType?: 'any' | 'remote' | 'hybrid' | 'onsite';
    linkedinOnly?: boolean;
    postedWithinDays?: number;
  };

  const industries = Array.isArray(body.industries)
    ? body.industries.filter((s): s is string => typeof s === 'string' && s.trim().length > 0).slice(0, planCfg.maxIndustriesPerWatcher)
    : [];

  const admin = createAdminSupabase();
  const res = await searchJobSignals(admin, {
    mode: body.mode === 'description' ? 'description' : 'role',
    roleQuery: typeof body.roleQuery === 'string' ? body.roleQuery : '',
    descriptionQuery: typeof body.descriptionQuery === 'string' ? body.descriptionQuery : '',
    industries,
    countries: Array.isArray(body.countries) ? body.countries.filter((c): c is string => typeof c === 'string') : ['US'],
    workplaceType:
      body.workplaceType === 'remote' || body.workplaceType === 'hybrid' || body.workplaceType === 'onsite'
        ? body.workplaceType
        : 'any',
    linkedinOnly: body.linkedinOnly !== false,
    postedWithinDays: typeof body.postedWithinDays === 'number' ? body.postedWithinDays : 30,
  });

  if (!res.ok) {
    return NextResponse.json({ ok: false, error: res.error }, { status: res.status });
  }

  return NextResponse.json(res);
}
