import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from '@/lib/server/session';
import { getServiceSupabase } from '@/lib/supabase';
import { sendWiseActivatedEmail } from '@/lib/server/standaloneSignals';
import { STANDALONE_PLANS } from '@/lib/standalonePlans';

async function requireAdmin(req: NextRequest) {
  const session = await getServerSession(req);
  if (!session) return NextResponse.json({ ok: false, error: 'Sign in required.' }, { status: 401 });
  if (!session.isPlatformAdmin) return NextResponse.json({ ok: false, error: 'Platform admin only.' }, { status: 403 });
  return null;
}

export async function GET(req: NextRequest) {
  const err = await requireAdmin(req);
  if (err) return err;

  const admin = getServiceSupabase();
  const { data: requests, error } = await admin
    .from('js_payment_requests')
    .select('*, js_profiles(email, full_name, notify_email, plan)')
    .order('created_at', { ascending: false })
    .limit(100);

  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });

  const enriched = await Promise.all(
    (requests || []).map(async (r) => {
      let receiptUrl = '';
      if (r.receipt_path) {
        const { data: signed } = await admin.storage.from('receipts').createSignedUrl(r.receipt_path, 3600);
        receiptUrl = signed?.signedUrl || '';
      }
      return { ...r, receiptUrl };
    }),
  );

  return NextResponse.json({ ok: true, requests: enriched });
}

export async function POST(req: NextRequest) {
  const err = await requireAdmin(req);
  if (err) return err;

  const body = (await req.json().catch(() => ({}))) as {
    requestId?: string;
    action?: 'approve' | 'reject';
    adminNote?: string;
  };
  if (!body.requestId || (body.action !== 'approve' && body.action !== 'reject')) {
    return NextResponse.json({ ok: false, error: 'Invalid request.' }, { status: 400 });
  }

  const admin = getServiceSupabase();
  if (body.action === 'reject') {
    const { error } = await admin
      .from('js_payment_requests')
      .update({
        status: 'rejected',
        admin_note: (body.adminNote || '').trim(),
        reviewed_at: new Date().toISOString(),
      })
      .eq('id', body.requestId)
      .eq('status', 'pending');
    if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true, status: 'rejected' });
  }

  const { data: result, error: rpcErr } = await admin.rpc('js_approve_payment_request', {
    p_request_id: body.requestId,
    p_admin_note: (body.adminNote || '').trim(),
  });
  if (rpcErr) return NextResponse.json({ ok: false, error: rpcErr.message }, { status: 400 });

  const userId = (result as { user_id?: string; plan?: 'starter_39' | 'unlimited_50' })?.user_id;
  const planId = (result as { plan?: 'starter_39' | 'unlimited_50' })?.plan;
  if (userId && planId) {
    const { data: profile } = await admin.from('js_profiles').select('email, notify_email').eq('user_id', userId).maybeSingle();
    const cfg = STANDALONE_PLANS[planId];
    if (profile?.notify_email || profile?.email) {
      await sendWiseActivatedEmail({
        to: profile.notify_email || profile.email,
        planName: cfg.name,
        isUnlimited: cfg.isUnlimited,
      });
    }
  }

  return NextResponse.json({ ok: true, status: 'approved', result });
}
