import { NextRequest, NextResponse } from 'next/server';
import { certificateMetadataOf } from '@/lib/certificateRenderer';
import { DEFAULT_CERT_CAMPAIGN, DEFAULT_CERT_TRACK } from '@/lib/certificates';
import { apiError, requireApiSession } from '@/lib/server/apiSession';
import { buildCertificate, getCertificateStore, toPublicCertificate } from '@/lib/server/certificateStore';
import { displayNameFor } from '@/lib/server/tenancy';
import { getTenantStore } from '@/lib/server/tenantStore';
import { demoRouteBlocked } from '@/demo/server/http';

/**
 * POST /api/certificate/generate { repId?, score, campaignName? }   (Supervisor+)
 * Issues a certificate to a member of the signed-in workspace (defaults to the signer) and records it, so
 * /certificate/<id> shows exactly this record. Nothing is returned unless the record was stored.
 */
export async function POST(req: NextRequest) {
  const demoOff = demoRouteBlocked('certificate.generate', 404);
  if (demoOff) return demoOff;
  const auth = await requireApiSession(req, 'Supervisor', 'Only supervisors and above can issue certificates.');
  if (auth instanceof NextResponse) return auth;
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return apiError(400, 'Send the certificate details as JSON.');
  }
  // The rep must be a member of the signed-in workspace (defaults to the signer); the name comes
  // from the member record, never the body.
  const target = typeof body.repId === 'string' && body.repId ? await getTenantStore().getMember(body.repId).catch(() => null) : auth.identity.member ?? null;
  if (body.repId && (!target || target.tenantCode !== auth.tenantCode || target.status === 'removed')) {
    return NextResponse.json({ error: 'That rep is not in this workspace.' }, { status: 404 });
  }
  const score = typeof body.score === 'number' ? body.score : Number(body.score);
  if (body.score === undefined || body.score === null || body.score === '' || !Number.isFinite(score) || score < 0 || score > 100) {
    return apiError(400, 'Enter a score from 0 to 100.');
  }
  const campaignName = typeof body.campaignName === 'string' && body.campaignName.trim() ? body.campaignName : DEFAULT_CERT_CAMPAIGN;
  const repName = target ? displayNameFor(target.email, target.name) : auth.name || displayNameFor(auth.email);

  const record = buildCertificate({
    tenantCode: auth.tenantCode,
    repMemberId: target?.id ?? null,
    repName,
    campaignName,
    trackName: DEFAULT_CERT_TRACK,
    score,
    issuedByEmail: auth.email,
    issuedByName: auth.name || displayNameFor(auth.email),
    source: 'issued',
  });
  try {
    await getCertificateStore().insert(record);
  } catch (err) {
    console.error('[Certificate Gen] not stored:', (err as Error).message);
    return apiError(503, 'Certificates cannot be saved right now. Please try again later.');
  }
  try {
    await getTenantStore().addAudit({
      actorEmail: auth.email,
      tenantCode: auth.tenantCode,
      action: 'certificate.issue',
      target: target?.email ?? auth.email,
      detail: { certificateId: record.certificateId, score: record.score },
    });
  } catch (err) {
    console.warn('[Certificate Gen] audit entry not written:', (err as Error).message);
  }
  return NextResponse.json({ success: true, certificate: certificateMetadataOf(toPublicCertificate(record)) }, { headers: { 'Cache-Control': 'no-store' } });
}
