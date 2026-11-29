import { NextRequest, NextResponse } from 'next/server';
import { certificateMetadataOf } from '@/lib/certificateRenderer';
import { DEFAULT_CERT_CAMPAIGN, DEFAULT_CERT_TRACK } from '@/lib/certificates';
import { apiError, requireApiSession } from '@/lib/server/apiSession';
import { buildCertificate, getCertificateStore, toPublicCertificate } from '@/lib/server/certificateStore';
import { displayNameFor } from '@/lib/server/tenancy';
import { getTenantStore } from '@/lib/server/tenantStore';
import { limitPerUser } from '@/lib/server/userRateLimit';

/** A finite number, or a plain numeric string ("87", "87.5"), from 0 to 100; anything else is null. */
function parseScore(v: unknown): number | null {
  let n: number;
  if (typeof v === 'number') n = v;
  else if (typeof v === 'string' && /^\s*\d{1,3}(\.\d+)?\s*$/.test(v)) n = Number(v);
  else return null;
  return Number.isFinite(n) && n >= 0 && n <= 100 ? n : null;
}

/**
 * POST /api/certificate/generate { repId?, score }   (Supervisor+, 60 per person per hour)
 * Works in the demo too: the demo writes to its own file store (Supabase is refused there), nothing leaves the
 * machine, and "Reset demo data" removes the records.
 * Issues a certificate to a member of the signed-in workspace (defaults to the signer) and records it, so
 * /certificate/<id> shows exactly this record. Nothing is returned unless the record was stored.
 */
export async function POST(req: NextRequest) {
  const auth = await requireApiSession(req, 'Supervisor', 'Only supervisors and above can issue certificates.');
  if (auth instanceof NextResponse) return auth;
  const limited = limitPerUser('certificate.generate', auth, { maxRequests: 60, windowMs: 60 * 60_000 });
  if (limited) return limited;
  let body: Record<string, unknown>;
  try {
    const parsed: unknown = await req.json();
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('not an object');
    body = parsed as Record<string, unknown>;
  } catch {
    return apiError(400, 'Send the certificate details as JSON.');
  }
  // The rep must be a member of the signed-in workspace (defaults to the signer); the name comes
  // from the member record, never the body.
  const self = auth.identity.member && auth.identity.member.tenantCode === auth.tenantCode ? auth.identity.member : null;
  const target = typeof body.repId === 'string' && body.repId ? await getTenantStore().getMember(body.repId).catch(() => null) : self;
  if (body.repId && (!target || target.tenantCode !== auth.tenantCode || target.status === 'removed')) {
    return NextResponse.json({ error: 'That rep is not in this workspace.' }, { status: 404 });
  }
  const score = parseScore(body.score);
  if (score === null) return apiError(400, 'Enter a score from 0 to 100.');
  // One fixed programme for now: the campaign is not taken from the request.
  const campaignName = DEFAULT_CERT_CAMPAIGN;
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
