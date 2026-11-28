/**
 * Demo deployment (DEMO_MODE=1): zero outbound spend, enforced in code. Server-only.
 *
 * Three layers, so no single forgotten call site can spend money or leak data:
 * 1. Chokepoints: every paid or external call (AI, voice, lead data, email, dialer, Supabase, webhooks) checks
 *    isDemoMode() first and answers from pre-written content instead. Each one records `demoChokepoint(name)`.
 * 2. Keys removed: at start-up every provider key is deleted from process.env (its NAME is logged), so even code that
 *    forgot to check the flag finds no key to use.
 * 3. Outbound guard: globalThis.fetch and every TCP/TLS connect to a host that is not loopback is refused before it
 *    leaves the machine and is recorded (`outboundBlocked`). A healthy demo has an empty list: the tests assert it.
 */
import { isDemoMode } from '@/lib/demoDeployment';

/** Every provider credential the app knows about (names only are ever logged). */
export const DEMO_SCRUBBED_ENV = [
  'SUPABASE_SERVICE_ROLE_KEY',
  'NEXT_PUBLIC_SUPABASE_ANON_KEY',
  'ANTHROPIC_API_KEY',
  'ANTHROPIC_BASE_URL',
  'AI_PROVIDER',
  'GOOGLE_API_KEY',
  'GEMINI_API_KEY',
  'ELEVENLABS_API_KEY',
  'NEXT_PUBLIC_ELEVENLABS_API_KEY',
  'ELEVENLABS_WEBHOOK_SECRET',
  'RESEND_API_KEY',
  'RESEND_FROM_EMAIL',
  'RESEND_INBOUND_EMAIL',
  'RESEND_WEBHOOK_SECRET',
  'GETLEADS_API_KEY',
  'LEADOCEAN_API_KEY',
  'APLY_DATA_ENGINE_KEY',
  'LEAD_DATA_PROVIDER',
  'LEAD_DATA_TEST_BASE_URL',
  'VICIDIAL_URL',
  'VICIDIAL_API_URL',
  'VICIDIAL_API_USER',
  'VICIDIAL_API_PASS',
  'VICIDIAL_TENANTS',
  'VERCEL_API_TOKEN',
  'VERCEL_PROJECT_ID',
  'INTEGRATIONS_ENCRYPTION_KEY',
  'SUPPORT_RELEASE_TOKEN',
  'SUPPORT_FIX_TRIGGER_URL',
  'SUPPORT_FIX_TRIGGER_TOKEN',
  'OPENAI_API_KEY',
] as const;

type DemoState = {
  chokepoints: Record<string, number>;
  outboundBlocked: { at: string; host: string; via: string }[];
  scrubbed: string[];
  installed: boolean;
};

/** Shared across every route bundle of this process (module instances are not). */
function state(): DemoState {
  const g = globalThis as typeof globalThis & { __appyDemoState?: DemoState };
  g.__appyDemoState ??= { chokepoints: {}, outboundBlocked: [], scrubbed: [], installed: false };
  return g.__appyDemoState;
}

/** A chokepoint answered from demo content; its network call was never made. */
export function demoChokepoint(name: string): void {
  const s = state();
  s.chokepoints[name] = (s.chokepoints[name] ?? 0) + 1;
}

export function demoDiagnostics() {
  const s = state();
  return { chokepoints: { ...s.chokepoints }, outboundBlocked: [...s.outboundBlocked], scrubbedKeys: [...s.scrubbed], guardInstalled: s.installed };
}

const LOOPBACK = (host: string) => {
  const h = host.replace(/^\[|\]$/g, '').toLowerCase();
  return h === '' || h === 'localhost' || h === '::1' || h === '0.0.0.0' || h.startsWith('127.');
};

function recordBlocked(host: string, via: string) {
  const s = state();
  if (s.outboundBlocked.length < 500) s.outboundBlocked.push({ at: new Date().toISOString(), host, via });
  console.error(`[demo] BLOCKED outbound ${via} to ${host} (demo mode never calls external services)`);
}

/** Thrown in place of any outbound request: callers see an ordinary network failure. */
export class DemoOutboundBlocked extends Error {
  readonly code = 'ECONNREFUSED';
  constructor(host: string) {
    super(`demo mode: outbound connection to ${host} blocked`);
  }
}

function hostOf(input: RequestInfo | URL): string {
  try {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    return new URL(url, 'http://localhost').hostname;
  } catch {
    return '';
  }
}

/**
 * Start-up (instrumentation.ts), demo mode only: remove provider keys, then refuse every non-loopback fetch and
 * socket. Idempotent. Logs one line with the NAMES of the keys that were present (the plan is: none).
 */
