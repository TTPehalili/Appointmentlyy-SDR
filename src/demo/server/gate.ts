/**
 * The demo's shared-password gate (server-only). One password (DEMO_PASSWORD) for every visitor; the owner's
 * "Reset demo data" uses a second one (DEMO_ADMIN_PASSWORD). Both are compared in constant time, and failed
 * attempts are limited per IP and globally (in memory, per server instance), so the password can't be guessed.
 * Successful sign-ins never count against the limits (a whole sales floor may share one office IP).
 */
import crypto from 'node:crypto';

/** Constant-time equality of two secrets of any length (both are hashed with a per-process key first). */
const COMPARE_KEY = crypto.randomBytes(32);
export function secretsMatch(given: unknown, expected: string | undefined): boolean {
  if (typeof given !== 'string' || !expected) return false;
  const a = crypto.createHmac('sha256', COMPARE_KEY).update(given, 'utf8').digest();
  const b = crypto.createHmac('sha256', COMPARE_KEY).update(expected, 'utf8').digest();
  return crypto.timingSafeEqual(a, b);
}

export interface FailureLimits {
  perIp: number;
  global: number;
  windowMs: number;
}

export const GATE_LIMITS: FailureLimits = { perIp: 10, global: 100, windowMs: 15 * 60_000 };
export const ADMIN_LIMITS: FailureLimits = { perIp: 5, global: 20, windowMs: 15 * 60_000 };

/** Sliding-window failure counter: per key and overall. `now` is injectable for tests. */
export class FailureLimiter {
  private perKey = new Map<string, number[]>();
  private all: number[] = [];
  constructor(private limits: FailureLimits, private now: () => number = Date.now) {}

  private prune(list: number[]): number[] {
    const cutoff = this.now() - this.limits.windowMs;
    return list.filter((t) => t > cutoff);
  }

  /** Whether another attempt from `key` may be checked right now. */
  allowed(key: string): { ok: true } | { ok: false; scope: 'ip' | 'global'; retryAfterSec: number } {
    this.all = this.prune(this.all);
    const mine = this.prune(this.perKey.get(key) ?? []);
    this.perKey.set(key, mine);
    const retry = (list: number[]) => Math.max(1, Math.ceil((list[0] + this.limits.windowMs - this.now()) / 1000));
    if (mine.length >= this.limits.perIp) return { ok: false, scope: 'ip', retryAfterSec: retry(mine) };
    if (this.all.length >= this.limits.global) return { ok: false, scope: 'global', retryAfterSec: retry(this.all) };
    return { ok: true };
  }

  fail(key: string) {
    const t = this.now();
    this.perKey.set(key, [...this.prune(this.perKey.get(key) ?? []), t]);
    this.all = [...this.prune(this.all), t];
    if (this.perKey.size > 5000) this.perKey.clear(); // memory bound under a spray of addresses
  }
}

const g = globalThis as typeof globalThis & { __appyDemoGate?: { gate: FailureLimiter; admin: FailureLimiter } };
export function demoLimiters() {
  g.__appyDemoGate ??= { gate: new FailureLimiter(GATE_LIMITS), admin: new FailureLimiter(ADMIN_LIMITS) };
  return g.__appyDemoGate;
}

/**
 * The client address as the edge proxy saw it: the LAST X-Forwarded-For hop. A client may send its own
 * X-Forwarded-For; a proxy appends the real peer address after it, so only the last hop can be trusted (with a
 * proxy that replaces the header, first and last are the same). The first hop would let anyone pick a fresh "IP"
 * per request and walk past the per-IP limits.
 */
export function clientIp(headers: Headers): string {
  const hops = (headers.get('x-forwarded-for') || '').split(',').map((h) => h.trim()).filter(Boolean);
  return (hops[hops.length - 1] || headers.get('x-real-ip') || 'local').trim().slice(0, 64) || 'local';
}
