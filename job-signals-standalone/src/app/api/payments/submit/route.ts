import { NextRequest, NextResponse } from 'next/server';
import { createAdminSupabase, getAuthedProfile } from '@/lib/supabase/server';
import { PLANS } from '@/lib/plans';
import { sendAdminPaymentNotice } from '@/lib/resend';

const MAX_FILE_BYTES = 5 * 1024 * 1024; // 5MB

export async function POST(req: NextRequest) {
  const auth = await getAuthedProfile();
  if (!auth) return NextResponse.json({ ok: false, error: 'Please sign in first.' }, { status: 401 });

  const form = await req.formData().catch(() => null);
  if (!form) return NextResponse.json({ ok: false, error: 'Invalid form submission.' }, { status: 400 });

  const planRaw = String(form.get('plan') || '');
  if (planRaw !== 'starter_39' && planRaw !== 'unlimited_50') {
    return NextResponse.json({ ok: false, error: 'Select Starter ($39) or Unlimited Pro ($50).' }, { status: 400 });
  }
  const plan = PLANS[planRaw];

  const referenceCode = String(form.get('referenceCode') || '').trim().toUpperCase();
  const payerName = String(form.get('payerName') || '').trim();
  const transferId = String(form.get('transferId') || '').trim();
  const receiptFile = form.get('receipt');

  if (!referenceCode || !payerName) {
    return NextResponse.json({ ok: false, error: 'Reference code and Wise sender name are required.' }, { status: 400 });
  }

  const admin = createAdminSupabase();
  let receiptPath = '';

  if (receiptFile instanceof File && receiptFile.size > 0) {
    if (receiptFile.size > MAX_FILE_BYTES) {
      return NextResponse.json({ ok: false, error: 'Receipt image must be under 5MB.' }, { status: 400 });
    }
    const ext = (receiptFile.name.split('.').pop() || 'png').replace(/[^a-zA-Z0-9]/g, '').toLowerCase() || 'png';
    const path = `${auth.user.id}/${referenceCode}-${Date.now()}.${ext}`;
    const buffer = Buffer.from(await receiptFile.arrayBuffer());

    const { error: uploadErr } = await admin.storage.from('receipts').upload(path, buffer, {
      contentType: receiptFile.type || 'image/png',
      upsert: true,
    });
    if (uploadErr) {
      return NextResponse.json({ ok: false, error: `Receipt upload failed: ${uploadErr.message}` }, { status: 500 });
    }
    receiptPath = path;
  }

  const { data, error } = await admin
    .from('js_payment_requests')
    .insert({
      user_id: auth.user.id,
      plan: planRaw,
      amount_usd: plan.priceUsd,
      reference_code: referenceCode,
      payer_name: payerName,
      transfer_id: transferId,
      receipt_path: receiptPath,
      status: 'pending',
    })
    .select('*')
    .single();

  if (error) {
    return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  }

  await sendAdminPaymentNotice({
    referenceCode,
    planName: plan.name,
    amountUsd: plan.priceUsd,
    buyerEmail: auth.user.email,
    payerName,
    transferId,
  });

  return NextResponse.json({ ok: true, request: data });
}
