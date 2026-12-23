import { randomUUID } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { getServiceSupabase } from '@/lib/supabase';
import { getSignalsAuth } from '@/lib/server/standaloneSignals';

/**
 * POST /api/signals/session
 * Registers this browser as the single active session for the user's account,
 * immediately invalidating any previous device/browser session.
 */
export async function POST(req: NextRequest) {
  const auth = await getSignalsAuth(req, { skipSessionCheck: true });
  if (!auth) return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });

  const sessionId = randomUUID();
  const admin = getServiceSupabase();
  const { error } = await admin
    .from('js_profiles')
    .update({ active_session_id: sessionId, last_active_at: new Date().toISOString() })
    .eq('user_id', auth.user.id);

  if (error) return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, sessionId });
}
