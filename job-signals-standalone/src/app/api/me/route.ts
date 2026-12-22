import { NextRequest, NextResponse } from 'next/server';
import { createAdminSupabase, getAuthedProfile, isAdminEmail } from '@/lib/supabase/server';
import { isPlanActive, PLANS } from '@/lib/plans';

export async function GET() {
  const auth = await getAuthedProfile();
  if (!auth) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

  const admin = createAdminSupabase();
  const startOfUtcDay = new Date();
  startOfUtcDay.setUTCHours(0, 0, 0, 0);

  const { count: todayEnriched } = await admin
    .from('js_enriched_leads')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', auth.user.id)
    .gte('created_at', startOfUtcDay.toISOString());

  const { data: pendingPayment } = await admin
    .from('js_payment_requests')
    .select('id, plan, amount_usd, reference_code, status, created_at')
    .eq('user_id', auth.user.id)
    .eq('status', 'pending')
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  const active = isPlanActive(auth.profile.plan, auth.profile.plan_expires_at);
  const planConfig = PLANS[active ? auth.profile.plan : 'free'];

  return NextResponse.json({
    ok: true,
    profile: auth.profile,
    planActive: active,
    planConfig,
    todayEnriched: todayEnriched ?? 0,
    isAdmin: isAdminEmail(auth.user.email),
    pendingPayment: pendingPayment || null,
  });
}

export async function PATCH(req: NextRequest) {
  const auth = await getAuthedProfile();
  if (!auth) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

  const body = (await req.json().catch(() => ({}))) as { notifyEmail?: string };
  const notifyEmail = typeof body.notifyEmail === 'string' ? body.notifyEmail.trim() : '';
  if (!notifyEmail || !notifyEmail.includes('@')) {
    return NextResponse.json({ ok: false, error: 'Enter a valid Gmail/email address.' }, { status: 400 });
  }

  const admin = createAdminSupabase();
  const { error } = await admin
    .from('js_profiles')
    .update({ notify_email: notifyEmail })
    .eq('user_id', auth.user.id);

  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, notifyEmail });
}
