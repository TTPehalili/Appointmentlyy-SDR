import { createClient } from '@supabase/supabase-js';
import { isDemoMode } from '@/lib/demoDeployment';

/**
 * Demo deployment: Supabase is refused whatever the environment says. Every request the client would make is
 * answered locally with an error (no network), so callers see "no data" and fall back as they do offline.
 */
const demoRefusingFetch: typeof fetch = async () => {
  const g = globalThis as typeof globalThis & { __appyDemoState?: { chokepoints: Record<string, number> } };
  if (g.__appyDemoState) g.__appyDemoState.chokepoints['supabase-client'] = (g.__appyDemoState.chokepoints['supabase-client'] ?? 0) + 1;
  return new Response(JSON.stringify({ message: 'Supabase is not used in the demo.' }), { status: 503, headers: { 'Content-Type': 'application/json' } });
};
const clientOptions = () => (isDemoMode() ? { global: { fetch: demoRefusingFetch } } : {});

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://uxxswbukdhdxmylrjoej.supabase.co';
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.dummy_anon_key';

if (process.env.NODE_ENV !== 'production' && !process.env.NEXT_PUBLIC_SUPABASE_URL) {
  console.info('[Supabase]: NEXT_PUBLIC_SUPABASE_URL not detected in environment. Using default workspace endpoint.');
}

export const supabase = createClient(supabaseUrl, supabaseAnonKey, clientOptions());

export function getServiceSupabase() {
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || supabaseAnonKey;
  return createClient(supabaseUrl, serviceKey, {
    ...clientOptions(),
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}
