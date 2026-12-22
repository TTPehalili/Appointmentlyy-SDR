import { NextRequest, NextResponse } from 'next/server';
import { createAdminSupabase, getAuthedProfile } from '@/lib/supabase/server';

export async function GET() {
  const auth = await getAuthedProfile();
  if (!auth) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

  const admin = createAdminSupabase();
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
  const auth = await getAuthedProfile();
  if (!auth) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const id = searchParams.get('id');
  if (!id) return NextResponse.json({ ok: false, error: 'Missing lead id.' }, { status: 400 });

  const admin = createAdminSupabase();
  const { error } = await admin.from('js_enriched_leads').delete().eq('id', id).eq('user_id', auth.user.id);
  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