export async function installDemoGuard(): Promise<void> {
  if (!isDemoMode()) return;
  const s = state();
  if (s.installed) return;
  s.installed = true;

  const present = DEMO_SCRUBBED_ENV.filter((k) => (process.env[k] ?? '').trim() !== '');
  for (const k of DEMO_SCRUBBED_ENV) delete process.env[k];
  s.scrubbed = [...present];
  // AUTH_ADMIN_EMAILS would make someone platform staff: the demo has no staff.
  process.env.AUTH_ADMIN_EMAILS = 'nobody@demo.invalid';
  // No background workers that deliver webhooks or email.
  process.env.RUN_DELIVERY_WORKER = '0';
  process.env.RUN_SUPPORT_WORKER = '0';
  console.info(
    `[demo] DEMO_MODE=1: provider keys present at start-up: ${present.length ? present.join(', ') : 'none'}` +
      `${present.length ? ' (removed from this process; the demo never uses them)' : ''}.` +
      ` DEMO_PASSWORD ${process.env.DEMO_PASSWORD ? 'set' : 'MISSING'}, DEMO_ADMIN_PASSWORD ${process.env.DEMO_ADMIN_PASSWORD ? 'set' : 'MISSING'}, TENANCY_DATA_DIR ${process.env.TENANCY_DATA_DIR ? 'set' : 'MISSING'}.`,
  );

  const realFetch = globalThis.fetch;
  const guarded = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const host = hostOf(input);
    if (!LOOPBACK(host)) {
      recordBlocked(host, 'fetch');
      throw new DemoOutboundBlocked(host);
    }
    return realFetch(input, init);
  };
  Object.assign(guarded, realFetch);
  globalThis.fetch = guarded as typeof fetch;

  const net = await import('node:net');
  const realConnect = net.Socket.prototype.connect;
  net.Socket.prototype.connect = function (this: import('node:net').Socket, ...args: unknown[]) {
    const first = args[0] as { host?: string; hostname?: string; path?: string } | string | number | undefined;
    let host = 'localhost';
    let ipc = false;
    if (first && typeof first === 'object' && !Array.isArray(first)) {
      host = String(first.host ?? first.hostname ?? 'localhost');
      ipc = Boolean(first.path);
    } else if (typeof first === 'string' && Number.isNaN(Number(first))) ipc = true;
    else if (typeof args[1] === 'string') host = args[1];
    if (!ipc && !LOOPBACK(host)) {
      recordBlocked(host, 'socket');
      process.nextTick(() => this.destroy(new DemoOutboundBlocked(host)));
      return this;
    }
    return (realConnect as (...a: unknown[]) => import('node:net').Socket).apply(this, args);
  } as typeof net.Socket.prototype.connect;

  // Name lookups are outbound too (UDP to a resolver): only loopback names resolve.
  // The CommonJS module object (the ESM namespace is read-only), so every importer sees the guarded functions.
  const dns = (await import('node:dns')).default;
  const RESOLVERS = ['lookup', 'resolve', 'resolve4', 'resolve6', 'resolveTxt', 'resolveCname', 'resolveMx', 'resolveNs', 'resolveSrv', 'resolveAny'] as const;
  type AnyFn = (...a: unknown[]) => unknown;
  const cbApi = dns as unknown as Record<string, AnyFn>;
  const promiseApi = dns.promises as unknown as Record<string, AnyFn>;
  for (const name of RESOLVERS) {
    const realCb = cbApi[name];
    if (typeof realCb === 'function') {
      cbApi[name] = function (this: unknown, host: unknown, ...rest: unknown[]) {
        const h = String(host ?? '');
        if (LOOPBACK(h)) return realCb.call(this, host, ...rest);
        recordBlocked(h, `dns.${name}`);
        const cb = rest.reverse().find((x) => typeof x === 'function') as ((e: Error) => void) | undefined;
        if (cb) process.nextTick(() => cb(new DemoOutboundBlocked(h)));
        return undefined;
      };
    }
    const realP = promiseApi[name];
    if (typeof realP === 'function') {
      promiseApi[name] = function (this: unknown, host: unknown, ...rest: unknown[]) {
        const h = String(host ?? '');
        if (LOOPBACK(h)) return realP.call(this, host, ...rest);
        recordBlocked(h, `dns.promises.${name}`);
        return Promise.reject(new DemoOutboundBlocked(h));
      };
    }
  }
  // Named ESM imports of built-ins (`import { lookup } from 'node:dns/promises'`) follow the patched functions.
  (await import('node:module')).syncBuiltinESMExports();
}

/** Stores pick Supabase when its key is set; the demo refuses Supabase whatever the environment says. */
export function demoRefusesSupabase(): boolean {
  if (!isDemoMode()) return false;
  demoChokepoint('supabase');
  return true;
}
