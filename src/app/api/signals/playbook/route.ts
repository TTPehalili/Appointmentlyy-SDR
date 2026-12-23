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

  const admin = getServiceSupabase();
  const { data, error } = await admin.storage.from('playbooks').createSignedUrl(filePath, 120, { download: filePath });
  if (error || !data?.signedUrl) {
    return NextResponse.json({ ok: false, error: `Could not generate download link for ${filePath}.` }, { status: 404 });
  }

  return NextResponse.json({ ok: true, url: data.signedUrl, filename: filePath });
}
