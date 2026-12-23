import { NextRequest, NextResponse } from 'next/server';
import { getServiceSupabase } from '@/lib/supabase';
import { getSignalsAuth, SessionReplacedError } from '@/lib/server/standaloneSignals';
import { isStandalonePlanActive, STANDALONE_PLANS } from '@/lib/standalonePlans';

export async function GET(req: NextRequest) {
  let auth;
  try {
    auth = await getSignalsAuth(req);
  } catch (err) {
    if (err instanceof SessionReplacedError) {
      return NextResponse.json({ ok: false, code: 'SESSION_REPLACED', error: err.message }, { status: 409 });
    }
    throw err;
  }
  if (!auth) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

  const admin = getServiceSupabase();
  const startOfDay = new Date();
  startOfDay.setUTCHours(0, 0, 0, 0);

  const { count: todayEnriched } = await admin
    .from('js_enriched_leads')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', auth.user.id)
    .gte('created_at', startOfDay.toISOString());

  const { data: pendingPayment } = await admin
    .from('js_payment_requests')
    .select('id, plan, amount_usd, reference_code, status, created_at')
    .eq('user_id', auth.user.id)
    .eq('status', 'pending')
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  const planActive = isStandalonePlanActive(auth.profile.plan, auth.profile.plan_expires_at);
  const planConfig = STANDALONE_PLANS[planActive ? auth.profile.plan : 'free'];

  return NextResponse.json({
    ok: true,
    profile: auth.profile,
    planActive,
    planConfig,
    todayEnriched: todayEnriched ?? 0,
    pendingPayment: pendingPayment || null,
  });
}

export async function PATCH(req: NextRequest) {
  const auth = await getSignalsAuth(req);
  if (!auth) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

  const body = (await req.json().catch(() => ({}))) as { notifyEmail?: string };
  const notifyEmail = typeof body.notifyEmail === 'string' ? body.notifyEmail.trim() : '';
  if (!notifyEmail || !notifyEmail.includes('@')) {
    return NextResponse.json({ ok: false, error: 'Enter a valid Gmail/email address.' }, { status: 400 });
  }

  const admin = getServiceSupabase();
  const { error } = await admin.from('js_profiles').update({ notify_email: notifyEmail }).eq('user_id', auth.user.id);
  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, notifyEmail });
}
