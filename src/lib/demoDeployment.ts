/**
 * The demo deployment (demo.appointmentlyy.com): one codebase, one flag.
 *
 * Server: `isDemoMode()` reads DEMO_MODE=1 from the server environment at RUNTIME, on every call. Everything that must
 * never happen in the demo (AI, voice, lead data, email, dialing, Supabase, webhooks) checks it at its chokepoint, so
 * the demo is safe even if a key were present.
 *
 * Browser: `DEMO_UI` is fixed when the bundle is built (next.config.ts inlines NEXT_PUBLIC_DEMO_MODE from DEMO_MODE at
 * build time). Why build time for the browser: with Cache Components the root layout and every page shell are
 * prerendered at build, so a value "read at runtime in the root layout" would still be frozen into the static shell
 * (or force every page to render dynamically and lose the instant static shell). The demo service builds separately,
 * so the build-time value is the deployment's value; the browser flag only changes what is SHOWN, never what the
 * server allows. A mismatch (demo build without DEMO_MODE at runtime, or the reverse) is refused loudly by the proxy
 * (503) and logged at start-up, so a misconfigured service fails closed instead of half-working.
 *
 * Plain module (no 'use client', no Node APIs): safe for the proxy, route handlers and client components.
 * Not to be confused with demoMode.ts (DEMO_LOGIN, browser-only demo builds for screenshots).
 */

/** Browser + server: this bundle was built as the demo (DEMO_MODE=1 at build time). */
export const DEMO_UI = process.env.NEXT_PUBLIC_DEMO_MODE === '1';

/** Server: the running service is the demo (DEMO_MODE=1 now). In the browser it is the build flag. */
export function isDemoMode(): boolean {
  if (typeof window !== 'undefined') return DEMO_UI;
  return process.env.DEMO_MODE === '1';
}

/** The build flag and the runtime flag disagree: the proxy refuses to serve (fail closed). */
export function demoBuildMismatch(): string | null {
  if (typeof window !== 'undefined') return null;
  const runtime = process.env.DEMO_MODE === '1';
  if (runtime === DEMO_UI) return null;
  return runtime
    ? 'DEMO_MODE=1 is set but this bundle was not built as the demo. Rebuild with DEMO_MODE=1 set at build time.'
    : 'This bundle was built as the demo but DEMO_MODE is not set. Set DEMO_MODE=1 (or rebuild without it).';
}

/** The demo's own workspace (seeded from src/demo/content/workspace.json). */
export const DEMO_TENANT_CODE = 'DEMO-NORTHWIND';

/** Pages and APIs that do not exist in the demo (owner and platform tools, billing, keys, connections, telephony). */
export const DEMO_HIDDEN_PAGE_PREFIXES = [
  '/platform',
  '/admin/billing',
  '/admin/ai-providers',
  '/admin/phone-system',
  '/admin/integrations',
  '/admin/crm',
  '/admin/mcp',
  '/admin/domains',
  '/admin/support',
  '/admin/lead-credits',
  '/admin/members',
  '/admin/workflows',
  '/s',
  '/b',
  '/design',
];

export const DEMO_HIDDEN_API_PREFIXES = [
  '/api/agreements',
  '/api/sign',
  '/api/board',
  '/api/client-projects',
  '/api/platform',
  '/api/admin',
  '/api/tickets',
  '/api/byok',
  '/api/telephony',
  '/api/integrations',
  '/api/webhooks',
  '/api/mcp',
  '/api/credentials',
  '/api/executions',
  '/api/nodes',
  '/api/workflows',
  '/api/projects',
  '/api/domains',
  '/api/intelligence/topup',
  '/api/email/inbound',
  '/api/crm',
  '/api/auth/send-link',
  '/api/auth/verify',
  '/api/auth/invite',
  '/api/auth/password',
  '/api/auth/switch',
  '/api/tenant/branding',
  '/api/tenant/logo',
  '/api/tenant/profile/draft',
  '/api/frameworks/parse',
  '/api/leads/import-csv',
  '/api/certificate/generate',
  '/api/ai/invoice-text',
  '/api/ai/workflow-assistant',
];

const underAny = (pathname: string, prefixes: string[]) =>
  prefixes.some((p) => pathname === p || pathname.startsWith(`${p}/`));

export function isDemoHiddenPage(pathname: string): boolean {
  return underAny(pathname, DEMO_HIDDEN_PAGE_PREFIXES);
}

/** Readable in the demo (screens list them), but nothing may be changed through them. */
export const DEMO_READONLY_API_PREFIXES = ['/api/tenant/members', '/api/tenant/appearance', '/api/tenant/profile'];

export function isDemoHiddenApi(pathname: string, method = 'GET'): boolean {
  if (underAny(pathname, DEMO_HIDDEN_API_PREFIXES)) return true;
  return method !== 'GET' && method !== 'HEAD' && underAny(pathname, DEMO_READONLY_API_PREFIXES);
}

/** The gate page and the APIs it needs before a demo session exists. */
export const DEMO_GATE_PATH = '/demo-access';
export function isDemoPublicPath(pathname: string): boolean {
  return pathname === DEMO_GATE_PATH || pathname === '/api/demo/access' || pathname === '/api/health' || pathname === '/robots.txt';
}

/** Upload caps in the demo (so nobody can fill the volume). */
export const DEMO_UPLOAD_MAX_BYTES = 512 * 1024;
export const DEMO_UPLOAD_MAX_FILES_PER_HOUR = 10;

/** A provider key as the code may use it: in the demo there are no keys, whatever the environment says. */
export function liveKey(value: string | undefined): string | undefined {
  return isDemoMode() ? undefined : value;
}
