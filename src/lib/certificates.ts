/**
 * Rep certificates: what browser and server code share (no Node imports). The record itself is stored by
 * src/lib/server/certificateStore.ts; the public page /certificate/<id> shows PublicCertificate only.
 */

/** Who issues every certificate (owner decision: no personal signatures). */
export const CERTIFICATE_ISSUER = 'Appointmentlyy Certification';
export const DEFAULT_CERT_CAMPAIGN = 'Enterprise Outbound SDR Mastery';
export const DEFAULT_CERT_TRACK = 'ARM (Acknowledge, Respond, Move) Conversational Objection Interception';
/** Score a rep needs on the certification gate for a certificate. */
export const CERT_PASS_MARK = 85;

const C = '[A-HJ-NP-Z2-9]';
/** New ids: CERT-<year>-XXXXX-XXXXX-XXXXX-XXXXX, 20 characters from a 32-letter alphabet (100 random bits). */
export const CERT_ID_RE = new RegExp(`^CERT-\\d{4}-${C}{5}(?:-${C}{5}){3}$`);
/** Ids issued before records were kept (CERT-BORIS-<year>-XXXXXX): still accepted by the lookup. */
export const LEGACY_CERT_ID_RE = new RegExp(`^CERT-BORIS-\\d{4}-${C}{6}$`);
export const isCertificateId = (id: string): boolean => CERT_ID_RE.test(id) || LEGACY_CERT_ID_RE.test(id);

/** Everything the certificate page shows, and nothing else (no email, no workspace). */
export interface PublicCertificate {
  certificateId: string;
  repName: string;
  campaignName: string;
  trackName: string;
  score: number;
  issuedAt: string;
  verificationHash: string;
  issuer: string;
}

/** A workspace's certificate as its admins list it (Admin › Certification). */
export interface CertificateListRow {
  certificateId: string;
  repName: string;
  campaignName: string;
  score: number;
  issuedAt: string;
  issuedByName: string;
}

export const formatIssueDate = (iso: string): string =>
  new Date(iso).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
