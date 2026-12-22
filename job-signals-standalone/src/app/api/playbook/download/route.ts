import { NextResponse } from 'next/server';
import { createAdminSupabase, getAuthedProfile } from '@/lib/supabase/server';

export async function GET() {
  const auth = await getAuthedProfile();
  if (!auth) return NextResponse.json({ ok: false, error: 'Please sign in first.' }, { status: 401 });

  const { profile } = auth;
  if (!profile.playbook_unlocked || profile.playbook_tier === 'none') {
    return NextResponse.json(
      { ok: false, error: 'Activate Starter ($39) or Unlimited Pro ($50) to download the Cold Outreach AI Prompts PDF.' },
      { status: 403 },
    );
  }

  const filePath =
    profile.playbook_tier === 'complete'
      ? 'cold-outreach-ai-prompts-complete.pdf'
      : 'cold-outreach-ai-prompts-core.pdf';

  const admin = createAdminSupabase();
  const { data, error } = await admin.storage.from('playbooks').createSignedUrl(filePath, 120, {
    download: filePath,
  });

  if (error || !data?.signedUrl) {
    return NextResponse.json(
      {
        ok: false,
        error: `Playbook PDF (${filePath}) is not uploaded to your Supabase 'playbooks' bucket yet.`,
      },
      { status: 404 },
    );
  }

  return NextResponse.redirect(data.signedUrl);
}
