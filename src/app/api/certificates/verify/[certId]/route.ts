import { NextRequest, NextResponse } from 'next/server';
import { rateLimit } from '@/lib/authToken';
import { isCertificateId } from '@/lib/certificates';
import { PRIVATE_HEADERS, clientIp } from '@/lib/server/agreements/core';
import { getCertificateStore, toPublicCertificate } from '@/lib/server/certificateStore';

type Ctx = { params: Promise<{ certId: string }> };

const reply = (status: number, body: Record<string, unknown>) => NextResponse.json(body, { status, headers: PRIVATE_HEADERS });
const NOT_FOUND = () => reply(404, { success: false, error: 'Certificate not found.' });
const TOO_MANY = () => reply(429, { success: false, error: 'Too many lookups. Wait a few minutes and try again.' });

/**
 * Misses per address (ids that match nothing, well-formed or not): 30 in 10 minutes. Read BEFORE the
 * lookup and counted after a miss, so an address guessing ids gets its 429 without costing a read.
 */
const MISS_MAX = 30;
const MISS_WINDOW_MS = 10 * 60_000;
const gm = globalThis as typeof globalThis & { __certLookupMisses?: Map<string, number[]> };
const misses = (gm.__certLookupMisses ??= new Map<string, number[]>());
function recentMisses(ip: string): number[] {
  const now = Date.now();
  const recent = (misses.get(ip) ?? []).filter((t) => now - t < MISS_WINDOW_MS);
  if (recent.length) misses.set(ip, recent);
  else misses.delete(ip);
  return recent;
}
const MISS_KEYS_MAX = 20_000;
function recordMiss(ip: string): void {
  const recent = recentMisses(ip);
  recent.push(Date.now());
  // Re-insert so Map order is "least recently missed first"; over the cap, drop the oldest keys (O(1) each,
  // never a scan of the whole map on the request path).
  misses.delete(ip);
  misses.set(ip, recent);
  const keys = misses.keys();
  while (misses.size > MISS_KEYS_MAX) {
    const oldest = keys.next();
    if (oldest.done) break;
    misses.delete(oldest.value);
  }
}

/**
 * GET /api/certificates/verify/:certId   (public: anyone with the link may check a certificate)
 * Returns only what the certificate shows: rep name, campaign, track, score, issue date, id, hash and
 * issuer. Never an email, member id or workspace. Rate limited per address; the id is never logged.
 */
export async function GET(req: NextRequest, c: Ctx) {
  const { certId } = await c.params;
  const ip = clientIp(req);
  if (!rateLimit(`cert-pub-ip:${ip}`, 120, 60_000)) return TOO_MANY();
  if (recentMisses(ip).length >= MISS_MAX) return TOO_MANY();
  const id = String(certId || '');
  if (id.length > 64 || !isCertificateId(id)) {
    recordMiss(ip);
    return NOT_FOUND();
  }
  let found;
  try {
    found = await getCertificateStore().get(id);
  } catch (err) {
    console.error('[certificates] lookup failed:', (err as Error).message);
    return reply(503, { success: false, error: 'This certificate cannot be checked right now. Please try again later.' });
  }
  if (!found) {
    recordMiss(ip);
    return NOT_FOUND();
  }
  return reply(200, { success: true, certificate: toPublicCertificate(found) });
}
