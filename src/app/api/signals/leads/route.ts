import { NextRequest, NextResponse } from 'next/server';
import { getServiceSupabase } from '@/lib/supabase';
import { getSignalsAuth, SessionReplacedError } from '@/lib/server/standaloneSignals';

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
  const { data, error } = await admin
    .from('js_enriched_leads')
    .select('*')
    .eq('user_id', auth.user.id)
    .order('created_at', { ascending: false })
    .limit(500);

  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, leads: data || [] });
}

export async function DELETE(req: NextRequest) {
  const auth = await getSignalsAuth(req);
  if (!auth) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

  const id = new URL(req.url).searchParams.get('id');
  if (!id) return NextResponse.json({ ok: false, error: 'Missing lead id.' }, { status: 400 });

  const admin = getServiceSupabase();
  const { error } = await admin.from('js_enriched_leads').delete().eq('id', id).eq('user_id', auth.user.id);
  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
