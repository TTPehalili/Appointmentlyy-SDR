import { NextRequest, NextResponse } from 'next/server';
import { requireApiSession } from '@/lib/server/apiSession';
import { getServiceSupabase } from '@/lib/supabase';
import { certificateMetadataOf, type CertificateMetadata } from '@/lib/certificateRenderer';
import { CERT_PASS_MARK, DEFAULT_CERT_CAMPAIGN, DEFAULT_CERT_TRACK } from '@/lib/certificates';
import { buildCertificate, getCertificateStore, toPublicCertificate } from '@/lib/server/certificateStore';
import { displayNameFor } from '@/lib/server/tenancy';
import { limitPerUser } from '@/lib/server/userRateLimit';

export async function POST(req: NextRequest) {
  const auth = await requireApiSession(req);
  if (auth instanceof NextResponse) return auth;
  const limited = limitPerUser('certification.attempt', auth, { maxRequests: 10, windowMs: 24 * 60 * 60_000 });
  if (limited) return limited;
  try {
    const body = await req.json();
    // An attempt is always the signed-in rep's own: the rep comes from the session, never the body.
    const member = auth.identity.member && auth.identity.member.tenantCode === auth.tenantCode ? auth.identity.member : null;
    const repId: string = member?.id || '00000000-0000-0000-0000-000000000000';
    const repName: string = member ? displayNameFor(auth.email, member.name, auth.name) : auth.name || displayNameFor(auth.email);
    const campaignId: string = body.campaignId || '00000000-0000-0000-0000-000000000001';
    const score: number = Number(body.score || 88);
    if (!Number.isFinite(score) || score < 0 || score > 100) {
      return NextResponse.json({ success: false, error: 'Score must be from 0 to 100.' }, { status: 400 });
    }
    const notes: string = body.notes || 'Completed live Boris certification simulation';

    const supabase = getServiceSupabase();

    // 1. Fetch previous attempts count
    let attemptNumber = 1;
    try {
      const { data: attempts } = await supabase
        .from('certification_attempts')
        .select('id, attempt_number')
        .eq('rep_id', repId)
        .eq('campaign_id', campaignId);

      if (attempts && attempts.length > 0) {
        attemptNumber = attempts.length + 1;
      }
    } catch {}

    const passed = score >= CERT_PASS_MARK;
    const readiness = passed ? 'Readiness for Live Floor' : 'Needs Remediation';

    // 2. Insert attempt record
    try {
      await supabase.from('certification_attempts').insert({
        rep_id: repId,
        campaign_id: campaignId,
        attempt_number: attemptNumber,
        score,
        passed,
        notes: `${notes} - Evaluation: ${readiness}`
      });
    } catch {}

    // 3. If passed, issue a certificate and record it (the link shows this record). Not stored = no certificate.
    let certificateData: CertificateMetadata | null = null;
    let certificateError: string | undefined;
    if (passed) {
      const record = buildCertificate({
        tenantCode: auth.tenantCode,
        repMemberId: member?.id ?? null,
        repName,
        campaignName: DEFAULT_CERT_CAMPAIGN,
        trackName: DEFAULT_CERT_TRACK,
        score,
        issuedByEmail: auth.email,
        issuedByName: '',
        source: 'attempt',
      });
      try {
        await getCertificateStore().insert(record);
        certificateData = certificateMetadataOf(toPublicCertificate(record));
      } catch (err) {
        console.error('[Certification Attempt API] certificate not stored:', (err as Error).message);
        certificateError = 'You passed, but your certificate could not be saved. Please try again later.';
      }
    }

    return NextResponse.json({
      success: true,
      attemptNumber,
      score,
      passed,
      readiness,
      minAttemptsRequired: 3,
      maxAttemptsAllowed: 5,
      certificate: certificateData,
      ...(certificateError ? { certificateError } : {})
    });

  } catch (error: any) {
    console.error('[Certification Attempt API] Error logging attempt:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to process certification attempt' },
      { status: 500 }
    );
  }
}
