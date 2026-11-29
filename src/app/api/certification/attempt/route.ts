import { NextRequest, NextResponse } from 'next/server';
import { apiError, requireApiSession } from '@/lib/server/apiSession';
import { getTenantStore } from '@/lib/server/tenantStore';
import { limitPerUser } from '@/lib/server/userRateLimit';

const SUBMITTED_MESSAGE = 'Submitted for review. Your manager issues certificates.';

/**
 * POST /api/certification/attempt { rep_response, boris_objection }   (any signed-in member, 10 per day)
 *
 * There is no server-side grading yet, so an attempt can never pass itself or create a certificate: it is
 * recorded for the rep's managers (workspace audit log, "certification.submit") and answered "submitted for
 * review". Certificates are issued by a supervisor or above (POST /api/certificate/generate, Admin ›
 * Certification). A score sent by the browser is refused, never used.
 */
export async function POST(req: NextRequest) {
  const auth = await requireApiSession(req);
  if (auth instanceof NextResponse) return auth;
  const limited = limitPerUser('certification.attempt', auth, { maxRequests: 10, windowMs: 24 * 60 * 60_000 });
  if (limited) return limited;
  let body: Record<string, unknown>;
  try {
    const parsed: unknown = await req.json();
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('not an object');
    body = parsed as Record<string, unknown>;
  } catch {
    return apiError(400, 'Send your answer as JSON.');
  }
  if ('score' in body || 'passed' in body) return apiError(400, 'Scores are set by your manager.');
  const answer = typeof body.rep_response === 'string' ? body.rep_response.trim() : '';
  if (!answer) return apiError(400, 'Write your answer first.');

  // An attempt is always the signed-in person's own, in the session's workspace.
  const store = getTenantStore();
  let attemptNumber = 1;
  try {
    const earlier = await store.listAudit({ tenantCode: auth.tenantCode, limit: 200 });
    attemptNumber = earlier.filter((e) => e.action === 'certification.submit' && e.actorEmail === auth.email).length + 1;
    await store.addAudit({
      actorEmail: auth.email,
      tenantCode: auth.tenantCode,
      action: 'certification.submit',
      target: auth.email,
      detail: { attemptNumber, answerLength: Math.min(answer.length, 100_000) },
    });
  } catch (err) {
    console.error('[Certification Attempt API] not recorded:', (err as Error).message);
    return apiError(503, 'Your answer could not be submitted right now. Please try again later.');
  }

  return NextResponse.json(
    {
      success: true,
      status: 'submitted',
      attemptNumber,
      score: null,
      passed: false,
      readiness: 'Submitted for review',
      message: SUBMITTED_MESSAGE,
      certificate: null,
    },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
