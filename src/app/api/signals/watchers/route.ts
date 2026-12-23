import { NextRequest, NextResponse } from 'next/server';
import { getServiceSupabase } from '@/lib/supabase';
import { computeWatcherHash, getSignalsAuth, SessionReplacedError } from '@/lib/server/standaloneSignals';
import { isStandalonePlanActive, STANDALONE_PLANS } from '@/lib/standalonePlans';

async function authOrReply(req: NextRequest) {
  try {
    const auth = await getSignalsAuth(req);
    if (!auth) return { err: NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 }) };
    return { auth };
  } catch (err) {
    if (err instanceof SessionReplacedError) {
      return { err: NextResponse.json({ ok: false, code: 'SESSION_REPLACED', error: err.message }, { status: 409 }) };
    }
    throw err;
  }
}

export async function GET(req: NextRequest) {
  const { auth, err } = await authOrReply(req);
  if (err || !auth) return err!;

  const admin = getServiceSupabase();
  const { data, error } = await admin
    .from('js_signal_watchers')
    .select('*')
    .eq('user_id', auth.user.id)
    .order('created_at', { ascending: false });

  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, watchers: data || [] });
}

export async function POST(req: NextRequest) {
  const { auth, err } = await authOrReply(req);
  if (err || !auth) return err!;

  const { profile } = auth;
  if (!isStandalonePlanActive(profile.plan, profile.plan_expires_at)) {
    return NextResponse.json(
      { ok: false, error: 'Activate Starter ($39) or Unlimited Pro ($50) to save Gmail alerts.' },
      { status: 402 },
    );
  }

  const planCfg = STANDALONE_PLANS[profile.plan];
  const admin = getServiceSupabase();
  const { count } = await admin
    .from('js_signal_watchers')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', auth.user.id)
    .eq('is_active', true);

  if ((count ?? 0) >= planCfg.maxWatchers) {
    return NextResponse.json(
      { ok: false, error: `Your ${planCfg.name} plan allows up to ${planCfg.maxWatchers} active Gmail alerts.` },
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
  const countries = Array.isArray(body.countries) ? body.countries.map((c) => String(c).trim().toUpperCase()).filter(Boolean) : ['US'];
  const workplaceType =
    body.workplaceType === 'remote' || body.workplaceType === 'hybrid' || body.workplaceType === 'onsite'
      ? body.workplaceType
      : 'any';
  const frequency =
    body.frequency && planCfg.allowedFrequencies.includes(body.frequency)
      ? body.frequency
      : planCfg.allowedFrequencies[0];

  const queryHash = computeWatcherHash({ mode, roleQuery, descriptionQuery, countries, workplaceType, linkedinOnly: true });

  const { data, error } = await admin
    .from('js_signal_watchers')
    .insert({
      user_id: auth.user.id,
      name: (body.name || roleQuery || descriptionQuery).trim().slice(0, 80),
      mode,
      role_query: roleQuery,
      description_query: descriptionQuery,
      industries,
      countries,
      workplace_type: workplaceType,
      linkedin_only: true,
      frequency,
      query_hash: queryHash,
      is_active: true,
    })
    .select('*')
    .single();

  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, watcher: data });
}

export async function PATCH(req: NextRequest) {
  const auth = await getSignalsAuth(req);
  if (!auth) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

  const body = (await req.json().catch(() => ({}))) as { id?: string; isActive?: boolean };
  if (!body.id) return NextResponse.json({ ok: false, error: 'Missing watcher id.' }, { status: 400 });

  const admin = getServiceSupabase();
  const { error } = await admin
    .from('js_signal_watchers')
    .update({ is_active: Boolean(body.isActive) })
    .eq('id', body.id)
    .eq('user_id', auth.user.id);

  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: NextRequest) {
  const auth = await getSignalsAuth(req);
  if (!auth) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

  const id = new URL(req.url).searchParams.get('id');
  if (!id) return NextResponse.json({ ok: false, error: 'Missing watcher id.' }, { status: 400 });

  const admin = getServiceSupabase();
  const { error } = await admin.from('js_signal_watchers').delete().eq('id', id).eq('user_id', auth.user.id);
  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
