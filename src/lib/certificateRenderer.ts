/**
 * The certificate as the issuing APIs (/api/certificate/generate, /api/certification/attempt) return it.
 * Ids, hashes and records come from src/lib/server/certificateStore.ts; this only shapes the reply.
 */
import { CERTIFICATE_ISSUER, formatIssueDate, type PublicCertificate } from '@/lib/certificates';

export interface CertificateMetadata {
  certificateId: string;
  repName: string;
  campaignName: string;
  trackName: string;
  score: number;
  issueDate: string;
  issuedAt: string;
  verificationHash: string;
  supervisorName: string;
  directorName: string;
}

export function certificateMetadataOf(c: Omit<PublicCertificate, 'issuer'>): CertificateMetadata {
  return {
    certificateId: c.certificateId,
    repName: c.repName,
    campaignName: c.campaignName,
    trackName: c.trackName,
    score: c.score,
    issueDate: formatIssueDate(c.issuedAt),
    issuedAt: c.issuedAt,
    verificationHash: c.verificationHash,
    supervisorName: CERTIFICATE_ISSUER,
    directorName: '',
  };
}
