/**
 * Server-only storage for rep certificates. Same two backends as tenantStore and announcementStore:
 * Supabase (public.rep_certificates, supabase/migrations/20261203000000_rep_certificates.sql) when
 * NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are set, otherwise a JSON file
 * (TENANCY_DATA_DIR/certificates.json). The demo deployment always uses the file (Supabase is refused there).
 *
 * The old rep_certifications table is not used: its rep_id references public.profiles and campaign_id
 * public.campaigns, so upserts with workspace member ids never stored a row.
 *
 * Every read is either by certificate id (the public page) or by workspace (that workspace's admins):
 * nothing lists certificates across workspaces.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { demoRefusesSupabase } from '@/lib/server/demoGuard';
import { CERTIFICATE_ISSUER, DEFAULT_CERT_CAMPAIGN, type CertificateListRow, type PublicCertificate } from '@/lib/certificates';

export interface CertificateRecord {
  certificateId: string;
  tenantCode: string;
  /** The certified member (tenant_members.id); null if the issuer had no member record. */
  repMemberId: string | null;
  repName: string;
  campaignName: string;
  trackName: string;
  score: number;
  issuedAt: string;
  verificationHash: string;
  issuedByEmail: string;
  issuedByName: string;
  /** issued: by a supervisor or admin; attempt: the rep passed the certification gate. */
  source: 'issued' | 'attempt';
}

/** Storage is missing or failing (e.g. the migration has not been run yet). Routes answer 503. */
export class CertificateStorageError extends Error {}

export interface CertificateStore {
  readonly backend: 'supabase' | 'file';
  insert(rec: CertificateRecord): Promise<CertificateRecord>;
  get(certificateId: string): Promise<CertificateRecord | null>;
  listByTenant(tenantCode: string, limit?: number): Promise<CertificateRecord[]>;
}

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
/** CERT-<year>-XXXXX-XXXXX-XXXXX-XXXXX from crypto randomness (32^20 = 2^100 ids). */
export function newCertificateId(at = new Date()): string {
  const groups: string[] = [];
  for (let g = 0; g < 4; g++) {
    let s = '';
    for (let i = 0; i < 5; i++) s += ALPHABET[crypto.randomInt(ALPHABET.length)];
    groups.push(s);
  }
  return `CERT-${at.getUTCFullYear()}-${groups.join('-')}`;
}

/** Fingerprint of what the certificate states (shown on it as "Hash"). */
export function certificateHash(r: Pick<CertificateRecord, 'certificateId' | 'tenantCode' | 'repMemberId' | 'repName' | 'score' | 'issuedAt'>): string {
  return crypto
    .createHash('sha256')
    .update([r.certificateId, r.tenantCode, r.repMemberId ?? '', r.repName, String(r.score), r.issuedAt].join('|'))
    .digest('hex')
    .slice(0, 16)
    .toUpperCase();
}

/**
 * Control and invisible formatting characters: C0/C1 controls, zero-width and direction marks, bidi
 * embeddings/overrides (U+202A-202E) and isolates (U+2066-2069), so a name can't be displayed reversed or spoofed.
 */
const CONTROL_CHARS = new RegExp('[\u0000-\u001f\u007f-\u009f\u00ad\u061c\u180e\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff\ufff9-\ufffb]+', 'g');
const clean = (v: unknown, max: number) =>
  String(v ?? '')
    .replace(CONTROL_CHARS, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);

/** A new record (id, date and hash filled in). Score must already be validated (0-100). */
export function buildCertificate(input: {
  tenantCode: string;
  repMemberId: string | null;
  repName: string;
  campaignName: string;
  trackName: string;
  score: number;
  issuedByEmail: string;
  issuedByName: string;
  source: CertificateRecord['source'];
}): CertificateRecord {
  const now = new Date();
  const base = {
    certificateId: newCertificateId(now),
    tenantCode: input.tenantCode,
    repMemberId: input.repMemberId,
    repName: clean(input.repName, 120) || 'Certified rep',
    campaignName: clean(input.campaignName, 120) || DEFAULT_CERT_CAMPAIGN,
    trackName: clean(input.trackName, 200),
    score: Math.round(input.score * 10) / 10,
    issuedAt: now.toISOString(),
    issuedByEmail: clean(input.issuedByEmail, 200).toLowerCase(),
    issuedByName: clean(input.issuedByName, 120),
    source: input.source,
  };
  return { ...base, verificationHash: certificateHash(base) };
}

export const toPublicCertificate = (r: CertificateRecord): PublicCertificate => ({
  certificateId: r.certificateId,
  repName: r.repName,
  campaignName: r.campaignName,
  trackName: r.trackName,
  score: r.score,
  issuedAt: r.issuedAt,
  verificationHash: r.verificationHash,
  issuer: CERTIFICATE_ISSUER,
});

