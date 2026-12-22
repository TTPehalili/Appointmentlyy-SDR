import { cookies } from 'next/headers';
import { createServerClient } from '@supabase/ssr';
import { createClient as createSupabaseAdmin } from '@supabase/supabase-js';
import type { PlanId } from '@/lib/plans';

export interface UserProfile {
  user_id: string;
  email: string;
  full_name: string | null;
  notify_email: string;
  plan: PlanId;
  is_unlimited: boolean;
  enrichment_credits: number;
  daily_enrichment_cap: number;
  daily_search_cap: number;
  max_watchers: number;
  max_industries_per_watcher: number;
  playbook_unlocked: boolean;
  playbook_tier: 'none' | 'core' | 'complete';
  plan_expires_at: string | null;
}

export async function createServerSupabase() {
  const cookieStore = await cookies();
  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet: Array<{ name: string; value: string; options?: Parameters<typeof cookieStore.set>[2] }>) {
          try {
            cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
          } catch {
            // Ignored inside Server Components where cookies are read-only
          }
        },
      },
    },
  );
}

export function createAdminSupabase() {
  return createSupabaseAdmin(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
}

export function isAdminEmail(email?: string | null): boolean {
  if (!email) return false;
  const list = (process.env.ADMIN_EMAILS || '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  return list.includes(email.trim().toLowerCase());
}

export async function getAuthedProfile(): Promise<{
  user: { id: string; email: string };
  profile: UserProfile;
} | null> {
  const supabase = await createServerSupabase();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user || !user.email) return null;

  const admin = createAdminSupabase();
  let { data: profile } = await admin
    .from('js_profiles')
    .select('*')
    .eq('user_id', user.id)
    .maybeSingle<UserProfile>();

  if (!profile) {
    const { data: inserted } = await admin
      .from('js_profiles')
      .insert({
        user_id: user.id,
        email: user.email,
        full_name: (user.user_metadata?.full_name as string | undefined) || null,
        notify_email: user.email,
      })
      .select('*')
      .single<UserProfile>();
    profile = inserted;
  }

  if (!profile) return null;
  return { user: { id: user.id, email: user.email }, profile };
}
