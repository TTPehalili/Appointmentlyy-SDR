/**
 * Demo deployment: nobody can fill the volume. Every write request (any non-GET API call) is checked in the proxy:
 * - body size: at most DEMO_UPLOAD_MAX_BYTES (Content-Length, or refused when it is missing on an upload);
 * - rate: per IP and globally (sliding windows), uploads (photos) separately per hour;
 * - storage: when the data directory passes DEMO_DATA_DIR_MAX_MB, writes stop until the owner resets the demo.
 * In memory per server instance (the demo runs as one instance). Server-only.
 */
import fs from 'node:fs';
import path from 'node:path';
import { DEMO_UPLOAD_MAX_BYTES, DEMO_UPLOAD_MAX_FILES_PER_HOUR } from '@/lib/demoDeployment';

export const DEMO_WRITE_LIMITS = { perIp: 1500, global: 6000, windowMs: 10 * 60_000, uploadsPerIpHour: DEMO_UPLOAD_MAX_FILES_PER_HOUR };
const DEFAULT_MAX_MB = 250;

type Hits = Map<string, number[]>;
const g = globalThis as typeof globalThis & { __appyDemoWrites?: { ip: Hits; all: number[]; uploads: Hits; size: { at: number; bytes: number } } };
const state = () => (g.__appyDemoWrites ??= { ip: new Map(), all: [], uploads: new Map(), size: { at: 0, bytes: 0 } });

function hit(map: Hits, key: string, max: number, windowMs: number, now: number): boolean {
  const list = (map.get(key) ?? []).filter((t) => now - t < windowMs);
  if (list.length >= max) {
    map.set(key, list);
    return false;
  }
  list.push(now);
  map.set(key, list);
  if (map.size > 10_000) map.clear();
  return true;
}

function dirBytes(dir: string, depth = 0): number {
  let total = 0;
  let entries: fs.Dirent[] = [];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return 0;
  }
  for (const e of entries) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (depth < 6) total += dirBytes(p, depth + 1);
    } else {
      try {
        total += fs.statSync(p).size;
      } catch {}
    }
  }
  return total;
}

/** Size of the demo data directory, re-measured at most once a minute. */
export function demoDataBytes(now = Date.now()): number {
  const s = state();
  if (now - s.size.at > 60_000) {
    s.size = { at: now, bytes: process.env.TENANCY_DATA_DIR ? dirBytes(process.env.TENANCY_DATA_DIR) : 0 };
  }
  return s.size.bytes;
}

export type WriteVerdict = { ok: true } | { ok: false; status: number; error: string };

const UPLOAD_PATHS = ['/api/profile/avatar'];

/** Whether this write may go ahead (called for non-GET /api requests in demo mode). */
export function checkDemoWrite(
  req: { method: string; pathname: string; ip: string; contentLength: string | null; transferEncoding?: string | null },
  now = Date.now(),
): WriteVerdict {
  const len = req.contentLength === null ? null : Number(req.contentLength);
  const upload = UPLOAD_PATHS.includes(req.pathname) && req.method !== 'DELETE';
  if (len !== null && (!Number.isFinite(len) || len < 0)) return { ok: false, status: 400, error: 'That request has an invalid size.' };
  if (len !== null && len > DEMO_UPLOAD_MAX_BYTES) return { ok: false, status: 413, error: 'That is too large for the demo.' };
  if (upload && len === null) return { ok: false, status: 411, error: 'Uploads need a size in the demo.' };
  // A streamed (chunked) body has no size up front, so the cap above could not apply: the demo's own pages always
  // send a Content-Length, so a chunked write is refused rather than read without a limit.
  if (len === null && (req.transferEncoding || '').trim() !== '') return { ok: false, status: 411, error: 'Send a request size in the demo.' };
  const s = state();
  const w = DEMO_WRITE_LIMITS;
  if (!hit(s.ip, req.ip, w.perIp, w.windowMs, now)) return { ok: false, status: 429, error: 'Slow down a little: too many changes in a short time.' };
  s.all = s.all.filter((t) => now - t < w.windowMs);
  if (s.all.length >= w.global) return { ok: false, status: 429, error: 'The demo is busy. Try again in a few minutes.' };
  s.all.push(now);
  if (upload && !hit(s.uploads, req.ip, w.uploadsPerIpHour, 60 * 60_000, now)) return { ok: false, status: 429, error: 'Upload limit reached for the demo. Try again later.' };
  const maxMb = Number(process.env.DEMO_DATA_DIR_MAX_MB) || DEFAULT_MAX_MB;
  if (!req.pathname.startsWith('/api/demo/') && demoDataBytes(now) > maxMb * 1024 * 1024) {
    return { ok: false, status: 507, error: 'The demo has reached its storage limit. Ask the owner to reset the demo data.' };
  }
  return { ok: true };
}