export const toListRow = (r: CertificateRecord): CertificateListRow => ({
  certificateId: r.certificateId,
  repName: r.repName,
  campaignName: r.campaignName,
  score: r.score,
  issuedAt: r.issuedAt,
  issuedByName: r.source === 'attempt' ? CERTIFICATE_ISSUER : r.issuedByName || CERTIFICATE_ISSUER,
});

const newestFirst = (a: CertificateRecord, b: CertificateRecord) => b.issuedAt.localeCompare(a.issuedAt);

// ------------------------------------------------------------------ file backend

class FileCertificateStore implements CertificateStore {
  readonly backend = 'file' as const;
  private file: string;
  private queue: Promise<unknown> = Promise.resolve();
  constructor(dir: string) {
    this.file = path.join(dir, 'certificates.json');
  }
  private read(): CertificateRecord[] {
    try {
      const p = JSON.parse(fs.readFileSync(this.file, 'utf8')) as { certificates?: CertificateRecord[] };
      return Array.isArray(p.certificates) ? p.certificates : [];
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') return [];
      throw new CertificateStorageError(`[certificateStore] ${(err as Error).message}`);
    }
  }
  private write(certificates: CertificateRecord[]) {
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const tmp = `${this.file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify({ certificates }, null, 2), 'utf8');
    fs.renameSync(tmp, this.file);
  }
  insert(rec: CertificateRecord) {
    const run = this.queue.then(() => {
      const d = this.read();
      if (d.some((c) => c.certificateId === rec.certificateId)) throw new CertificateStorageError('[certificateStore] duplicate id');
      d.push(rec);
      this.write(d);
      return rec;
    });
    this.queue = run.catch(() => undefined);
    return run;
  }
  async get(certificateId: string) {
    return this.read().find((c) => c.certificateId === certificateId) ?? null;
  }
  async listByTenant(tenantCode: string, limit = 500) {
    return this.read()
      .filter((c) => c.tenantCode === tenantCode)
      .sort(newestFirst)
      .slice(0, limit);
  }
}

// ------------------------------------------------------------------ Supabase backend

type Row = Record<string, unknown>;
const TABLE = 'rep_certificates';

const fromRow = (r: Row): CertificateRecord => ({
  certificateId: String(r.certificate_id),
  tenantCode: String(r.tenant_code),
  repMemberId: (r.rep_member_id as string) || null,
  repName: String(r.rep_name ?? ''),
  campaignName: String(r.campaign_name ?? ''),
  trackName: String(r.track_name ?? ''),
  score: Number(r.score),
  issuedAt: new Date(String(r.issued_at)).toISOString(),
  verificationHash: String(r.verification_hash ?? ''),
  issuedByEmail: String(r.issued_by_email ?? ''),
  issuedByName: String(r.issued_by_name ?? ''),
  source: r.source === 'attempt' ? 'attempt' : 'issued',
});

class SupabaseCertificateStore implements CertificateStore {
  readonly backend = 'supabase' as const;
  constructor(private db: SupabaseClient) {}
  private check<T>(res: { data: T; error: { message: string; code?: string } | null }): T {
    // Typically "relation does not exist" until the migration is run: callers answer 503, never a fake certificate.
    if (res.error) throw new CertificateStorageError(`[certificateStore] ${res.error.code ?? ''} ${res.error.message}`.trim());
    return res.data;
  }
  async insert(rec: CertificateRecord) {
    this.check(
      await this.db.from(TABLE).insert({
        certificate_id: rec.certificateId,
        tenant_code: rec.tenantCode,
        rep_member_id: rec.repMemberId,
        rep_name: rec.repName,
        campaign_name: rec.campaignName,
        track_name: rec.trackName,
        score: rec.score,
        issued_at: rec.issuedAt,
        verification_hash: rec.verificationHash,
        issued_by_email: rec.issuedByEmail,
        issued_by_name: rec.issuedByName,
        source: rec.source,
      }),
    );
    return rec;
  }
  async get(certificateId: string) {
    const r = this.check(await this.db.from(TABLE).select('*').eq('certificate_id', certificateId).maybeSingle()) as Row | null;
    return r ? fromRow(r) : null;
  }
  async listByTenant(tenantCode: string, limit = 500) {
    const rows = this.check(await this.db.from(TABLE).select('*').eq('tenant_code', tenantCode).order('issued_at', { ascending: false }).limit(limit)) as Row[];
    return rows.map(fromRow);
  }
}

let store: CertificateStore | null = null;
export function getCertificateStore(): CertificateStore {
  if (store) return store;
  const url = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
  const key = demoRefusesSupabase() ? '' : (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  if (url && key) {
    store = new SupabaseCertificateStore(createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }));
  } else {
    if (process.env.NODE_ENV === 'production' && !process.env.TENANCY_DATA_DIR) {
      throw new CertificateStorageError('[certificateStore] No database configured. Set SUPABASE_SERVICE_ROLE_KEY or TENANCY_DATA_DIR.');
    }
    store = new FileCertificateStore(process.env.TENANCY_DATA_DIR || path.join(process.cwd(), '.data'));
  }
  return store;
}
